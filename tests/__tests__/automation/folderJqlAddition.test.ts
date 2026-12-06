import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importHarness } from '../file_operations/importFixtures';
import { importFolderIssue } from '../../../src/sync/folderIssueImport';
import { fetchIssue, fetchIssuesByJQL } from '../../../src/api/issues';
import { AutomationStore } from '../../../src/automation/automationStore';
import { FolderRefresh } from '../../../src/automation/folderRefresh';
import { ScopedRequestError } from '../../../src/api/base';
import { TFolder } from 'obsidian';

vi.mock('../../../src/api/issues', async (original) => ({
	...(await original<typeof import('../../../src/api/issues')>()),
	fetchIssue: vi.fn(),
	fetchIssuesByJQL: vi.fn(),
}));
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
function harness() {
	const h = importHarness(),
		root = h.app.vault.getRoot();
	vi.spyOn(h.app.vault, 'getRoot').mockImplementation(() => {
		root.children = h.app.vault.getFiles();
		return root;
	});
	return h;
}

describe('opt-in folder JQL additions', () => {
	it('uses an exact existing folder without calling folder creation helpers', async () => {
		const h = harness(),
			folder = new TFolder();
		folder.path = 'Target';
		const lookup = h.app.vault.getAbstractFileByPath.bind(h.app.vault);
		vi.spyOn(h.app.vault, 'getAbstractFileByPath').mockImplementation((path) =>
			path === 'Target' ? (folder as never) : lookup(path),
		);
		const mkdir = vi.spyOn(h.app.vault, 'createFolder');
		vi.mocked(fetchIssue).mockResolvedValue(h.issue);
		expect(
			await importFolderIssue(
				h.plugin,
				folder,
				'Target',
				h.context,
				h.issue.key,
				() => true,
				() => {},
			),
		).toMatchObject({ kind: 'created', path: 'Target/Import (IMP-1).md' });
		expect(mkdir).not.toHaveBeenCalled();
	});
	it('does not lend persisted JQL permission to a changed account', async () => {
		const h = harness(),
			store = new AutomationStore(h.plugin);
		const rule = await store.add(
			1000,
			{
				folder: '',
				enabled: true,
				cron: '* * * * *',
				catchUpOnResume: false,
				jqlAddition: { enabled: true, rows: [{ connectionId: 'a', context: h.context, jql: 'key = IMP-1' }] },
			},
			'UTC',
		);
		const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		h.settings.connections[0].username = 'replacement';
		const result = await new FolderRefresh(h.plugin, store).run(rule, claim, () => true);
		expect(result.kind).toBe('failed');
		expect(result.problems).toContainEqual({ reason: 'jql-account-unavailable', connectionId: 'a' });
		expect(fetchIssuesByJQL).not.toHaveBeenCalled();
		expect(fetchIssue).not.toHaveBeenCalled();
	});
	it('blocks the whole plugin when a JQL cooldown cannot be durably saved', async () => {
		const h = harness(),
			store = new AutomationStore(h.plugin);
		const rule = await store.add(
			1000,
			{
				folder: '',
				enabled: true,
				cron: '* * * * *',
				catchUpOnResume: false,
				jqlAddition: { enabled: true, rows: [{ connectionId: 'a', context: h.context, jql: 'key = IMP-1' }] },
			},
			'UTC',
		);
		const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		h.failSave(() => true);
		vi.mocked(fetchIssuesByJQL).mockRejectedValueOnce(new ScopedRequestError('rejected', 'http-failed', 429));
		await expect(new FolderRefresh(h.plugin, store).run(rule, claim, () => true)).rejects.toThrow(
			'automation-cooldown-save-failed',
		);
		expect(store.dispatchBlocked).toBe(true);
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});
	it('reports oversize discovery without importing a truncated subset', async () => {
		const h = harness(),
			store = new AutomationStore(h.plugin);
		const rule = await store.add(
			1000,
			{
				folder: '',
				enabled: true,
				cron: '* * * * *',
				catchUpOnResume: false,
				jqlAddition: { enabled: true, rows: [{ connectionId: 'a', context: h.context, jql: 'project = IMP' }] },
			},
			'UTC',
		);
		const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		vi.mocked(fetchIssuesByJQL).mockResolvedValueOnce(
			Array.from({ length: 1001 }, (_, i) => ({ ...h.issue, key: 'IMP-' + i })),
		);
		const result = await new FolderRefresh(h.plugin, store).run(rule, claim, () => true);
		expect(result.kind).toBe('failed');
		expect(result.problems).toContainEqual({ reason: 'jql-addition-too-many', connectionId: 'a' });
		expect(fetchIssue).not.toHaveBeenCalled();
	});
	it('creates and stamps through the shared materializer without opening a note, then finds it anywhere', async () => {
		const h = harness(),
			root = h.app.vault.getRoot();
		vi.mocked(fetchIssue).mockResolvedValue(h.issue);
		const open = vi.spyOn(h.app.workspace, 'openLinkText');
		const first = await importFolderIssue(
			h.plugin,
			root,
			'',
			h.context,
			h.issue.key,
			() => true,
			() => {},
		);
		expect(first).toMatchObject({ kind: 'created', path: 'Import (IMP-1).md' });
		expect(open).not.toHaveBeenCalled();
		const file = h.app.vault.getFileByPath(first.path!)!;
		const bytes = await h.app.vault.read(file);
		expect(bytes).toContain(h.issue.self!);
		const other = new TFolder();
		other.path = 'Other';
		const lookup = h.app.vault.getAbstractFileByPath.bind(h.app.vault);
		vi.spyOn(h.app.vault, 'getAbstractFileByPath').mockImplementation((path) =>
			path === 'Other' ? (other as never) : lookup(path),
		);
		const second = await importFolderIssue(
			h.plugin,
			other,
			'Other',
			h.context,
			h.issue.key,
			() => true,
			() => {},
		);
		expect(second).toEqual({ kind: 'existing', path: first.path });
		expect(await h.app.vault.read(file)).toBe(bytes);
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
	});
	it('returns a truthful partial artifact when the cache stamp fails and never deletes it', async () => {
		const h = harness();
		vi.mocked(fetchIssue).mockResolvedValue(h.issue);
		vi.mocked(h.plugin.setFilePathForIssueKey).mockRejectedValueOnce(new Error('save-failed'));
		const result = await importFolderIssue(
			h.plugin,
			h.app.vault.getRoot(),
			'',
			h.context,
			h.issue.key,
			() => true,
			() => {},
		);
		expect(result).toEqual({ kind: 'failed', path: 'Import (IMP-1).md', reason: 'jql-import-unconfirmed' });
		expect(h.app.vault.getFileByPath(result.path!)).not.toBeNull();
	});
	it('rechecks cancellation after GET before creating', async () => {
		const h = harness();
		let active = true;
		vi.mocked(fetchIssue).mockImplementationOnce(async () => {
			active = false;
			return h.issue;
		});
		const result = await importFolderIssue(
			h.plugin,
			h.app.vault.getRoot(),
			'',
			h.context,
			h.issue.key,
			() => active,
			() => {},
		);
		expect(result).toMatchObject({ kind: 'skipped', reason: 'automation-rule-changed' });
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});
	it('persists opted-in queries, deduplicates overlaps and accounts created notes in a valid completion', async () => {
		const h = harness(),
			store = new AutomationStore(h.plugin);
		const row = { connectionId: 'a', context: h.context, jql: 'key = IMP-1' };
		const rule = await store.add(
			1000,
			{
				folder: '',
				enabled: true,
				cron: '* * * * *',
				catchUpOnResume: false,
				jqlAddition: { enabled: true, rows: [row, row] },
			},
			'UTC',
		);
		const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		vi.mocked(fetchIssuesByJQL).mockResolvedValue([h.issue]);
		vi.mocked(fetchIssue).mockResolvedValue(h.issue);
		const result = await new FolderRefresh(h.plugin, store).run(rule, claim, () => true);
		expect(result).toMatchObject({ kind: 'success', counts: { discovered: 1, created: 1, unprocessed: 0 } });
		await store.complete(rule.id, rule.revision, result, Date.now());
		expect(store.read()!.rules[0].state?.lastResult).toEqual(result);
		expect(fetchIssue).toHaveBeenCalledTimes(1);
	});
	it('halts a 429 scope but continues a different account and retains the cooldown', async () => {
		const h = harness(),
			store = new AutomationStore(h.plugin);
		const { captureRequestContext } = await import('../../../src/tools/kanbanConnection');
		const b = captureRequestContext(h.settings.connections, 'b');
		const rows = [h.context, h.context, b].map((context) => ({
			connectionId: context.connectionId,
			context,
			jql: 'key = IMP-1',
		}));
		const rule = await store.add(
			1000,
			{
				folder: '',
				enabled: true,
				cron: '* * * * *',
				catchUpOnResume: false,
				jqlAddition: { enabled: true, rows },
			},
			'UTC',
		);
		const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		vi.mocked(fetchIssuesByJQL)
			.mockRejectedValueOnce(new ScopedRequestError('rejected', 'http-failed', 429))
			.mockResolvedValue([]);
		const result = await new FolderRefresh(h.plugin, store).run(rule, claim, () => true);
		expect(result.kind).toBe('failed');
		expect(fetchIssuesByJQL).toHaveBeenCalledTimes(2);
		expect(store.notBefore(h.context)).toBeGreaterThan(Date.now());
		expect(result.problems.length).toBeGreaterThan(0);
	});
});
