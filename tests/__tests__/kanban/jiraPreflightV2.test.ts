import { afterEach, describe, expect, it, vi } from 'vitest';
import { jiraMoveHarnessV2 as setup } from './jiraMoveFixturesV2';
import { request } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
afterEach(() => vi.restoreAllMocks());

describe('GET-only V2 aggregated Jira preflight', () => {
	it('reuses short-lived transition hints but allows a dialog to force fresh offers', async () => {
		const h = setup();
		await h.service.preflight(h.ref, ['finished']);
		h.source.dataGeneration++;
		expect((await h.service.preflight(h.ref, ['finished']))[0].state).toBe('allowed');
		expect(h.ledger.filter((row) => row.url.includes('/transitions'))).toHaveLength(1);
		expect(h.ledger).toHaveLength(2);
		h.transitions([]);
		expect((await h.service.preflight(h.ref, ['finished'], undefined, true))[0].state).toBe('blocked');
		expect(h.ledger.filter((row) => row.url.includes('/transitions'))).toHaveLength(2);
	});
	it('resolves canonical membership from fresh scoped offers without notes, journals or a transition', async () => {
		const h = setup(),
			before = await h.app.vault.read(h.file);
		expect(await h.service.preflight(h.ref, ['finished'])).toMatchObject([
			{
				state: 'allowed',
				actionIds: ['finish'],
				candidates: [{ connectionId: 'a', statusId: '4', transitionId: 'finish' }],
			},
		]);
		expect(h.ledger).toHaveLength(2);
		expect(h.ledger.every((row) => row.method === 'get')).toBe(true);
		expect(await h.app.vault.read(h.file)).toBe(before);
		expect(h.store.pending()).toEqual([]);
		expect(h.app.fileManager.writes).toEqual([]);
	});
	it('uses local membership for same-column no-op without any remote metadata', async () => {
		const h = setup();
		expect(await h.service.preflight(h.ref, ['current'])).toMatchObject([{ state: 'allowed', actionIds: [] }]);
		expect(h.ledger).toEqual([]);
	});
	it('shares one issue/offer read across targets, preserving no-op and invalid target reasons', async () => {
		const h = setup();
		const result = await h.service.preflight(h.ref, ['current', 'finished', '__jira_unlisted', '__jira_no_value']);
		expect(result.map((row) => row.state)).toEqual(['allowed', 'allowed', 'blocked', 'blocked']);
		expect(h.ledger).toHaveLength(2);
	});
	it('returns named canonical choices rather than silently choosing among destinations', async () => {
		const h = setup();
		h.transitions([
			{ id: 'review', name: 'Review action', to: { id: '3', name: 'Review' }, hasScreen: false, fields: {} },
			{ id: 'finish', name: 'Finish', to: { id: '4', name: 'Done' }, hasScreen: false, fields: {} },
		]);
		const result = (await h.service.preflight(h.ref, ['finished']))[0];
		expect(result).toMatchObject({
			state: 'blocked',
			reason: 'action-choice-required',
			actionIds: ['review', 'finish'],
		});
		expect(result.candidates?.map((row) => row.label)).toEqual(['Review action → Review', 'Finish → Done']);
	});
	it('applies an exact issue-type rule ahead of a general rule using the fresh issue type', async () => {
		const h = setup();
		h.config.jira.routing = [
			{ columnId: 'finished', connectionId: 'a', statusId: '3' },
			{ columnId: 'finished', connectionId: 'a', issueTypeId: 'bug', statusId: '4', transitionId: 'finish' },
		];
		expect(await h.service.preflight(h.ref, ['finished'])).toMatchObject([
			{ state: 'allowed', actionIds: ['finish'] },
		]);
	});
	it('matches exact names without borrowing another connection’s status IDs', async () => {
		const h = setup();
		h.config.jira.statusBindings.forEach((binding) => {
			binding.connectionId = 'b';
			binding.statusId = '99';
		});
		expect(await h.service.preflight(h.ref, ['finished'])).toMatchObject([
			{ state: 'allowed', actionIds: ['finish'], candidates: [{ statusId: '4' }] },
		]);
	});
	it.each(['screen', 'unknown-input'] as const)('retains required-input blocking: %s', async (fault) => {
		const h = setup();
		h.transitions([
			{
				id: 'finish',
				name: 'Finish',
				to: { id: '4', name: 'Done' },
				...(fault === 'screen' ? { hasScreen: true, fields: { resolution: { required: true } } } : {}),
			},
		]);
		expect((await h.service.preflight(h.ref, ['finished']))[0].state).toBe('blocked');
	});
	it.each(['generation', 'routing', 'local-value', 'ownership', 'account'] as const)(
		'rejects %s drift during transition metadata lookup',
		async (fault) => {
			const h = setup();
			let reads = 0;
			h.delay(async () => {
				if (++reads !== 2) return;
				if (fault === 'generation') h.source.dataGeneration++;
				if (fault === 'routing')
					h.config.jira.routing = [{ columnId: 'finished', connectionId: 'a', statusId: '3' }];
				if (fault === 'local-value')
					await h.app.vault.process(h.file, (text) => text.replace('status: To Do', 'status: Review'));
				if (fault === 'ownership') h.settings.localStageProperties = { schemaVersion: 999 };
				if (fault === 'account') h.settings.connections[0].username = 'other-user';
			});
			expect((await h.service.preflight(h.ref, ['finished']))[0].state).toBe('blocked');
			expect(h.store.pending()).toEqual([]);
			expect(h.app.fileManager.writes).toEqual([]);
			expect(h.ledger.every((row) => row.method === 'get')).toBe(true);
		},
	);
	it('ignores presentation changes without borrowing them as operational authority', async () => {
		const h = setup();
		h.delay(async () => {
			h.config.presentation.columnWidth = 480;
		});
		expect((await h.service.preflight(h.ref, ['finished']))[0].state).toBe('allowed');
	});
	it('rejects an unsaved V2 destination before any Jira request or journal write', async () => {
		const h = setup();
		expect(await h.service.move(request(h.ref, { targetColumnId: 'unsaved' }))).toMatchObject({
			kind: 'blocked',
			reason: 'invalid-target-column',
		});
		expect(h.ledger).toEqual([]);
		expect(h.store.pending()).toEqual([]);
	});
	it('refuses ordinary/replaced bindings before fetching permissions', async () => {
		const h = setup();
		h.config.jira.connectionBindings[0].fileCtime++;
		expect((await h.service.preflight(h.ref, ['finished']))[0].state).toBe('blocked');
		expect(h.ledger).toEqual([]);
	});
	it.each(['local', 'unconfigured', 'non-status', 'pending', 'ownership'] as const)(
		'keeps %s sources blocked before remote permission reads',
		async (fault) => {
			const h = setup();
			if (fault === 'local' || fault === 'unconfigured') Object.assign(h.config, { mode: fault });
			if (fault === 'non-status') h.source.groupingProperty = 'note.priority';
			if (fault === 'pending') vi.spyOn(h.store, 'isPending').mockReturnValue(true);
			if (fault === 'ownership') h.settings.localStageProperties = { schemaVersion: 999 };
			expect((await h.service.preflight(h.ref, ['finished']))[0].state).toBe('blocked');
			expect(h.ledger).toEqual([]);
			expect(h.app.fileManager.writes).toEqual([]);
		},
	);
	it('does not treat the canonical remote status name as an implicit local no-op', async () => {
		const h = setup();
		h.remote.set(h.ref.issueKey, { status: { id: 'unknown', name: 'Done' }, issuetype: { id: 'bug' } });
		h.transitions([]);
		expect(await h.service.preflight(h.ref, ['finished'])).toMatchObject([
			{ state: 'blocked', reason: 'transition-unavailable' },
		]);
		expect(h.ledger).toHaveLength(2);
	});
});
