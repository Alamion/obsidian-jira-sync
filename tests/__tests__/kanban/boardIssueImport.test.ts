import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importBoardIssue } from '../../../src/kanban/creation/boardIssueImport';
import { moveHarness } from './moveFixtures';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
function setup() {
	const h = moveHarness();
	vi.spyOn(h.app.workspace, 'openLinkText');
	h.settings.connections.forEach((c) => {
		c.jiraUrl = `https://jira.invalid/${c.connectionId}`;
	});
	h.settings.fetchIssue.filenameTemplate = '{summary} ({key})';
	h.remote.set('BOARD-1', { summary: 'Imported', status: { id: '1', name: 'To Do' } });
	h.http.mockImplementation(async (request) => {
		h.ledger.push({ method: request.method!, key: 'BOARD-1', body: null, url: request.url });
		return {
			status: 200,
			text: '',
			json: {
				key: 'BOARD-1',
				self: 'https://jira.invalid/a/rest/api/2/issue/BOARD-1',
				fields: h.remote.get('BOARD-1'),
			},
		} as never;
	});
	vi.mocked(h.plugin.setFilePathForIssueKey).mockImplementation(async (key, path, context) => {
		h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context!, key)] = {
			path,
			ctime: h.app.vault.getFileByPath(path)!.stat.ctime,
		};
	});
	const options = {
		connectionId: 'a',
		key: 'BOARD-1',
		name: '',
		folder: '',
		templatePath: '',
		sourceRevision: JSON.stringify([{ filters: { and: ['file.ext == "md"'] } }, {}]),
		current: () => true,
		bind: vi.fn(async () => true),
	};
	return { ...h, options };
}
describe('GET-only board import', () => {
	it('requires the canonical key even when the board uses an aliased key property', async () => {
		const h = setup();
		h.settings.fieldMapping.fieldMappings.key = { fromJira: () => 'OTHER-9', toJira: () => null };
		expect((await importBoardIssue(h.plugin, { ...h.options, keyProperty: 'ticket' })).kind).toBe('blocked');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});
	it('preserves a colliding user file and permits a corrected custom name without overwriting it', async () => {
		const h = setup(),
			user = h.app.vault.seedFile('Imported (BOARD-1).md', 'User content');
		expect(await importBoardIssue(h.plugin, h.options)).toMatchObject({
			kind: 'blocked',
			reason: 'creation-path-exists',
		});
		expect(await h.app.vault.read(user)).toBe('User content');
		expect((await importBoardIssue(h.plugin, { ...h.options, name: 'Safe custom' })).kind).toBe('confirmed');
		expect(await h.app.vault.read(user)).toBe('User content');
	});
	it.each(['../Escape', 'Nested/name'])(
		'rejects unsafe custom name %s before GET or preference persistence',
		async (name) => {
			const h = setup();
			expect((await importBoardIssue(h.plugin, { ...h.options, name })).kind).toBe('blocked');
			expect(h.http).not.toHaveBeenCalled();
			expect(h.plugin.saveSettings).not.toHaveBeenCalled();
		},
	);
	it('blocks ambiguous canonical duplicates anywhere in the vault before GET', async () => {
		const h = setup(),
			content = '---\nkey: BOARD-1\nself: https://jira.invalid/a/rest/api/2/issue/BOARD-1\n---\n';
		h.app.vault.seedFile('Outside/One.md', content);
		h.app.vault.seedFile('Elsewhere/Two.md', content);
		expect(await importBoardIssue(h.plugin, h.options)).toMatchObject({
			kind: 'blocked',
			reason: 'issue-note-scope-ambiguous',
		});
		expect(h.http).not.toHaveBeenCalled();
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(2);
		for (const file of h.app.vault.getMarkdownFiles()) expect(await h.app.vault.read(file)).toBe(content);
	});
	it('keeps an unrelated path collision byte-identical and permits an explicit corrected name', async () => {
		const h = setup(),
			other = h.app.vault.seedFile('Collision.md', 'User-only content');
		expect(await importBoardIssue(h.plugin, { ...h.options, name: 'Collision' })).toMatchObject({
			kind: 'blocked',
			reason: 'creation-path-exists',
		});
		expect(await h.app.vault.read(other)).toBe('User-only content');
		expect((await importBoardIssue(h.plugin, { ...h.options, name: 'Corrected' })).kind).toBe('confirmed');
		expect(h.app.vault.getFileByPath('Corrected.md')).toBeTruthy();
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(2);
	});
	it.each(['rename', 'edit'] as const)(
		'does not confirm binding after %s during scoped cache save',
		async (change) => {
			const h = setup(),
				save = vi.mocked(h.plugin.setFilePathForIssueKey).getMockImplementation()!;
			vi.mocked(h.plugin.setFilePathForIssueKey).mockImplementation(async (...args) => {
				await save(...args);
				const file = h.app.vault.getFileByPath('Imported (BOARD-1).md')!;
				if (change === 'rename') await h.app.vault.rename(file, 'Moved after stamp.md');
				else await h.app.vault.process(file, (body) => body + '\nUser changes after stamp.\n');
			});
			expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('note-created-unbound');
			expect(h.options.bind).not.toHaveBeenCalled();
			expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
		},
	);
	it.each(['rename', 'replace', 'edit'] as const)(
		'does not stamp or bind a note changed during readback: %s',
		async (change) => {
			const h = setup(),
				read = h.app.vault.read.bind(h.app.vault);
			let changed = false;
			vi.spyOn(h.app.vault, 'read').mockImplementation(async (file) => {
				if (!changed && file.path === 'Imported (BOARD-1).md') {
					changed = true;
					if (change === 'rename') await h.app.vault.rename(file, 'Renamed.md');
					if (change === 'replace') {
						await h.app.vault.delete(file);
						h.app.vault.seedFile('Imported (BOARD-1).md', 'Replacement user note', 999);
					}
					if (change === 'edit') await h.app.vault.process(file, (body) => body + '\nUser edit.\n');
				}
				return read(file);
			});
			expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('note-created-unbound');
			expect(h.plugin.setFilePathForIssueKey).not.toHaveBeenCalled();
			expect(h.options.bind).not.toHaveBeenCalled();
			if (change === 'edit')
				expect(await read(h.app.vault.getFileByPath('Imported (BOARD-1).md')!)).toContain('User edit.');
			if (change === 'replace')
				expect(await read(h.app.vault.getFileByPath('Imported (BOARD-1).md')!)).toBe('Replacement user note');
		},
	);
	it.each([true, false, 'error'] as const)(
		'reports confirmed binding independently of visibility %s after releasing the issue lease',
		async (visible) => {
			const h = setup();
			const result = await importBoardIssue(h.plugin, {
				...h.options,
				visible: async (file) => {
					// A second read-only import can enter now; visibility must not hold the issue gate.
					expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('existing');
					expect(file.path).toBe('Imported (BOARD-1).md');
					if (visible === 'error') throw new Error('view-disposed');
					return visible;
				},
			});
			expect(result).toMatchObject({ kind: 'confirmed', visible: visible === true });
			expect(h.options.bind).toHaveBeenCalledTimes(1);
			expect(h.ledger).toHaveLength(1);
			expect(h.app.workspace.openLinkText).not.toHaveBeenCalled();
		},
	);
	it('reports a created file as partial when receipt readback fails, then reuses it on retry', async () => {
		const h = setup();
		const read = h.app.vault.read.bind(h.app.vault);
		const failure = vi.spyOn(h.app.vault, 'read').mockImplementation(async (file) => {
			if (file.path === 'Imported (BOARD-1).md') throw new Error('fixture-readback-failed');
			return read(file);
		});
		const result = await importBoardIssue(h.plugin, h.options);
		expect(result).toMatchObject({ kind: 'note-created-unbound', reason: 'fixture-readback-failed' });
		expect(h.app.vault.getFileByPath('Imported (BOARD-1).md')).toBeTruthy();
		failure.mockRestore();
		expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('existing');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
		expect(h.options.bind).not.toHaveBeenCalled();
	});

	it.each(['close', 'origin', 'mapping', 'connection'] as const)(
		'rejects late GET after %s drift without creating a file',
		async (change) => {
			const h = setup();
			const original = h.http.getMockImplementation()!;
			let current = true;
			h.options.current = () => current;
			h.http.mockImplementation(async (request) => {
				const response = await original(request);
				if (change === 'close' || change === 'origin') current = false;
				if (change === 'mapping') h.settings.fetchIssue.filenameTemplate = '{key}';
				if (change === 'connection') h.settings.connections[0].apiToken = 'replaced-account';
				return response;
			});
			expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('blocked');
			expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
			expect(h.options.bind).not.toHaveBeenCalled();
		},
	);

	it.each(['stamp', 'binding'] as const)(
		'preserves complete created bytes after %s save failure without duplicate retry',
		async (phase) => {
			const h = setup();
			if (phase === 'stamp')
				vi.mocked(h.plugin.setFilePathForIssueKey).mockRejectedValueOnce(new Error('save-failed'));
			else h.options.bind.mockRejectedValueOnce(new Error('save-failed'));
			const result = await importBoardIssue(h.plugin, h.options);
			expect(result.kind).toBe('note-created-unbound');
			const file = h.app.vault.getMarkdownFiles()[0],
				before = await h.app.vault.read(file);
			expect(before).toContain('status: To Do');
			expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('existing');
			expect(await h.app.vault.read(file)).toBe(before);
			expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
		},
	);
	it('identifies a failing nullable custom mapping without creating a partial note', async () => {
		const h = setup();
		h.settings.fieldMapping.fieldMappings.assignee = {
			toJira: () => null,
			fromJira: (issue) => issue.fields.assignee.displayName,
		};
		h.remote.get('BOARD-1')!.assignee = null;
		expect(await importBoardIssue(h.plugin, h.options)).toEqual({
			kind: 'blocked',
			reason: 'mapping-failed',
			mappingField: 'assignee',
		});
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
		expect(h.options.bind).not.toHaveBeenCalled();
		h.settings.fieldMapping.fieldMappings.assignee.fromJira = (issue) => issue.fields.assignee?.displayName ?? '';
		expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('confirmed');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
	});
	it.each(['https://jira.invalid/a/rest/api/2/issue/12345', 'https://jira.invalid/a/rest/api/3/issue/BOARD-1'])(
		'accepts a canonical Jira issue self in the captured server context: %s',
		async (self) => {
			const h = setup();
			h.http.mockResolvedValue({
				status: 200,
				text: '',
				json: { key: 'BOARD-1', id: '12345', self, fields: h.remote.get('BOARD-1') },
			} as never);
			expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('confirmed');
		},
	);
	it.each([undefined, '999'])('rejects numeric self without a matching response ID: %s', async (id) => {
		const h = setup();
		h.http.mockResolvedValue({
			status: 200,
			text: '',
			json: {
				key: 'BOARD-1',
				id,
				self: 'https://jira.invalid/a/rest/api/2/issue/12345',
				fields: h.remote.get('BOARD-1'),
			},
		} as never);
		expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('blocked');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});
	it.each([
		'https://jira.invalid/b/rest/api/2/issue/BOARD-1',
		'https://jira.invalid/a/rest/api/2/issue/OTHER-1',
		'https://jira.invalid/a/rest/api/2/issue/BOARD-1/transitions',
		'https://jira.invalid/a/rest/api/2/issue/BOARD-1?expand=all',
		'https://user@jira.invalid/a/rest/api/2/issue/BOARD-1',
	])('rejects a response outside the exact canonical issue scope before writing: %s', async (self) => {
		const h = setup();
		h.http.mockResolvedValue({
			status: 200,
			text: '',
			json: { key: 'BOARD-1', self, fields: h.remote.get('BOARD-1') },
		} as never);
		expect(await importBoardIssue(h.plugin, h.options)).toMatchObject({ kind: 'blocked' });
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
		expect(h.options.bind).not.toHaveBeenCalled();
	});
	it('creates the mapped default-named note, stamps the captured account and confirms binding', async () => {
		const h = setup();
		const result = await importBoardIssue(h.plugin, h.options);
		expect(result.kind).toBe('confirmed');
		const file = h.app.vault.getFileByPath('Imported (BOARD-1).md')!;
		expect(await h.app.vault.read(file)).toContain('status: To Do');
		expect(h.options.bind).toHaveBeenCalledWith(file, 'BOARD-1', expect.objectContaining({ connectionId: 'a' }));
		expect(h.ledger).toHaveLength(1);
		expect(h.ledger[0].method).toBe('get');
		expect(h.app.workspace.openLinkText).not.toHaveBeenCalled();
	});
	it('returns existing without updating or duplicating a canonical note anywhere in the vault', async () => {
		const h = setup();
		const file = h.app.vault.seedFile(
			'Elsewhere.md',
			'---\nkey: BOARD-1\nself: https://jira.invalid/a/rest/api/2/issue/BOARD-1\n---\nKeep\n',
		);
		expect(await importBoardIssue(h.plugin, h.options)).toMatchObject({ kind: 'existing', file });
		expect(await h.app.vault.read(file)).toContain('Keep');
		expect(h.ledger).toHaveLength(0);
	});
	it('preserves the created file and reports partial binding failure without a retry duplicate', async () => {
		const h = setup();
		h.options.bind.mockResolvedValue(false);
		expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('note-created-unbound');
		expect((await importBoardIssue(h.plugin, h.options)).kind).toBe('existing');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
	});
});
