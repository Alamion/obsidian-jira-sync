import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { FolderRefresh, inAutomationFolder } from '../../../src/automation/folderRefresh';
import { AutomationStore } from '../../../src/automation/automationStore';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { retryAfterTimestamp } from '../../../src/api/base';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
async function setup() {
	const h = moveHarness();
	const store = new AutomationStore(h.plugin);
	const initial = await store.add(1000);
	const rule = await store.edit(initial.id, 1, { enabled: true, cron: '* * * * *' }, 1000, 'UTC');
	const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
	return { ...h, store, rule, claim, runner: new FolderRefresh(h.plugin, store) };
}
describe('folder snapshot and serial scoped pull runner', () => {
	it('refuses a saved rule targeting the live config directory without reading notes', async () => {
		const h = await setup();
		h.app.vault.configDir = 'Config';
		const read = vi.spyOn(h.app.vault, 'read');
		const result = await h.runner.run({ ...h.rule, folder: 'Config' }, h.claim, () => true);
		expect(result.kind).toBe('failed');
		expect(read).not.toHaveBeenCalled();
	});
	it('uses segment-aware folder descendants, including explicit root', () => {
		expect(inAutomationFolder('Tasks/Sub/a.md', 'Tasks')).toBe(true);
		expect(inAutomationFolder('Tasks-old/a.md', 'Tasks')).toBe(false);
		expect(inAutomationFolder('Any.md', '')).toBe(true);
	});

	it('counts local and unproven notes without any GET or new files', async () => {
		const h = await setup();
		h.app.vault.seedFile('Local.md', 'Local work');
		h.app.vault.seedFile('Unproven.md', '---\nkey: AUTO-1\n---\n');
		const result = await h.runner.run(h.rule, h.claim, () => true);
		expect(result.kind).toBe('partial');
		expect(result.counts).toMatchObject({ discovered: 2, local: 1, skipped: 1, unprocessed: 0 });
		expect(h.ledger).toEqual([]);
	});

	it('fails a deleted folder rather than creating it or enumerating the whole vault', async () => {
		const h = await setup(),
			files = vi.spyOn(h.app.vault, 'getMarkdownFiles');
		const result = await h.runner.run({ ...h.rule, folder: 'Missing' }, h.claim, () => true);
		expect(result.kind).toBe('failed');
		expect(files).not.toHaveBeenCalled();
		expect(h.ledger).toEqual([]);
	});

	it('stops same-account work after 429 and persists cooldown across rules and restart', async () => {
		const h = await setup();
		for (const key of ['AUTO-1', 'AUTO-2']) {
			const note = h.add(key);
			const context = captureRequestContext(h.settings.connections, 'a');
			h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, key)] = {
				path: note.file.path,
				ctime: note.file.stat.ctime,
			};
		}
		h.http.mockResolvedValue({ status: 429, headers: { 'Retry-After': '120' }, json: {}, text: '' } as any);
		const result = await h.runner.run(h.rule, h.claim, () => true);
		expect(h.http).toHaveBeenCalledTimes(1);
		expect(result.counts).toMatchObject({ failed: 1, skipped: 1 });
		const nextStore = new AutomationStore(h.plugin);
		expect(nextStore.notBefore(captureRequestContext(h.settings.connections, 'a'))).toBeGreaterThan(Date.now());
		await new FolderRefresh(h.plugin, nextStore).run(h.rule, h.claim, () => true);
		expect(h.http).toHaveBeenCalledTimes(1);
	});

	it('fails closed across all dispatch if a cooldown cannot be saved', async () => {
		const h = await setup(),
			note = h.add('AUTO-1');
		const context = captureRequestContext(h.settings.connections, 'a');
		h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, 'AUTO-1')] = {
			path: note.file.path,
			ctime: note.file.stat.ctime,
		};
		h.http.mockResolvedValue({ status: 429, headers: {}, json: {}, text: '' } as any);
		h.failSave(() => true);
		await expect(h.runner.run(h.rule, h.claim, () => true)).rejects.toThrow('automation-cooldown-save-failed');
		expect(h.store.dispatchBlocked).toBe(true);
	});

	it('caps stored details and accounts every skipped note', async () => {
		const h = await setup();
		for (let i = 0; i < 205; i++) h.app.vault.seedFile(`${i}.md`, `---\nkey: AUTO-${i}\n---\n`);
		const result = await h.runner.run(h.rule, h.claim, () => true);
		expect(result.problems).toHaveLength(200);
		expect(result.omittedProblems).toBe(5);
		expect(result.counts).toMatchObject({ discovered: 205, skipped: 205, unprocessed: 0 });
		expect(h.http).not.toHaveBeenCalled();
	});
});

describe('allowlisted Retry-After metadata', () => {
	it('parses delta/date and rejects invalid, expired or unbounded values', () => {
		const now = Date.parse('2026-12-01T10:00:00Z');
		expect(retryAfterTimestamp({ 'retry-after': '60' }, now)).toBe(now + 60000);
		expect(retryAfterTimestamp({ 'Retry-After': 'Tue, 01 Dec 2026 10:02:00 GMT' }, now)).toBe(now + 120000);
		for (const value of ['invalid', '-1', '0', '999999999999999999999999', 'Tue, 01 Dec 2026 09:00:00 GMT'])
			expect(retryAfterTimestamp({ 'Retry-After': value }, now)).toBeUndefined();
	});
});
