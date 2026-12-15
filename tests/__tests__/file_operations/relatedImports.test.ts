import { afterEach, describe, expect, it, vi } from 'vitest';
import { Notice } from 'obsidian';
import { moveHarness } from '../kanban/moveFixtures';
import { currentIssueContext } from '../../../src/tools/cacheUtils';
import { transform_string_to_functions_mappings } from '../../../src/tools/convertFunctionString';
import { importBoardIssue } from '../../../src/kanban/creation/boardIssueImport';
import { importFolderIssue } from '../../../src/sync/folderIssueImport';
import { fetchAndOpenIssue } from '../../../src/commands/getIssue';
import { batchFetchAndCreateIssues } from '../../../src/commands/batchFetchIssues';
import { withIssueImport } from '../../../src/file_operations/issueImportCoordinator';
vi.mock('../../../src/modals', () => ({}));
vi.mock('obsidian', async (original) => ({
	...(await original<typeof import('obsidian')>()),
	requestUrl: vi.fn(),
	Notice: vi.fn(),
}));
const dispose: Array<() => void> = [];
afterEach(() => {
	dispose.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
	vi.clearAllMocks();
});
async function setup() {
	const h = moveHarness();
	vi.spyOn(h.app.vault, 'getRoot').mockReturnValue(h.app.vault.getRoot());
	dispose.push(h.dispose);
	const context = currentIssueContext(h.plugin);
	h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
		{
			value: {
				fromJira: 'related.one()?.fields.summary',
				toJira: 'null',
				related: { schemaVersion: 1, sources: [{ alias: 'source', selector: { kind: 'parent' } }] },
			},
		},
		false,
	);
	const template = h.app.vault.seedFile('template.md', '---\nkey: ""\nstatus: ""\nvalue: old\n---\nPersonal text\n');
	h.settings.global.templatePath = template.path;
	h.settings.global.issuesFolder = 'Issues';
	h.settings.fetchIssue.filenameTemplate = '{key}';
	h.settings.fetchIssue.fields = ['summary'];
	h.remote.set('MAIN-1', {
		summary: 'Main',
		parent: { key: 'OTHER-1' },
		status: { id: '1', name: 'To Do' },
		updated: '2026-01-01T00:00:00Z',
	});
	h.remote.set('OTHER-1', { summary: 'prepared' });
	const board = () =>
		importBoardIssue(h.plugin, {
			connectionId: 'a',
			key: 'MAIN-1',
			name: 'Main',
			folder: '',
			templatePath: template.path,
			sourceRevision: JSON.stringify([{ filters: { and: ['file.ext == "md"'] } }, {}]),
			current: () => true,
			bind: async () => true,
		});
	const folder = () =>
		importFolderIssue(
			h.plugin,
			h.app.vault.getRoot(),
			'',
			context,
			'MAIN-1',
			() => true,
			() => {},
		);
	return { ...h, context, board, folder, template };
}
describe('materializer', () => {
	it.each(['board', 'folder'] as const)(
		'creates just one prepared %s note and respects the import lease',
		async (adapter) => {
			const h = await setup();
			await withIssueImport(h.plugin, h.context, 'MAIN-1', async () => {
				expect((await h[adapter]()).kind).not.toMatch(/confirmed|created/);
			});
			expect(h.ledger).toHaveLength(0);
			expect(await h[adapter]()).toMatchObject({ kind: adapter === 'board' ? 'confirmed' : 'created' });
			const files = h.app.vault.getMarkdownFiles().filter((f) => f !== h.template);
			expect(files).toHaveLength(1);
			expect(await h.app.vault.read(files[0])).toContain('value: prepared');
			expect(h.ledger.filter((r) => r.key === 'OTHER-1')).toHaveLength(1);
			expect(h.ledger.every((r) => r.method === 'get')).toBe(true);
		},
	);
	it.each(['template', 'account', 'signature'])('prevents creation on %s race', async (race) => {
		const h = await setup();
		h.delay(async () => {
			if (h.ledger.at(-1)?.key !== 'OTHER-1') return;
			if (race === 'template') await h.app.vault.process(h.template, (s) => s + 'edit');
			if (race === 'account') h.settings.connections[0].username = 'changed';
			if (race === 'signature') h.settings.fetchIssue.filenameTemplate = 'changed';
		});
		await h.folder();
		expect(h.ledger.at(-1)?.key).toBe('OTHER-1');
		expect(h.app.vault.getMarkdownFiles()).toEqual([h.template]);
	});
	it('keeps a late partial artifact without claiming success', async () => {
		const h = await setup();
		vi.mocked(h.plugin.setFilePathForIssueKey).mockRejectedValueOnce(new Error('unavailable'));
		expect(await h.folder()).toMatchObject({ kind: 'failed', reason: 'jql-import-unconfirmed' });
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(2);
	});
});
describe('commands', () => {
	it('upgrades a restricted custom-key pull only for an active property', async () => {
		const h = await setup();
		await fetchAndOpenIssue(h.plugin, null, 'MAIN-1');
		expect(h.ledger.map((r) => r.key)).toEqual(['MAIN-1', 'MAIN-1', 'OTHER-1']);
		await h.app.vault.process(h.template, (s) => s.replace('value: old\n', ''));
		await fetchAndOpenIssue(h.plugin, null, 'MAIN-2');
		expect(h.ledger.slice(3).map((r) => r.key)).toEqual(['MAIN-2']);
	});
	it('counts only successful batch imports and never writes an unreadable source', async () => {
		const h = await setup();
		h.http.mockResolvedValueOnce({
			status: 200,
			json: {
				total: 2,
				startAt: 0,
				issues: ['MAIN-1', 'MAIN-2'].map((key) => ({ key, fields: { summary: key } })),
			},
		} as never);
		h.remote.set('MAIN-2', { parent: { key: 'invalid' } });
		await batchFetchAndCreateIssues(h.plugin, 'project = MAIN');
		expect(h.app.vault.getFileByPath('Issues/MAIN-1.md')).toBeTruthy();
		expect(h.app.vault.getFileByPath('Issues/MAIN-2.md')).toBeFalsy();
		expect(vi.mocked(Notice).mock.calls.at(-1)?.[0]).toMatch(/1.*1/);
	});
});
