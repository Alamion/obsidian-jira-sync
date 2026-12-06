import { afterEach, describe, expect, it, vi } from 'vitest';
import { TFolder, requestUrl } from 'obsidian';
import { parse, stringify } from 'yaml';
import JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { fetchAndOpenIssue } from '../../../src/commands/getIssue';
import { createOrUpdateIssueNote } from '../../../src/file_operations/getIssue';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { batchFetchAndCreateIssues } from '../../../src/commands/batchFetchIssues';
import { withIssueImport } from '../../../src/file_operations/issueImportCoordinator';
import type { JiraIssue } from '../../../src/interfaces';

const notices = vi.hoisted(() => [] as string[]);
vi.mock('obsidian', async (original) => ({
	...(await original<typeof import('obsidian')>()),
	requestUrl: vi.fn(),
	Notice: class {
		constructor(message: string) {
			notices.push(message);
		}
	},
}));
vi.mock('../../../src/settings/JiraSettingTab', () => ({ JiraSettingTab: class {} }));
vi.mock('../../../src/commands', () => ({}));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {}, JQLSearchModal: class {} }));
vi.mock('../../../src/postprocessing/livePreview', () => ({ createJiraSyncExtension: vi.fn() }));
vi.mock('../../../src/postprocessing/reading', () => ({ hideJiraPointersReading: vi.fn() }));

async function harness() {
	let disk = structuredClone(DEFAULT_SETTINGS);
	disk.connections = ['a', 'b'].map((id) => ({
		...structuredClone(DEFAULT_SETTINGS.connections[0]),
		connectionId: id,
		jiraUrl: `https://jira.invalid/${id}`,
		apiToken: `secret-${id}`,
		apiVersion: '3' as const,
	}));
	disk.global.issuesFolder = 'issues';
	disk.fetchIssue.filenameTemplate = '{summary}';
	disk.issueKeyToFilePathCache = { 'DUP-1': 'issues/A.md' };
	const plugin = new JiraPlugin();
	plugin.register = vi.fn();
	vi.spyOn(plugin, 'loadData').mockImplementation(async () => JSON.parse(JSON.stringify(disk)));
	vi.spyOn(plugin, 'saveData').mockImplementation(async (data) => {
		disk = JSON.parse(JSON.stringify(data));
	});
	await plugin.loadSettings();
	const internals = plugin as unknown as { initializeCache(): void; registerVaultEventListeners(): void };
	internals.initializeCache();
	internals.registerVaultEventListeners();
	const vault = plugin.app.vault;
	const getAbstract = vault.getAbstractFileByPath.bind(vault);
	vi.spyOn(vault, 'getAbstractFileByPath').mockImplementation((path) => {
		if (path !== 'issues') return getAbstract(path);
		const folder = new TFolder();
		folder.path = 'issues';
		folder.children = vault.getMarkdownFiles().filter((file) => file.path.startsWith('issues/'));
		return folder;
	});
	vi.spyOn(vault, 'getFolderByPath').mockImplementation((path) =>
		path === 'issues' ? (vault.getAbstractFileByPath(path) as TFolder) : null,
	);
	const create = vault.create.bind(vault);
	vi.spyOn(vault, 'create').mockImplementation(async (path, text) => {
		if (vault.getFileByPath(path)) throw new Error('File already exists');
		return create(path, text);
	});
	vi.spyOn(plugin.app.metadataCache, 'getFileCache').mockImplementation((file) => ({
		frontmatter: parse(/^---\n([\s\S]*?)\n---/.exec(vault.contents.get(file) ?? '')?.[1] ?? '') ?? {},
	}));
	vi.spyOn(plugin.app.fileManager, 'processFrontMatter').mockImplementation(async (file, change) => {
		await vault.process(file, (text) => {
			const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
			const fm = parse(match?.[1] ?? '') ?? {};
			change(fm);
			return `---\n${stringify(fm)}---\n${text.slice(match?.[0].length ?? 0)}`;
		});
	});
	const issue = (id: string, summary = id.toUpperCase()) =>
		({
			key: 'DUP-1',
			self: `https://jira.invalid/${id}/rest/api/3/issue/DUP-1`,
			fields: {
				summary,
				description: null,
				status: { id: '1', name: 'Open' },
				aggregateprogress: { percent: 0 },
			},
		}) as unknown as JiraIssue;
	vi.mocked(requestUrl).mockImplementation(
		async (request) =>
			({
				status: 200,
				text: '',
				json: issue(new URL(request.url).pathname.split('/')[1]),
			}) as Awaited<ReturnType<typeof requestUrl>>,
	);
	const seed = (id: string, path = `issues/${id.toUpperCase()}.md`) =>
		vault.seedFile(
			path,
			`---\nkey: DUP-1\nself: ${issue(id).self}\nsummary: original ${id}\n---\nPreserve body ${id}.\n`,
		);
	const context = (id: string) => captureRequestContext(plugin.settings.connections, id);
	const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
	return {
		plugin,
		vault,
		issue,
		seed,
		context,
		errors,
		disk: () => disk,
		reload: async () => {
			await plugin.loadSettings();
			internals.initializeCache();
		},
	};
}

