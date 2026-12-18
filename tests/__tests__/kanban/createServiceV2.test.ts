import { describe, expect, it, vi } from 'vitest';
import { ScopedRequestError } from '../../../src/api/base';
import {
	JiraCreateService,
	type JiraCreateHost,
	type JiraCreateIntent,
} from '../../../src/kanban/creation/createService';
const intent = (): JiraCreateIntent => {
	const context = {
		connectionId: 'c1',
		expectedBaseUrl: 'https://jira.test',
		expectedAccount: 'account',
		apiVersion: '3' as const,
	};
	return {
		context,
		record: {
			operationId: 'op1',
			at: 1,
			context,
			boardPath: 'Board.base',
			boardCtime: 2,
			viewId: 'view',
			viewName: 'Board',
			projectId: '100',
			issueTypeId: '200',
			initialStatusId: '1',
			notePath: 'Cards/New.md',
			state: 'dispatching',
		},
		metadata: [{ id: 'summary', name: 'Summary', required: true, schema: { type: 'string' }, allowedValues: [] }],
		values: new Map([['summary', 'New']]),
	};
};
function setup() {
	const input = intent(),
		order: string[] = [];
	const host: JiraCreateHost = {
		current: vi.fn(async () => true),
		fields: vi.fn(async () => [...input.metadata]),
		begin: vi.fn(async () => {
			order.push('journal');
		}),
		advance: vi.fn(async () => {}),
		finish: vi.fn(async () => {}),
		post: vi.fn(async () => {
			order.push('post');
			return { key: 'TEST-1' };
		}),
		read: vi.fn(async () => ({
			key: 'TEST-1',
			fields: { project: { id: '100' }, issuetype: { id: '200' }, status: { id: '1' } },
		})),
		materialize: vi.fn(async () => ({ path: 'Cards/New.md', ctime: 3, bound: true })),
		bind: vi.fn(async () => true),
	};
	return { input, host, order, service: new JiraCreateService(host) };
}
describe('one-POST Jira creation without create-then-transition', () => {
	it('preserves an actionable local failure reason and repairs the known key without replaying POST', async () => {
		const h = setup();
		vi.mocked(h.host.materialize).mockRejectedValueOnce(new Error('creation-template-unsupported'));
		expect(await h.service.create(h.input)).toMatchObject({
			kind: 'created-unbound',
			issueKey: 'TEST-1',
			reason: 'creation-template-unsupported',
		});
		h.input.record.state = 'created';
		h.input.record.issueKey = 'TEST-1';
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({ kind: 'confirmed', issueKey: 'TEST-1' });
		expect(h.host.post).toHaveBeenCalledOnce();
	});
	it('journals a partial note, then accepts the current status on explicit repair without another POST', async () => {
		const h = setup();
		const path = h.input.record.notePath;
		vi.mocked(h.host.materialize).mockResolvedValueOnce({ path, ctime: 44, errors: ['key'] });
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'created-unbound', errors: ['key'] });
		expect(h.host.advance).toHaveBeenLastCalledWith('op1', {
			state: 'note-created',
			issueKey: 'TEST-1',
			noteCtime: 44,
		});
		expect(h.host.bind).not.toHaveBeenCalled();
		expect(h.host.finish).not.toHaveBeenCalled();
		Object.assign(h.input.record, { state: 'note-created', issueKey: 'TEST-1', noteCtime: 44 });
		vi.mocked(h.host.read).mockResolvedValue({
			key: 'TEST-1',
			fields: { project: { id: '100' }, issuetype: { id: '200' }, status: { id: '4' } },
		});
		vi.mocked(h.host.materialize).mockResolvedValue({ path, ctime: 44 });
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({ kind: 'confirmed' });
		expect(h.host.post).toHaveBeenCalledOnce();
	});
	it('keeps the actual recovery failure reason, never clears it or sends another POST', async () => {
		const h = setup();
		h.input.record.state = 'created';
		h.input.record.issueKey = 'TEST-1';
		vi.mocked(h.host.materialize).mockRejectedValue(new Error('creation-path-exists'));
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({
			kind: 'created-unbound',
			reason: 'creation-path-exists',
		});
		expect(h.host.finish).not.toHaveBeenCalled();
		expect(h.host.post).not.toHaveBeenCalled();
	});
	it('accepts canonical Jira status without a manually configured initial status', async () => {
		const h = setup();
		delete h.input.record.initialStatusId;
		vi.mocked(h.host.read).mockResolvedValue({
			key: 'TEST-1',
			fields: { project: { id: '100' }, issuetype: { id: '200' }, status: { id: 'actual-initial' } },
		});
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'confirmed' });
		expect(h.host.post).toHaveBeenCalledOnce();
		expect(vi.mocked(h.host.post).mock.calls[0][0]).not.toHaveProperty('fields.status');
	});
	it('unknown-initial recovery still rejects a missing canonical status and never posts', async () => {
		const h = setup();
		delete h.input.record.initialStatusId;
		h.input.record.state = 'unknown';
		vi.mocked(h.host.read).mockResolvedValue({
			key: 'TEST-1',
			fields: { project: { id: '100' }, issuetype: { id: '200' } },
		});
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({
			kind: 'created-unbound',
			reason: 'creation-initial-status-mismatch',
		});
		expect(h.host.materialize).not.toHaveBeenCalled();
		expect(h.host.post).not.toHaveBeenCalled();
	});
	it('clears only a definite HTTP rejection, without automatically retrying the POST', async () => {
		const h = setup();
		vi.mocked(h.host.post).mockRejectedValue(new ScopedRequestError('rejected', 'jira-http-400', 400));
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'blocked', reason: 'jira-http-400' });
		expect(h.host.finish).toHaveBeenCalledOnce();
		expect(h.host.post).toHaveBeenCalledOnce();
	});
	it('does not claim a user-supplied recovery key exists when its GET fails', async () => {
		const h = setup();
		h.input.record.state = 'unknown';
		vi.mocked(h.host.read).mockRejectedValue(new Error('not-found'));
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({ kind: 'blocked', reason: 'request-failed' });
		expect(h.host.materialize).not.toHaveBeenCalled();
		expect(h.host.post).not.toHaveBeenCalled();
	});
	it('explicit recovery reads canonical state and finishes local work without a POST, even after a lost-key response', async () => {
		const h = setup();
		h.input.record.state = 'unknown';
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({ kind: 'confirmed', issueKey: 'TEST-1' });
		expect(h.host.post).not.toHaveBeenCalled();
		expect(h.host.begin).not.toHaveBeenCalled();
		expect(h.host.advance).toHaveBeenNthCalledWith(1, 'op1', { state: 'created', issueKey: 'TEST-1' });
		expect(h.host.advance).toHaveBeenNthCalledWith(2, 'op1', {
			state: 'note-created',
			issueKey: 'TEST-1',
			noteCtime: 3,
		});
	});
	it('recovery rejects a foreign project/type and never materializes or discards its record', async () => {
		const h = setup();
		h.input.record.state = 'unknown';
		vi.mocked(h.host.read).mockResolvedValue({
			key: 'TEST-1',
			fields: { project: { id: 'foreign' }, issuetype: { id: '200' }, status: { id: '1' } },
		});
		expect(await h.service.recover(h.input, 'TEST-1')).toMatchObject({
			kind: 'blocked',
			reason: 'creation-readback-mismatch',
		});
		expect(h.host.materialize).not.toHaveBeenCalled();
		expect(h.host.finish).not.toHaveBeenCalled();
		expect(h.host.post).not.toHaveBeenCalled();
	});
	it('journals before exactly one POST, preserves captured context reference and clears only after binding', async () => {
		const h = setup();
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'confirmed', issueKey: 'TEST-1' });
		expect(h.order).toEqual(['journal', 'post']);
		expect(h.host.post).toHaveBeenCalledExactlyOnceWith(expect.anything(), h.input.context);
		expect(vi.mocked(h.host.post).mock.calls[0][1]).toBe(h.input.context);
		expect(h.host.finish).toHaveBeenCalledOnce();
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'blocked' });
		expect(h.host.post).toHaveBeenCalledOnce();
	});
	it('never sends if journal persistence fails', async () => {
		const h = setup();
		vi.mocked(h.host.begin).mockRejectedValue(new Error('disk'));
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'blocked' });
		expect(h.host.post).not.toHaveBeenCalled();
	});
	it('retains a lost response and never automatically sends another POST', async () => {
		const h = setup();
		vi.mocked(h.host.post).mockRejectedValue(new Error('timeout'));
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'unknown' });
		expect(h.host.advance).toHaveBeenCalledWith('op1', { state: 'unknown' });
		expect(h.host.finish).not.toHaveBeenCalled();
		await h.service.create(h.input);
		expect(h.host.post).toHaveBeenCalledOnce();
	});
	it('reports a real initial-status mismatch without transitions, local fabrication or journal cleanup', async () => {
		const h = setup();
		vi.mocked(h.host.read).mockResolvedValue({
			key: 'TEST-1',
			fields: {
				project: { id: '100' },
				issuetype: { id: '200' },
				status: { id: '999' },
			},
		});
		expect(await h.service.create(h.input)).toMatchObject({
			kind: 'created-unbound',
			reason: 'creation-initial-status-mismatch',
			issueKey: 'TEST-1',
		});
		expect(h.host.materialize).not.toHaveBeenCalled();
		expect(h.host.finish).not.toHaveBeenCalled();
	});
	it('retains the real issue key when local creation/binding fails, without deleting it or offering a POST retry', async () => {
		const h = setup();
		vi.mocked(h.host.materialize).mockRejectedValue(new Error('local-disk'));
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'created-unbound', issueKey: 'TEST-1' });
		expect(h.host.advance).toHaveBeenCalledWith('op1', { state: 'created', issueKey: 'TEST-1' });
		expect(h.host.finish).not.toHaveBeenCalled();
	});
	it('requires fresh identical metadata and source checks around durability', async () => {
		const h = setup();
		vi.mocked(h.host.fields).mockResolvedValue([]);
		expect(await h.service.create(h.input)).toMatchObject({ kind: 'blocked', reason: 'creation-metadata-changed' });
		expect(h.host.begin).not.toHaveBeenCalled();
		expect(h.host.post).not.toHaveBeenCalled();
	});
});
