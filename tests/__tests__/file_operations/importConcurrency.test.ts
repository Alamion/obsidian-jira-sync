import { beforeEach, describe, expect, it, vi } from 'vitest';
import { importHarness } from './importFixtures';
import { createOrUpdateIssueNote, materializeImportedIssue } from '../../../src/file_operations/getIssue';
import { withIssueImport } from '../../../src/file_operations/issueImportCoordinator';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { importBoardIssue } from '../../../src/kanban/creation/boardIssueImport';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
describe('shared board/ordinary/batch writer import reservation', () => {
	it('holds the real board lease through GET/materialization and rejects ordinary and repeated board work', async () => {
		const h = importHarness();
		h.settings.global.issuesFolder = 'Ordinary';
		const opts = {
			...h.options,
			folder: 'Board',
			connectionId: 'a',
			key: h.issue.key,
			current: () => true,
			bind: vi.fn(async () => true),
		};
		let entered!: () => void, release!: () => void;
		const ready = new Promise<void>((r) => (entered = r)),
			held = new Promise<void>((r) => (release = r));
		h.http.mockImplementation(async () => {
			entered();
			await held;
			return { status: 200, text: '', json: h.issue } as never;
		});
		const first = importBoardIssue(h.plugin, opts);
		await ready;
		try {
			await expect(createOrUpdateIssueNote(h.plugin, h.issue, undefined, undefined, h.context)).rejects.toThrow(
				'issue-busy',
			);
			expect(await importBoardIssue(h.plugin, opts)).toMatchObject({ kind: 'blocked', reason: 'issue-busy' });
			expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
		} finally {
			release();
		}
		expect((await first).kind).toBe('confirmed');
		expect(h.app.vault.getMarkdownFiles().map((f) => f.path)).toEqual(['Board/Import (IMP-1).md']);
		expect(opts.bind).toHaveBeenCalledTimes(1);
		expect(h.http).toHaveBeenCalledTimes(1);
	});

	it('holds the ordinary writer lease before persisted lookup and rejects a different-folder board import before GET', async () => {
		const h = importHarness();
		const anchor = h.app.vault.seedFile('Anchor.md', 'Local work');
		let entered!: () => void, release!: () => void;
		const ready = new Promise<void>((r) => (entered = r)),
			held = new Promise<void>((r) => (release = r));
		const read = h.app.vault.read.bind(h.app.vault);
		let blocked = false;
		vi.spyOn(h.app.vault, 'read').mockImplementation(async (file) => {
			if (file === anchor && !blocked) {
				blocked = true;
				entered();
				await held;
			}
			return read(file);
		});
		const first = createOrUpdateIssueNote(h.plugin, h.issue, undefined, undefined, h.context);
		await ready;
		try {
			expect(
				await importBoardIssue(h.plugin, {
					...h.options,
					folder: 'Board',
					connectionId: 'a',
					key: h.issue.key,
					current: () => true,
					bind: vi.fn(async () => true),
				}),
			).toMatchObject({ kind: 'blocked', reason: 'issue-busy' });
			expect(h.http).not.toHaveBeenCalled();
		} finally {
			release();
		}
		await first;
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(2);
		expect(h.app.vault.getFileByPath('Board/Import (IMP-1).md')).toBeNull();
	});
	it('does not let ordinary/batch writer pass a board reservation and reuses the lease without nesting', async () => {
		const h = importHarness();
		h.settings.global.issuesFolder = 'ordinary';
		h.options.folder = 'board';
		await h.app.vault.createFolder('board');
		await withIssueImport(h.plugin, h.context, h.issue.key, async (lease) => {
			await expect(createOrUpdateIssueNote(h.plugin, h.issue, undefined, undefined, h.context)).rejects.toThrow(
				'issue-busy',
			);
			await materializeImportedIssue(h.plugin, h.issue, h.context, lease, h.options);
		});
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
		expect(h.app.vault.getMarkdownFiles()[0].path).toBe('board/Import (IMP-1).md');
	});
	it('refuses board work while an ordinary import owns the same issue', async () => {
		const h = importHarness();
		const read = h.app.vault.getMarkdownFiles.bind(h.app.vault);
		let competing: Promise<unknown> | undefined;
		vi.spyOn(h.app.vault, 'getMarkdownFiles').mockImplementation(() => {
			competing ??= withIssueImport(h.plugin, h.context, h.issue.key, async () => 'duplicate').catch(
				(error) => error.message,
			);
			return read();
		});
		await createOrUpdateIssueNote(h.plugin, h.issue, undefined, undefined, h.context);
		expect(await competing).toBe('issue-busy');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
	});
	it('does not alias the same key on different captured accounts', async () => {
		const h = importHarness();
		const b = captureRequestContext(h.settings.connections, 'b');
		await withIssueImport(h.plugin, h.context, h.issue.key, async () => {
			expect(await withIssueImport(h.plugin, b, h.issue.key, async () => 'independent')).toBe('independent');
		});
	});
});
