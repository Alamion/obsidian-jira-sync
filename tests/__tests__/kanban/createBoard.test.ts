import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { TFile, TFolder } from 'obsidian';
import type { App } from 'obsidian';
import type JiraPlugin from '../../../src/main';
import { KanbanBoardCreator } from '../../../src/kanban/creation/createBoard';
import { registerCreateKanbanBoardCommand } from '../../../src/commands/createKanbanBoard';
import { decodeBoardConfig } from '../../../src/kanban/config/boardCodec';

function fixture(folderPath = '/') {
	const folder = Object.assign(new TFolder(), { path: folderPath });
	const files = new Map<string, TFile | TFolder>([[folder.path, folder]]);
	const openFile = vi.fn(async (_file: TFile) => {});
	const create = vi.fn(async (path: string, content: string) => {
		if (files.has(path)) throw new Error('exists');
		const file = Object.assign(new TFile(), { path, extension: 'base' });
		files.set(path, file);
		return file;
	});
	const app = {
		fileManager: { getNewFileParent: vi.fn(() => folder) },
		vault: {
			getFolderByPath: vi.fn((path: string) => files.get(path)),
			getAbstractFileByPath: vi.fn((path: string) => files.get(path)),
			create,
		},
		workspace: { getLeaf: vi.fn(() => ({ openFile })), getActiveFile: vi.fn(() => null) },
	} as unknown as App;
	const available = vi.fn(() => true);
	const creator = new KanbanBoardCreator(app, available);
	return { app, folder, files, create, openFile, available, creator };
}

describe('quick native Kanban creation', () => {
	it('creates a Markdown-only native view with no binding, workflow or settings write', async () => {
		const f = fixture();
		const file = await f.creator.create();
		expect(file.path).toBe('Jira Kanban.base');
		expect(f.app.fileManager.getNewFileParent).toHaveBeenCalledWith('');
		const content = parse(f.create.mock.calls[0][1]);
		expect(content.filters.and).toEqual(['file.ext == "md"']);
		expect(content.views).toEqual([
			{
				type: 'jira-kanban',
				name: 'Jira Kanban',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['file.name', 'status'],
				jiraKanban: expect.any(String),
			},
		]);
		expect(decodeBoardConfig(content.views[0].jiraKanban).config?.mode).toBe('unconfigured');
		expect(decodeBoardConfig(content.views[0].jiraKanban).config?.viewId).toBeTruthy();
		expect(decodeBoardConfig(content.views[0].jiraKanban).config?.jira.connectionBindings).toEqual([]);
		expect(f.app.workspace.getLeaf).toHaveBeenCalledWith('tab');
		expect(f.openFile).toHaveBeenCalledWith(file);
		expect(f.creator.takeSettingsRequest(Object.assign(new TFile(), { path: file.path }))).toBe(false);
		expect(f.creator.takeSettingsRequest(file)).toBe(true);
		expect(f.creator.takeSettingsRequest(file)).toBe(false);
	});

	it('scopes a folder menu source safely and never overwrites an existing name', async () => {
		const f = fixture('Boards/"quoted"');
		const existing = Object.assign(new TFile(), { path: 'Boards/"quoted"/Jira Kanban.base' });
		f.files.set(existing.path, existing);
		await f.creator.create(f.folder);
		expect(f.create.mock.calls[0][0]).toBe('Boards/"quoted"/Jira Kanban 1.base');
		expect(parse(f.create.mock.calls[0][1]).filters.and).toEqual([
			'file.ext == "md"',
			'file.inFolder("Boards/\\"quoted\\"")',
		]);
		expect(f.files.get(existing.path)).toBe(existing);
	});

	it('gives identically named views distinct persisted identities for fail-closed origin resolution', async () => {
		const f = fixture();
		await f.creator.create();
		await f.creator.create();
		const configs = f.create.mock.calls.map(([, content]) => JSON.parse(parse(content).views[0].jiraKanban));
		expect(configs[0].viewId).not.toBe(configs[1].viewId);
		expect(configs.map((config) => config.mode)).toEqual(['unconfigured', 'unconfigured']);
	});

	it('passes the active note path to the native folder resolver for current-folder preferences', async () => {
		const f = fixture('Current folder');
		vi.mocked(f.app.workspace.getActiveFile).mockReturnValue(
			Object.assign(new TFile(), { path: 'Current folder/Active.md' }),
		);
		await f.creator.create();
		expect(f.app.fileManager.getNewFileParent).toHaveBeenCalledWith('Current folder/Active.md');
		expect(f.create.mock.calls[0][0]).toBe('Current folder/Jira Kanban.base');
	});

	it('rejects an unavailable capability or a replaced folder before creating anything', async () => {
		const f = fixture('Cards');
		f.available.mockReturnValue(false);
		await expect(f.creator.create()).rejects.toThrow();
		f.available.mockReturnValue(true);
		f.files.set('Cards', Object.assign(new TFolder(), { path: 'Cards' }));
		await expect(f.creator.create(f.folder)).rejects.toThrow();
		expect(f.create).not.toHaveBeenCalled();
	});

	it('blocks overlapping gestures and does not retry a failed create or open', async () => {
		const f = fixture();
		let release!: () => void;
		f.openFile.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
		const first = f.creator.create();
		await vi.waitFor(() => expect(f.openFile).toHaveBeenCalledTimes(1));
		await expect(f.creator.create()).rejects.toThrow();
		release();
		await first;
		expect(f.create).toHaveBeenCalledTimes(1);
		f.create.mockRejectedValueOnce(new Error('uncertain disk acknowledgement'));
		await expect(f.creator.create()).rejects.toThrow('uncertain disk acknowledgement');
		expect(f.openFile).toHaveBeenCalledTimes(1);
		f.openFile.mockRejectedValueOnce(new Error('cannot open'));
		await expect(f.creator.create()).rejects.toThrow(/Jira Kanban 1.base/);
		expect(f.create).toHaveBeenCalledTimes(3);
		const file = f.files.get('Jira Kanban 1.base') as TFile;
		expect(f.creator.takeSettingsRequest(file)).toBe(false);
	});

	it('does not open or retain settings requests after unload during disk creation', async () => {
		const f = fixture();
		let release!: (file: TFile) => void;
		f.create.mockImplementationOnce(() => new Promise<TFile>((resolve) => (release = resolve)));
		const pending = f.creator.create();
		f.creator.dispose();
		const file = new TFile();
		release(file);
		expect(await pending).toBe(file);
		expect(f.openFile).not.toHaveBeenCalled();
		expect(f.creator.takeSettingsRequest(file)).toBe(false);
		await expect(f.creator.create()).rejects.toThrow();
	});
});

