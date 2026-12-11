import { afterEach, describe, expect, it, vi } from 'vitest';
import * as obsidian from '../../__mocks__/obsidian';
import type { BasesViewRegistration } from 'obsidian';
import { registerKanbanView } from '../../../src/kanban/registerKanbanView';
import { createJiraKanbanViewClass } from '../../../src/kanban/JiraKanbanView';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';

function host() {
	let ready = () => {};
	const dispose: (() => void)[] = [];
	const register = vi.fn((_type: string, _registration: BasesViewRegistration) => true);
	return {
		app: {
			workspace: {
				onLayoutReady: (cb: () => void) => {
					ready = cb;
				},
			},
		},
		registerBasesView: register,
		register: (cb: () => void) => dispose.push(cb),
		ready: () => ready(),
		unload: () => dispose.forEach((cb) => cb()),
	};
}
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});
describe('capability-first registration', () => {
	it('registers the factory before layout restoration and honors disabled Bases', () => {
		const plugin = host();
		const define = vi.fn(createJiraKanbanViewClass);
		const state = registerKanbanView(plugin, { BasesView: obsidian.BasesView, defineView: define });
		expect(define).toHaveBeenCalledOnce();
		expect(plugin.registerBasesView).toHaveBeenCalledOnce();
		expect(state).toMatchObject({ available: true, reason: null });
		const [type, registration] = plugin.registerBasesView.mock.calls[0];
		expect(type).toBe('jira-kanban');
		const view = registration.factory(new obsidian.QueryController(), document.createElement('div'));
		expect(view.type).toBe('jira-kanban');
		plugin.ready();
		expect(plugin.registerBasesView).toHaveBeenCalledOnce();
		plugin.unload();
		expect(state.available).toBe(false);
		const disabled = host();
		disabled.registerBasesView.mockReturnValue(false);
		expect(registerKanbanView(disabled, { BasesView: obsidian.BasesView })).toMatchObject({
			available: false,
			reason: 'disabled',
		});
	});
	it('does not define a subclass for absent constructor or registration method', () => {
		for (const constructor of [undefined, obsidian.BasesView]) {
			const plugin = host();
			const define = vi.fn(createJiraKanbanViewClass);
			const state = registerKanbanView(
				{ ...plugin, registerBasesView: undefined },
				{ BasesView: constructor, defineView: define },
			);
			plugin.ready();
			expect(define).not.toHaveBeenCalled();
			expect(state.reason).toBe('unsupported');
		}
		const plugin = host();
		const define = vi.fn(createJiraKanbanViewClass);
		registerKanbanView(plugin, { BasesView: undefined, defineView: define });
		expect(define).not.toHaveBeenCalled();
		expect(plugin.registerBasesView).not.toHaveBeenCalled();
	});
	it('reports a registration failure without retrying during layout restoration', () => {
		const plugin = host();
		plugin.registerBasesView.mockImplementation(() => {
			throw new Error('registration failed');
		});
		const state = registerKanbanView(plugin, { BasesView: obsidian.BasesView });
		expect(state).toMatchObject({ available: false, reason: 'failed' });
		plugin.ready();
		expect(plugin.registerBasesView).toHaveBeenCalledOnce();
	});
});
describe('query generations and owned rendering', () => {
	it('chooses the current document after popout adoption and cancels in that same window', async () => {
		vi.useFakeTimers();
		const controller = new obsidian.QueryController();
		controller.config.set('jiraKanban', JSON.stringify(defaultBoardConfig()));
		const root = document.createElement('div');
		const View = createJiraKanbanViewClass(obsidian.BasesView);
		const view = new View(controller, root);
		view.load();
		await vi.runAllTimersAsync();
		const iframe = document.createElement('iframe');
		document.body.append(iframe);
		const child = iframe.contentWindow!;
		const request = vi.fn(() => 731);
		const cancel = vi.fn();
		Object.defineProperty(child, 'requestAnimationFrame', { configurable: true, value: request });
		Object.defineProperty(child, 'cancelAnimationFrame', { configurable: true, value: cancel });
		try {
			child.document.body.append(root);
			(view as unknown as { scheduleRender(): void }).scheduleRender();
			expect(request).toHaveBeenCalledOnce();
			view.unload();
			expect(cancel).toHaveBeenCalledExactlyOnceWith(731);
		} finally { view.unload(); iframe.remove(); }
	});
	it('retires legacy card components when a raw edit switches to the opaque V2 surface', async () => {
		vi.useFakeTimers();
		const controller = new obsidian.QueryController();
		const legacy = JSON.stringify(defaultBoardConfig());
		controller.config.set('jiraKanban', legacy);
		const root = document.createElement('div');
		const View = createJiraKanbanViewClass(obsidian.BasesView);
		const view = new View(controller, root);
		view.load();
		const file = controller.app.vault.seedFile('note.md');
		controller.replaceResults(new obsidian.BasesQueryResult([new obsidian.BasesEntry(file)]));
		await vi.runAllTimersAsync();
		const old = root.querySelector('.jira-kanban-card');
		controller.config.set('jiraKanban', '{');
		view.onDataUpdated();
		expect(root.querySelectorAll('.jira-kanban-card')).toHaveLength(0);
		expect((view as any).v2.snapshot.cards.size).toBe(1);
		expect(root.contains(old)).toBe(false);
		expect(controller.config.get('jiraKanban')).toBe('{');
		controller.config.set('jiraKanban', legacy);
		view.onDataUpdated();
		await vi.runAllTimersAsync();
		expect(root.querySelectorAll('.jira-kanban-card')).toHaveLength(1);
		expect(root.querySelector('.jira-kanban-v2')).toBeNull();
		view.unload();
	});
	it('coalesces updates, handles file changes, opens the exact file and cleans all resources', async () => {
		vi.useFakeTimers();
		const controller = new obsidian.QueryController();
		controller.config.set('jiraKanban', JSON.stringify(defaultBoardConfig()));
		const root = document.createElement('div');
		document.body.append(root);
		const View = createJiraKanbanViewClass(obsidian.BasesView);
		const view = new View(controller, root);
		view.load();
		const file = controller.app.vault.seedFile('old.md');
		const entry = (summary: string) =>
			new obsidian.BasesEntry(file, {
				key: new obsidian.StringValue('A-1'),
				summary: new obsidian.StringValue(summary),
				status: new obsidian.StringValue('Done'),
			});
		controller.replaceResults(new obsidian.BasesQueryResult([entry('first')]));
		controller.replaceResults(new obsidian.BasesQueryResult([entry('latest')]));
		await vi.runAllTimersAsync();
		expect(root.querySelectorAll('.jira-kanban-card')).toHaveLength(1);
		expect(root.textContent).toContain('latest');
		expect(root.textContent).not.toContain('first');
		const original = root.querySelector('.jira-kanban-card');
		view.onDataUpdated();
		await vi.runAllTimersAsync();
		expect(root.querySelector('.jira-kanban-card')).toBe(original);
		const open = vi.spyOn(controller.app.workspace, 'openLinkText');
		await controller.app.vault.rename(file, 'renamed.md');
		controller.replaceResults(new obsidian.BasesQueryResult([entry('renamed')]));
		await vi.runAllTimersAsync();
		(root.querySelector('.jira-kanban-card') as HTMLElement).click();
		expect(open).toHaveBeenCalledWith('renamed.md', '', false);
		const added = controller.app.vault.seedFile('added.md');
		controller.replaceResults(new obsidian.BasesQueryResult([entry('edited'), new obsidian.BasesEntry(added)]));
		await vi.runAllTimersAsync();
		expect(root.querySelectorAll('.jira-kanban-card')).toHaveLength(2);
		await controller.app.vault.delete(file);
		controller.replaceResults(new obsidian.BasesQueryResult([new obsidian.BasesEntry(added)]));
		await vi.runAllTimersAsync();
		expect(root.querySelectorAll('.jira-kanban-card')).toHaveLength(1);
		await controller.app.vault.delete(added);
		const replacement = controller.app.vault.seedFile('added.md');
		controller.replaceResults(new obsidian.BasesQueryResult([new obsidian.BasesEntry(replacement)]));
		await vi.runAllTimersAsync();
		(root.querySelector('.jira-kanban-card') as HTMLElement).click();
		expect(open).toHaveBeenLastCalledWith('added.md', '', false);
		view.onDataUpdated();
		view.unload();
		await vi.runAllTimersAsync();
		expect(root.children).toHaveLength(0);
		expect(controller.views.size).toBe(0);
		expect(view.children.size).toBe(0);
		root.remove();
	});
	it('resets legacy groupOrder and waits for a new complete generation', async () => {
		vi.useFakeTimers();
		const controller = new obsidian.QueryController();
		controller.config.set('jiraKanban', JSON.stringify(defaultBoardConfig()));
		controller.config.set('groupOrder', ['Done']);
		const root = document.createElement('div');
		const View = createJiraKanbanViewClass(obsidian.BasesView);
		const view = new View(controller, root);
		view.load();
		view.onDataUpdated();
		await vi.runAllTimersAsync();
		expect(controller.config.get('groupOrder')).toBeUndefined();
		expect(root.querySelectorAll('.jira-kanban-column')).toHaveLength(0);
		controller.replaceResults(new obsidian.BasesQueryResult());
		await vi.runAllTimersAsync();
		expect(root.querySelectorAll('.jira-kanban-column')).toHaveLength(2);
		view.unload();
	});
	it('opens a new native V2 note board without saving defaults or resetting host group order', async () => {
		const controller = new obsidian.QueryController();
		controller.config.set('groupOrder', ['Done']);
		const save = vi.spyOn(controller.config, 'set'),
			root = document.createElement('div');
		const View = createJiraKanbanViewClass(obsidian.BasesView),
			view = new View(controller, root);
		view.load();
		view.onDataUpdated();
		expect(root.querySelector('.jira-kanban-v2')).not.toBeNull();
		expect(controller.config.get('jiraKanban')).toBeUndefined();
		expect(controller.config.get('groupOrder')).toEqual(['Done']);
		expect(save).not.toHaveBeenCalled();
		view.unload();
	});
	it('keeps property-specific collapse handlers and binding events scoped to the live view', async () => {
		vi.useFakeTimers();
		const controller = new obsidian.QueryController();
		const file = controller.app.vault.seedFile('bound.md');
		const config = defaultBoardConfig();
		config.connectionBindings = [{ path: file.path, issueKey: 'A-1', connectionId: 'a' }];
		for (const property of ['note.status', 'note.assignee'])
			config.columnsByProperty[property] = [
				{ id: 'same-id', value: 'Done', label: property, collapsed: false, wipLimit: null },
			];
		controller.config.set('jiraKanban', JSON.stringify(config));
		const root = document.createElement('div');
		const View = createJiraKanbanViewClass(obsidian.BasesView);
		const view = new View(controller, root);
		view.load();
		controller.replaceResults(
			new obsidian.BasesQueryResult([
				new obsidian.BasesEntry(file, {
					key: new obsidian.StringValue('A-1'),
					status: new obsidian.StringValue('Done'),
					assignee: new obsidian.StringValue('Done'),
				}),
			]),
		);
		await vi.runAllTimersAsync();
		controller.config.setGroupBy({ property: 'assignee', direction: 'ASC' });
		view.onDataUpdated();
		await vi.runAllTimersAsync();
		(root.querySelector('[data-column-id="same-id"] button') as HTMLButtonElement).click();
		const saved = JSON.parse(String(controller.config.get('jiraKanban')));
		expect(saved.columnsByProperty['note.assignee'][0].collapsed).toBe(true);
		expect(saved.columnsByProperty['note.status'][0].collapsed).toBe(false);
		await controller.app.vault.rename(file, 'new.md');
		expect(JSON.parse(String(controller.config.get('jiraKanban'))).connectionBindings[0].path).toBe('new.md');
		await controller.app.vault.delete(file);
		expect(JSON.parse(String(controller.config.get('jiraKanban'))).connectionBindings).toEqual([]);
		view.unload();
		const before = controller.config.get('jiraKanban');
		controller.app.vault.trigger('rename', file, 'new.md');
		expect(controller.config.get('jiraKanban')).toBe(before);
		await vi.runAllTimersAsync();
	});
});
