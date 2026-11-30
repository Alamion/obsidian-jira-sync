import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IncrementalRefreshRun } from '../../../src/kanban/incrementalRefresh';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { moveHarness } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
const updated = '2026-11-27T10:00:00.000Z';
function setup(count = 3) {
	const h = moveHarness();
	const notes = Array.from({ length: count }, (_, i) => h.add(`BOARD-${i + 1}`));
	const targets = notes.map((note) => ({ path: note.file.path, fileCtime: note.file.stat.ctime, ref: note.ref }));
	const calls: URL[] = [];
	h.http.mockImplementation(async (p) => {
		const url = new URL(p.url);
		calls.push(url);
		const keys = JSON.parse('[' + url.searchParams.get('jql')!.match(/\((.*)\)/)![1] + ']') as string[];
		return {
			status: 200,
			json: { startAt: 0, total: keys.length, issues: keys.map((key) => ({ key, fields: { updated } })) },
			text: '',
		} as never;
	});
	return { ...h, targets, calls, context: () => captureRequestContext(h.settings.connections, 'a') };
}
describe('bounded account-scoped version search', () => {
	it('shares contract hashing only for identical contract input within one invocation', async () => {
		const h = setup(1);
		const run = new IncrementalRefreshRun(h.plugin, h.targets);
		const first = run.contractHash('same contract');
		expect(run.contractHash('same contract')).toBe(first);
		const changed = run.contractHash('changed mapping contract');
		expect(changed).not.toBe(first);
		expect(await changed).not.toBe(await first);
		expect(new IncrementalRefreshRun(h.plugin, h.targets).contractHash('same contract')).not.toBe(first);
		expect(h.calls).toEqual([]);
	});
	it('isolates identical keys at the same URL by captured account and authorization', async () => {
		const h = setup(1);
		const other = h.add('BOARD-1', 'b');
		const target = { path: other.file.path, fileCtime: other.file.stat.ctime, ref: other.ref };
		h.http.mockImplementation(
			async (p) =>
				({
					status: 200,
					text: '',
					json: {
						startAt: 0,
						total: 1,
						issues: [
							{
								key: 'BOARD-1',
								fields: {
									updated: p.headers?.Authorization?.includes('secret-a')
										? updated
										: '2026-11-27T11:00:00.000Z',
								},
							},
						],
					},
				}) as never,
		);
		const run = new IncrementalRefreshRun(h.plugin, [...h.targets, target]);
		expect(await run.updated(h.context(), 'BOARD-1', () => true)).toBe(updated);
		expect(await run.updated(captureRequestContext(h.settings.connections, 'b'), 'BOARD-1', () => true)).toBe(
			'2026-11-27T11:00:00.000Z',
		);
		expect(h.http).toHaveBeenCalledTimes(2);
	});
	it('shares one batch for all bound keys regardless of the global active connection', async () => {
		const h = setup();
		h.settings.currentConnectionIndex = 1;
		const run = new IncrementalRefreshRun(h.plugin, h.targets);
		for (const target of h.targets)
			expect(await run.updated(h.context(), target.ref.issueKey, () => true)).toBe(updated);
		expect(h.calls).toHaveLength(1);
		expect(h.calls[0].searchParams.get('fields')).toBe('updated');
		expect(h.http.mock.calls[0][0].headers?.Authorization).toContain('secret-a');
	});
	it('bounds requests and deduplicates keys', async () => {
		const h = setup(85);
		const run = new IncrementalRefreshRun(h.plugin, [...h.targets, ...h.targets]);
		for (const target of h.targets) await run.updated(h.context(), target.ref.issueKey, () => true);
		expect(h.calls).toHaveLength(3);
		expect(h.calls.every((url) => url.searchParams.get('jql')!.length < 1800)).toBe(true);
	});
	it('paginates legacy search even when the server returns fewer rows than requested', async () => {
		const h = setup();
		h.http.mockImplementation(async (p) => {
			const url = new URL(p.url);
			h.calls.push(url);
			const startAt = Number(url.searchParams.get('startAt'));
			return {
				status: 200,
				json: { startAt, total: 3, issues: [{ key: `BOARD-${startAt + 1}`, fields: { updated } }] },
				text: '',
			} as never;
		});
		const run = new IncrementalRefreshRun(h.plugin, h.targets);
		expect(await run.updated(h.context(), 'BOARD-3', () => true)).toBe(updated);
		expect(h.calls.map((url) => url.searchParams.get('startAt'))).toEqual(['0', '1', '2']);
	});
	it('uses Cloud enhanced GET and opaque page tokens', async () => {
		const h = setup(2);
		h.settings.connections[0].jiraUrl = 'https://example.atlassian.net';
		h.settings.connections[0].apiVersion = '3';
		h.http.mockImplementation(async (p) => {
			const url = new URL(p.url);
			h.calls.push(url);
			const last = url.searchParams.has('nextPageToken');
			return {
				status: 200,
				json: {
					isLast: last,
					...(!last ? { nextPageToken: 'opaque token' } : {}),
					issues: [{ key: last ? 'BOARD-2' : 'BOARD-1', fields: { updated } }],
				},
				text: '',
			} as never;
		});
		expect(await new IncrementalRefreshRun(h.plugin, h.targets).updated(h.context(), 'BOARD-2', () => true)).toBe(
			updated,
		);
		expect(h.calls.every((url) => url.pathname === '/rest/api/3/search/jql')).toBe(true);
		expect(h.calls[1].searchParams.get('nextPageToken')).toBe('opaque token');
	});
	it.each([401, 403, 429, 503])('stops the account after HTTP %s without per-key retries', async (status) => {
		const h = setup(85);
		h.http.mockResolvedValue({ status, json: {}, text: '' } as never);
		const run = new IncrementalRefreshRun(h.plugin, h.targets);
		for (const key of ['BOARD-1', 'BOARD-2', 'BOARD-85'])
			await expect(run.updated(h.context(), key, () => true)).rejects.toBeDefined();
		expect(h.http).toHaveBeenCalledTimes(1);
	});
	it.each([
		{ startAt: 0, total: 1, issues: [{ key: 'OTHER-1', fields: { updated } }] },
		{
			startAt: 0,
			total: 2,
			issues: [
				{ key: 'BOARD-1', fields: { updated } },
				{ key: 'BOARD-1', fields: { updated } },
			],
		},
		{ startAt: 0, total: 3, issues: [] },
		{ issues: [] },
	])('rejects malformed/looping/foreign-key results', async (response) => {
		const h = setup();
		h.http.mockResolvedValue({ status: 200, json: response, text: '' } as never);
		await expect(
			new IncrementalRefreshRun(h.plugin, h.targets).updated(h.context(), 'BOARD-1', () => true),
		).rejects.toBeDefined();
	});
	it('does not send after cancellation or captured credential changes', async () => {
		const h = setup();
		const run = new IncrementalRefreshRun(h.plugin, h.targets);
		h.settings.connections[0].apiToken = 'changed';
		await expect(run.updated(h.context(), 'BOARD-1', () => true)).rejects.toBeDefined();
		expect(h.http).not.toHaveBeenCalled();
	});
});
