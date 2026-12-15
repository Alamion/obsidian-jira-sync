import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { currentIssueContext, scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { transform_string_to_functions_mappings } from '../../../src/tools/convertFunctionString';
import { PullService } from '../../../src/sync/pullService';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { StatusRefreshService } from '../../../src/kanban/statusRefresh';
import { FolderRefresh } from '../../../src/automation/folderRefresh';
import { AutomationStore } from '../../../src/automation/automationStore';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const dispose: Array<() => void> = [];
afterEach(() => {
	dispose.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
});
async function setup(expression = 'related.one()?.fields.summary') {
	const h = moveHarness();
	dispose.push(h.dispose);
	const { file, ref } = h.add();
	await h.app.vault.process(
		file,
		() => `---\nkey: ${ref.issueKey}\nstatus: To Do\nkeep: intact\n---\nPersonal text\n`,
	);
	const context = currentIssueContext(h.plugin);
	h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, ref.issueKey)] = {
		path: file.path,
		ctime: file.stat.ctime,
	};
	h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
		{
			keep: {
				fromJira: expression,
				toJira: 'null',
				related: { schemaVersion: 1, sources: [{ alias: 'source', selector: { kind: 'parent' } }] },
			},
		},
		false,
	);
	const fields = {
		parent: { key: 'OTHER-1' },
		status: { id: '1', name: 'To Do' },
		priority: { name: 'Low' },
		updated: '2026-01-01T00:00:00Z',
	};
	h.remote.set(ref.issueKey, fields);
	h.remote.set('OTHER-1', { summary: 'intact' });
	const target = { path: file.path, fileCtime: file.stat.ctime, file, ref, issueKey: ref.issueKey, context };
	const pull = new PullService(h.plugin);
	const run = () => pull.refresh(target, () => true);
	const board = new StatusRefreshService(h.plugin, h.environment, new PendingSyncStore(h.plugin, h.environment));
	const original = h.http.getMockImplementation()!;
	const fail = (status: number) =>
		h.http.mockImplementation((p) =>
			p.url.includes('/OTHER-1')
				? Promise.resolve({ status, json: {}, headers: { 'Retry-After': '60' } } as never)
				: original(p),
		);
	return {
		...h,
		file,
		target,
		run,
		board,
		fail,
		restore: () => h.http.mockImplementation(original),
		bytes: () => h.app.vault.read(file),
	};
}
describe('background', () => {
	it('bootstraps only an equal projection, recovers after 403 and checks drift without another request', async () => {
		const h = await setup();
		h.remote.set('OTHER-1', { summary: 'changed' });
		expect(await h.run()).toMatchObject({ reason: 'initial-pull-required' });
		h.remote.set('OTHER-1', { summary: 'intact' });
		expect(await h.run()).toMatchObject({ kind: 'current' });
		const before = await h.bytes();
		h.fail(403);
		expect(await h.run()).toMatchObject({ kind: 'failed', status: 403 });
		expect(await h.bytes()).toBe(before);
		h.restore();
		h.remote.set('OTHER-1', { summary: 'new value' });
		const count = h.ledger.length;
		expect(await h.run()).toMatchObject({ kind: 'updated' });
		expect(h.ledger.slice(count).map((r) => r.key)).toEqual(['BOARD-1', 'OTHER-1']);
		expect(await h.bytes()).toContain('keep: new value');
		await h.app.vault.process(h.file, (s) => s + 'local');
		expect(await h.run()).toMatchObject({ reason: 'locally-modified' });
		expect(h.ledger).toHaveLength(count + 2);
	});
	it.each(['editor', 'journal', 'account', 'contract'])('fails closed on %s during source read', async (mode) => {
		const h = await setup();
		await h.run();
		const before = await h.bytes();
		h.remote.set('OTHER-1', { summary: 'new' });
		h.delay(async () => {
			if (h.ledger.at(-1)?.key !== 'OTHER-1') return;
			if (mode === 'editor')
				Object.assign(h.app.workspace, { getLeavesOfType: () => [{ view: { file: h.file } }] });
			if (mode === 'journal') Object.assign(h.settings, { pendingKanbanSync: { schemaVersion: 999 } });
			if (mode === 'account') h.settings.connections[0].username = 'new';
			if (mode === 'contract') h.settings.fetchIssue.expand.push('changelog');
		});
		expect(['failed', 'skipped']).toContain((await h.run()).kind);
		expect(await h.bytes()).toBe(before);
	});
});
describe('changed-only', () => {
	it('plans without dispatch, then reads both issues despite equal updated', async () => {
		const h = await setup();
		expect((await h.run()).kind).toBe('current');
		const run = h.board.createIncrementalRun([h.target]);
		const offset = h.ledger.length;
		h.remote.set('OTHER-1', { summary: 'new' });
		expect(await h.board.refresh(h.target, () => true, 'all', run, undefined, true)).toMatchObject({
			requiresRefresh: true,
		});
		expect(h.ledger).toHaveLength(offset);
		expect(await h.board.refresh(h.target, () => true, 'all', run)).toMatchObject({ kind: 'updated' });
		expect(await h.bytes()).toContain('keep: new');
		expect(h.ledger.slice(offset).map((r) => r.key)).toEqual(['BOARD-1', 'OTHER-1']);
	});
});
describe('cooldown', () => {
	it.each([true, false])('observes source Retry-After even when consumed=%s', async (consumed) => {
		const h = await setup(consumed ? undefined : '"intact"');
		h.fail(429);
		const result = await h.run();
		expect(result).toMatchObject({ kind: consumed ? 'failed' : 'current', status: 429 });
		expect(result.retryAfterAtUtc).toBeGreaterThan(Date.now() + 50000);
		const store = new AutomationStore(h.plugin);
		const report = await new FolderRefresh(h.plugin, store).run({ folder: '' } as never, {} as never, () => true);
		expect(report.problems).toContainEqual(expect.objectContaining({ reason: 'related-read-failed' }));
		expect(store.notBefore(h.target.context)).toBeGreaterThan(Date.now() + 50000);
	});
});
