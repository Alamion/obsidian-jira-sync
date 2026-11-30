import { afterEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';
import { NoteActions, type NoteActionTarget } from '../../../src/kanban/noteActions';
import type { KanbanRuntime } from '../../../src/kanban/kanbanRuntime';
import { moveHarness } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));

const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((dispose) => dispose());
	vi.restoreAllMocks();
});
function setup() {
	const h = moveHarness();
	owned.push(h.dispose);
	const source = '---\nkey: A-1\nsummary: Original\n---\n\nBody\n';
	const file = h.app.vault.seedFile('Notes/Original.md', source, 100);
	const data = {
		filters: { and: ['file.inFolder("Notes")'] },
		views: [{ name: 'Actions', type: 'jira-kanban', jiraKanban: 'raw' }],
	};
	const base = h.app.vault.seedFile('Actions.base', stringify(data), 200);
	const origin = {
		basePath: base.path,
		baseCtime: 200,
		viewName: 'Actions',
		raw: 'raw',
		sourceRevision: JSON.stringify([{ filters: data.filters }, { name: 'Actions', type: 'jira-kanban' }]),
	};
	let target: NoteActionTarget | null = {
		file,
		path: file.path,
		ctime: 100,
		issueKey: 'A-1',
		origin,
		identityProperties: ['note.key', 'note.parent'],
	};
	const runtime = { plugin: h.plugin, assertNoteMutationSafe: vi.fn(), markNoteActionUncertain: vi.fn() };
	const controller = new NoteActions(h.app as never, runtime as unknown as KanbanRuntime, () => target, vi.fn());
	controller.load();
	owned.push(() => controller.unload());
	const create = vi.fn(async (path: string, text: string) => h.app.vault.seedFile(path, text, 300));
	const rename = vi.fn(async (_file: unknown, path: string) => {
		h.app.vault.rename(file, path);
	});
	const trash = vi.fn(async (): Promise<boolean | void> => {
		h.app.vault.delete(file);
	});
	Object.assign(h.app.vault, { create });
	Object.assign(h.app.fileManager, { renameFile: rename, trashFile: trash });
	return {
		...h,
		controller,
		target: target!,
		setTarget: (value: NoteActionTarget | null) => {
			target = value;
		},
		runtime,
		source,
		base,
		file,
		create,
		rename,
		trash,
	};
}
describe('exact-file note action commits', () => {
	it('does not commit a cancelled dialog or trust a stale key snapshot', async () => {
		const h = setup();
		await expect(h.controller.execute(h.target, h.source, 'trash', '', () => false)).rejects.toThrow(
			'note-action-stale',
		);
		const changed = h.source.replace('A-1', 'A-2');
		h.app.vault.contents.set(h.file, changed);
		await expect(h.controller.execute(h.target, changed, 'trash', '')).rejects.toThrow('note-action-stale');
		expect(h.trash).not.toHaveBeenCalled();
	});
	it('creates a sanitized local copy without changing the original or invoking Jira', async () => {
		const h = setup();
		await h.controller.execute(h.target, h.source, 'duplicate', 'Copy');
		expect(h.create).toHaveBeenCalledTimes(1);
		expect(await h.app.vault.read(h.app.vault.getAbstractFileByPath('Notes/Copy.md')!)).not.toContain('key:');
		expect(await h.app.vault.read(h.file)).toBe(h.source);
		expect(h.rename).not.toHaveBeenCalled();
		expect(h.trash).not.toHaveBeenCalled();
	});
	it.each(['rename', 'trash', 'duplicate'] as const)(
		'rejects changed text, identity, source and recovery before %s writes',
		async (action) => {
			const h = setup();
			h.app.vault.contents.set(h.file, h.source + 'Changed');
			await expect(h.controller.execute(h.target, h.source, action, 'Copy')).rejects.toThrow('note-action-stale');
			h.app.vault.contents.set(h.file, h.source);
			h.setTarget({ ...h.target, ctime: 101 });
			await expect(h.controller.execute(h.target, h.source, action, 'Copy')).rejects.toThrow('note-action-stale');
			h.setTarget(h.target);
			h.app.vault.contents.set(h.base, 'views: []');
			await expect(h.controller.execute(h.target, h.source, action, 'Copy')).rejects.toThrow('note-action-stale');
			h.app.vault.contents.set(
				h.base,
				stringify({
					filters: { and: ['file.inFolder("Notes")'] },
					views: [{ name: 'Actions', type: 'jira-kanban', jiraKanban: 'raw' }],
				}),
			);
			h.runtime.assertNoteMutationSafe.mockImplementation(() => {
				throw new Error('note-action-busy');
			});
			await expect(h.controller.execute(h.target, h.source, action, 'Copy')).rejects.toThrow('note-action-busy');
			expect(h.create).not.toHaveBeenCalled();
			expect(h.rename).not.toHaveBeenCalled();
			expect(h.trash).not.toHaveBeenCalled();
		},
	);
	it('rejects a different TFile at the same path and timestamp', async () => {
		const h = setup();
		h.app.vault.seedFile(h.file.path, h.source, 100);
		await expect(h.controller.execute(h.target, h.source, 'trash', '')).rejects.toThrow('note-action-stale');
		expect(h.trash).not.toHaveBeenCalled();
	});
	it('blocks changed source membership even when the cached origin has not caught up', async () => {
		const h = setup();
		h.app.vault.contents.set(
			h.base,
			stringify({
				filters: 'file.inFolder("Other")',
				views: [{ name: 'Actions', type: 'jira-kanban', jiraKanban: 'raw' }],
			}),
		);
		await expect(h.controller.execute(h.target, h.source, 'duplicate', 'Copy')).rejects.toThrow(
			'note-action-stale',
		);
		expect(h.create).not.toHaveBeenCalled();
	});
	it('reports uncertain outcomes without retries, deletion of copies or rollback', async () => {
		const h = setup();
		h.create.mockImplementation(async () => {
			throw new Error('IO failure');
		});
		await expect(h.controller.execute(h.target, h.source, 'duplicate', 'Copy')).rejects.toThrow(
			'note-action-uncertain',
		);
		expect(h.create).toHaveBeenCalledTimes(1);
		expect(h.runtime.markNoteActionUncertain).toHaveBeenCalledWith(h.target.path);
		expect(h.trash).not.toHaveBeenCalled();
	});
	it('reports explicit trash refusal without locking an unchanged note, then allows a deliberate retry', async () => {
		const h = setup();
		h.trash.mockResolvedValueOnce(false);
		await expect(h.controller.execute(h.target, h.source, 'trash', '')).rejects.toThrow('note-trash-refused');
		expect(h.trash).toHaveBeenCalledTimes(1);
		expect(h.runtime.markNoteActionUncertain).not.toHaveBeenCalled();
		expect(await h.app.vault.read(h.file)).toBe(h.source);
		await h.controller.execute(h.target, h.source, 'trash', '');
		expect(h.trash).toHaveBeenCalledTimes(2);
	});
	it('still guards ambiguous trash results', async () => {
		const h = setup();
		h.trash.mockResolvedValueOnce(undefined);
		await expect(h.controller.execute(h.target, h.source, 'trash', '')).rejects.toThrow('note-action-uncertain');
		expect(h.runtime.markNoteActionUncertain).toHaveBeenCalledWith(h.target.path);
		expect(h.trash).toHaveBeenCalledTimes(1);
	});
});