afterEach(() => vi.restoreAllMocks());

describe('ordinary import account isolation (real entry point and writer)', () => {
	it('creates and updates numeric-self responses through the ordinary writer', async () => {
		const h = await harness();
		const response = { ...h.issue('a'), id: '108205', self: 'https://jira.invalid/a/rest/api/2/issue/108205' };
		await createOrUpdateIssueNote(h.plugin, response, undefined, undefined, h.context('a'));
		const path = h.plugin.getFilePathForIssueKey(response.key, h.context('a'))!;
		expect(path).toBeTruthy();
		await createOrUpdateIssueNote(
			h.plugin,
			{
				...response,
				fields: { ...response.fields, summary: 'numeric updated' },
			},
			path,
			undefined,
			h.context('a'),
		);
		expect(await h.vault.read(h.vault.getFileByPath(path)!)).toContain('numeric updated');
		await expect(
			createOrUpdateIssueNote(h.plugin, { ...response, id: '999' }, path, undefined, h.context('a')),
		).rejects.toThrow('issue-response-scope-mismatch');
	});
	it('batch reports failed local writes instead of counting them as successful imports', async () => {
		const h = await harness();
		vi.spyOn(h.vault, 'create').mockRejectedValueOnce(new Error('fixture disk failure'));
		vi.mocked(requestUrl).mockResolvedValue({
			status: 200,
			text: '',
			json: { issues: [h.issue('a')], isLast: true },
		} as Awaited<ReturnType<typeof requestUrl>>);
		notices.length = 0;
		await batchFetchAndCreateIssues(h.plugin, 'key = DUP-1');
		expect(h.errors).toHaveBeenCalled();
		expect(notices.some((message) => /0.*1/.test(message))).toBe(true);
		expect(notices.some((message) => message.includes('imported successfully'))).toBe(false);
	});
	it('batch reports an occupied board import lease as failure, not successful void', async () => {
		const h = await harness();
		vi.mocked(requestUrl).mockResolvedValue({
			status: 200,
			text: '',
			json: { issues: [h.issue('a')], isLast: true },
		} as Awaited<ReturnType<typeof requestUrl>>);
		notices.length = 0;
		await withIssueImport(h.plugin, h.context('a'), 'DUP-1', async () => {
			await batchFetchAndCreateIssues(h.plugin, 'key = DUP-1');
		});
		expect(h.errors).toHaveBeenCalled();
		expect(notices.some((message) => /0.*1/.test(message))).toBe(true);
		expect(notices.some((message) => message.includes('imported successfully'))).toBe(false);
		expect(h.vault.getMarkdownFiles()).toHaveLength(0);
	});
	it('retains one captured account across batch search and all local imports after selection changes', async () => {
		const h = await harness(),
			a = h.seed('a'),
			before = await h.vault.read(a),
			urls: string[] = [];
		h.plugin.settings.currentConnectionIndex = 1;
		vi.mocked(requestUrl).mockImplementation(async (request) => {
			urls.push(request.url);
			h.plugin.settings.currentConnectionIndex = 0;
			return {
				status: 200,
				text: '',
				json: request.url.endsWith('/approximate-count')
					? { count: 1 }
					: { issues: [h.issue('b')], isLast: true },
			} as Awaited<ReturnType<typeof requestUrl>>;
		});
		await batchFetchAndCreateIssues(h.plugin, 'key = DUP-1');
		expect(urls.every((url) => url.startsWith('https://jira.invalid/b/'))).toBe(true);
		expect(await h.vault.read(a)).toBe(before);
		expect(await h.vault.read(h.vault.getFileByPath('issues/B.md')!)).toContain('summary: B');
		expect(h.errors).not.toHaveBeenCalled();
	});
	it('does not let a legacy key-only hint overwrite another server, and persists separate scoped paths', async () => {
		const h = await harness(),
			a = h.seed('a'),
			original = await h.vault.read(a);
		h.plugin.settings.currentConnectionIndex = 1;
		await fetchAndOpenIssue(h.plugin, null, 'DUP-1');
		expect(await h.vault.read(a)).toBe(original);
		const b = h.vault.getFileByPath('issues/B.md')!;
		expect(await h.vault.read(b)).toContain('summary: B');
		expect(h.disk().issueKeyToFilePathCache[scopedIssueCacheKey(h.context('b'), 'DUP-1')]).toEqual({
			path: b.path,
			ctime: b.stat.ctime,
		});
		const bBytes = await h.vault.read(b);
		h.plugin.settings.currentConnectionIndex = 0;
		await fetchAndOpenIssue(h.plugin, null, 'DUP-1');
		expect(await h.vault.read(a)).toContain('summary: A');
		expect(await h.vault.read(b)).toBe(bBytes);
		await h.reload();
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('a'))).toBe(a.path);
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('b'))).toBe(b.path);
		expect(h.disk().issueKeyToFilePathCache['DUP-1']).toBe('issues/A.md');
		expect(h.errors).not.toHaveBeenCalled();
	});

	it('keeps the fetch-captured account when global selection changes before HTTP completes', async () => {
		const h = await harness(),
			a = h.seed('a'),
			b = h.seed('b');
		const original = await h.vault.read(a);
		vi.mocked(requestUrl).mockImplementationOnce(async () => {
			h.plugin.settings.currentConnectionIndex = 0;
			return { status: 200, text: '', json: h.issue('b', 'B updated') } as Awaited<ReturnType<typeof requestUrl>>;
		});
		h.plugin.settings.currentConnectionIndex = 1;
		await fetchAndOpenIssue(h.plugin, null, 'DUP-1');
		expect(await h.vault.read(a)).toBe(original);
		expect(await h.vault.read(b)).toContain('B updated');
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('b'))).toBe(b.path);
		expect(h.plugin.settings.issueKeyToFilePathCache[scopedIssueCacheKey(h.context('a'), 'DUP-1')]).toBeUndefined();
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('a'))).toBe(a.path);
		expect(h.errors).not.toHaveBeenCalled();
	});

	it('rejects an explicitly selected foreign-server file and revalidates poisoned scoped cache hints', async () => {
		const h = await harness(),
			a = h.seed('a'),
			b = h.seed('b'),
			original = await h.vault.read(a);
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b'), a.path, undefined, h.context('b')),
		).rejects.toThrow('issue-note-scope-mismatch');
		expect(await h.vault.read(a)).toBe(original);
		h.errors.mockClear();
		await h.plugin.saveSettings((settings) => ({
			issueKeyToFilePathCache: {
				...settings.issueKeyToFilePathCache,
				[scopedIssueCacheKey(h.context('b'), 'DUP-1')]: a.path,
			},
		}));
		await h.reload();
		await createOrUpdateIssueNote(h.plugin, h.issue('b'), undefined, undefined, h.context('b'));
		expect(await h.vault.read(a)).toBe(original);
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('b'))).toBe(b.path);
		expect(h.errors).not.toHaveBeenCalled();
	});

	it('blocks duplicate and unattributed candidates rather than choosing a file by traversal order', async () => {
		const h = await harness(),
			b = h.seed('b'),
			copy = h.seed('b', 'issues/copy.md');
		const before = await Promise.all([b, copy].map((file) => h.vault.read(file)));
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b'), undefined, undefined, h.context('b')),
		).rejects.toThrow('issue-note-scope-ambiguous');
		expect(await Promise.all([b, copy].map((file) => h.vault.read(file)))).toEqual(before);
		await h.vault.delete(copy);
		await h.vault.process(b, () => '---\nkey: DUP-1\n---\nUnknown owner\n');
		h.errors.mockClear();
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b'), undefined, undefined, h.context('b')),
		).rejects.toThrow('issue-note-scope-ambiguous');
		expect(await h.vault.read(b)).toContain('Unknown owner');
	});

	it('refuses filename collisions and connection replacement without overwriting existing notes', async () => {
		const h = await harness(),
			a = h.seed('a'),
			before = await h.vault.read(a);
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b', 'A'), undefined, undefined, h.context('b')),
		).rejects.toThrow('File already exists');
		expect(await h.vault.read(a)).toBe(before);
		const context = h.context('b');
		h.plugin.settings.connections[1].jiraUrl = 'https://replacement.invalid';
		await expect(createOrUpdateIssueNote(h.plugin, h.issue('b'), undefined, undefined, context)).rejects.toThrow(
			'connection-changed',
		);
		expect(h.vault.getFileByPath('issues/B.md')).toBeNull();
		expect(h.plugin.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, 'DUP-1')]).toBeUndefined();
	});

	it('preserves exact scoped stamps through rename/rebuild/restart and removes only deleted paths', async () => {
		const h = await harness();
		await createOrUpdateIssueNote(h.plugin, h.issue('a'), undefined, undefined, h.context('a'));
		await createOrUpdateIssueNote(h.plugin, h.issue('b'), undefined, undefined, h.context('b'));
		const a = h.vault.getFileByPath('issues/A.md')!,
			b = h.vault.getFileByPath('issues/B.md')!;
		await h.vault.rename(b, 'issues/renamed.md');
		await vi.waitFor(() =>
			expect(h.disk().issueKeyToFilePathCache[scopedIssueCacheKey(h.context('b'), 'DUP-1')]).toEqual({
				path: b.path,
				ctime: b.stat.ctime,
			}),
		);
		await h.plugin.rebuildCache();
		await h.reload();
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('a'))).toBe(a.path);
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('b'))).toBe(b.path);
		await h.vault.delete(b);
		await vi.waitFor(() => expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('b'))).toBeUndefined());
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('a'))).toBe(a.path);
		expect(h.errors).not.toHaveBeenCalled();
	});

	it('cannot lend a scoped stamp to a replacement file or publish one after a failed save', async () => {
		const h = await harness();
		await createOrUpdateIssueNote(h.plugin, h.issue('b'), undefined, undefined, h.context('b'));
		const old = h.vault.getFileByPath('issues/B.md')!,
			bytes = await h.vault.read(old);
		h.vault.files.delete(old.path);
		const replacement = h.vault.seedFile(old.path, bytes, old.stat.ctime + 1);
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b', 'Do not overwrite'), undefined, undefined, h.context('b')),
		).rejects.toThrow('issue-note-scope-ambiguous');
		expect(await h.vault.read(replacement)).toBe(bytes);
		vi.mocked(h.plugin.saveData).mockRejectedValueOnce(new Error('save failed'));
		await expect(h.plugin.setFilePathForIssueKey('OTHER-1', replacement.path, h.context('b'))).rejects.toThrow(
			'save failed',
		);
		expect(h.plugin.getFilePathForIssueKey('OTHER-1', h.context('b'))).toBeUndefined();
	});

	it('does not reinterpret an existing stamped note after editing the connection account at the same URL', async () => {
		const h = await harness(),
			b = h.seed('b');
		await h.plugin.setFilePathForIssueKey('DUP-1', b.path, h.context('b'));
		const before = await h.vault.read(b);
		h.plugin.settings.connections[1].username = 'replacement-account';
		await h.plugin.rebuildCache();
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b', 'Wrong account'), undefined, undefined, h.context('b')),
		).rejects.toThrow('issue-note-scope-ambiguous');
		expect(await h.vault.read(b)).toBe(before);
		h.errors.mockClear();
		await expect(
			createOrUpdateIssueNote(
				h.plugin,
				h.issue('b', 'Wrong explicit account'),
				b.path,
				undefined,
				h.context('b'),
			),
		).rejects.toThrow('issue-note-scope-mismatch');
		expect(await h.vault.read(b)).toBe(before);
	});

	it('keeps two accounts at one URL separate when their default-template notes have no self field', async () => {
		const h = await harness();
		h.plugin.settings.connections[1].jiraUrl = h.plugin.settings.connections[0].jiraUrl;
		await createOrUpdateIssueNote(h.plugin, h.issue('a', 'Account B'), undefined, undefined, h.context('b'));
		await createOrUpdateIssueNote(h.plugin, h.issue('a', 'Account A'), undefined, undefined, h.context('a'));
		await h.reload();
		const b = h.vault.getFileByPath('issues/Account B.md')!;
		const beforeB = await h.vault.read(b);
		await createOrUpdateIssueNote(
			h.plugin,
			h.issue('a', 'Updated account A'),
			undefined,
			undefined,
			h.context('a'),
		);
		expect(await h.vault.read(b)).toBe(beforeB);
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('a'))).toBe('issues/Account A.md');
		expect(h.plugin.getFilePathForIssueKey('DUP-1', h.context('b'))).toBe(b.path);
		expect(h.errors).not.toHaveBeenCalled();
	});

	it('rejects a foreign-server response even when the selected default-template note has no self field', async () => {
		const h = await harness();
		await createOrUpdateIssueNote(h.plugin, h.issue('a'), undefined, undefined, h.context('a'));
		const a = h.vault.getFileByPath('issues/A.md')!,
			before = await h.vault.read(a);
		await expect(
			createOrUpdateIssueNote(h.plugin, h.issue('b', 'Wrong server'), undefined, undefined, h.context('a')),
		).rejects.toThrow('issue-response-scope-mismatch');
		expect(await h.vault.read(a)).toBe(before);
		expect(h.vault.getFileByPath('issues/Wrong server.md')).toBeNull();
	});
});