describe('quick creation entry points', () => {
	function registration(available = true) {
		const callbacks = new Map<string, (...args: any[]) => void>();
		const create = vi.fn(async () => new TFile());
		const plugin = {
			kanbanAvailability: { available },
			kanbanBoardCreator: { create },
			addCommand: vi.fn(),
			addRibbonIcon: vi.fn(),
			registerEvent: vi.fn(),
			app: {
				workspace: {
					on: vi.fn((name: string, callback: (...args: any[]) => void) => {
						callbacks.set(name, callback);
						return { name };
					}),
				},
			},
		};
		registerCreateKanbanBoardCommand(plugin as unknown as JiraPlugin);
		return { plugin, callbacks, create };
	}
	it('routes command, native ribbon and folder menu to the same creator', () => {
		const { plugin, callbacks, create } = registration();
		const command = plugin.addCommand.mock.calls[0][0];
		expect(command.id).toBe('create-jira-kanban');
		expect(command.checkCallback(true)).toBe(true);
		expect(create).not.toHaveBeenCalled();
		command.checkCallback(false);
		const [icon, label, action] = plugin.addRibbonIcon.mock.calls[0];
		expect([icon, label]).toEqual(['columns-3', 'Create Jira Kanban']);
		action();
		const folder = new TFolder();
		const item = { setTitle: vi.fn(), setIcon: vi.fn(), onClick: vi.fn() };
		for (const method of Object.values(item)) method.mockReturnValue(item);
		const menu = { addItem: vi.fn((callback) => callback(item)) };
		callbacks.get('file-menu')!(menu, new TFile());
		expect(menu.addItem).not.toHaveBeenCalled();
		callbacks.get('file-menu')!(menu, folder);
		expect(item.setIcon).toHaveBeenCalledWith('columns-3');
		item.onClick.mock.calls[0][0]();
		expect(create.mock.calls).toEqual([[undefined], [undefined], [folder]]);
		expect(plugin.registerEvent).toHaveBeenCalledWith({ name: 'file-menu' });
	});
	it('hides unavailable entry points, without requiring a Jira connection when available', () => {
		const { plugin, create } = registration(false);
		expect(plugin.addCommand.mock.calls[0][0].checkCallback(false)).toBe(false);
		expect(plugin.addRibbonIcon).not.toHaveBeenCalled();
		expect(plugin.registerEvent).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
	});
});
