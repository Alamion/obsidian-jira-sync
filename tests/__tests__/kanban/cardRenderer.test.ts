import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	BasesEntry,
	BasesQueryResult,
	BasesView,
	QueryController,
	ListValue,
	NullValue,
	StringValue,
	DateValue,
} from '../../__mocks__/obsidian';
import { KanbanCard } from '../../../src/kanban/cardRenderer';
import { fixture } from './cardFixtures';
import { createJiraKanbanViewClass } from '../../../src/kanban/JiraKanbanView';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('rich cards', () => {
	it('makes the V2 body draggable without a grip; only the title opens its note', () => {
		const { card, context } = fixture(),
			open = vi.fn();
		const rendered = new KanbanCard(card, open, { ...context, noteFirst: true, openNoteMenu: vi.fn() });
		rendered.load();
		rendered.setLocalDrag(true);
		expect(rendered.el.dataset.canDrag).toBe('true');
		expect(rendered.el.querySelector('.jira-kanban-drag-handle')).toBeNull();
		rendered.el.click();
		expect(open).not.toHaveBeenCalled();
		const title = rendered.el.querySelector<HTMLAnchorElement>('a.jira-kanban-summary')!;
		const slot = rendered.el.querySelector<HTMLElement>('.jira-kanban-card-title-slot')!;
		expect(title.parentElement).toBe(slot);
		slot.click();
		expect(open).not.toHaveBeenCalled();
		expect(title.dataset.href).toBe(card.filePath);
		expect(title.draggable).toBe(false);
		title.click();
		expect(open).toHaveBeenCalledExactlyOnceWith(card.filePath);
		open.mockClear();
		title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		expect(open).toHaveBeenCalledExactlyOnceWith(card.filePath);
		rendered.setLocalDrag(false);
		expect(rendered.el.dataset.canDrag).toBe('false');
		rendered.unload();
	});
	it('renders local uncertainty separately from Jira diagnostics and owns read-only Refresh without opening the note', () => {
		const { card, context } = fixture(),
			open = vi.fn(),
			refresh = vi.fn();
		const rendered = new KanbanCard(card, open, { ...context, noteFirst: true, inspectDiagnostics: vi.fn() });
		rendered.load();
		rendered.setLocalMoveState(
			[
				{
					file: card.file,
					path: card.filePath,
					ctime: card.fileCtime,
					property: 'note.stage',
					kind: 'local-unconfirmed',
					reason: 'local-operation-failed',
				},
			],
			refresh,
		);
		expect(rendered.el.querySelector('[data-local-move-state="unconfirmed"]')).not.toBeNull();
		expect(rendered.el.querySelector('.jira-kanban-local-warning-meta')?.textContent).toBe('note.stage');
		expect(rendered.el.querySelector('.jira-kanban-local-warning-heading')?.textContent).not.toContain(
			'note.stage',
		);
		expect(
			rendered.el.querySelector('[data-action="refresh-local-move"]')?.getAttribute('aria-label'),
		).toBeTruthy();
		expect(rendered.el.querySelector('[data-action="card-diagnostics"]')).toBeNull();
		expect(card.pending).toBeNull();
		rendered.el.querySelector<HTMLButtonElement>('[data-action="refresh-local-move"]')!.click();
		expect(refresh).toHaveBeenCalledOnce();
		expect(open).not.toHaveBeenCalled();
		rendered.setLocalMoveState([], refresh);
		expect(rendered.el.querySelector('[data-local-move-state]')).toBeNull();
		expect(rendered.el.classList.contains('is-local-unconfirmed')).toBe(false);
		rendered.unload();
	});
	it('uses one compact diagnostic button without duplicating a V2 warning or opening a parent note', () => {
		const { card, context } = fixture(),
			open = vi.fn(),
			inspect = vi.fn();
		card.readOnlyReason = 'duplicate-scoped-issue';
		const parent = new KanbanCard(card, open, { ...context, noteFirst: true, inspectDiagnostics: inspect });
		parent.load();
		const child = new KanbanCard({ ...card, filePath: 'child.md', fileCtime: 22 }, open, {
			...context,
			noteFirst: true,
			inspectDiagnostics: inspect,
		});
		child.load();
		parent.childrenEl.append(child.el);
		const button = child.el.querySelector<HTMLButtonElement>('[data-action="card-diagnostics"]')!;
		expect(button.getAttribute('aria-label')).toContain('diagnostic');
		expect(child.el.querySelector('.jira-kanban-readonly')).toBeNull();
		button.click();
		expect(inspect).toHaveBeenCalledExactlyOnceWith('child.md', 22);
		expect(open).not.toHaveBeenCalled();
		child.el.querySelector<HTMLAnchorElement>('a.jira-kanban-summary')!.click();
		expect(open).toHaveBeenCalledExactlyOnceWith('child.md');
		child.setMoveState({ ...card, filePath: 'child.md', readOnlyReason: undefined });
		expect(child.el.querySelector('[data-action="card-diagnostics"]')).toBeNull();
		child.unload();
		parent.unload();
	});
	it('owns a visible note menu and keyboard/context activation without opening the card or its parent', () => {
		const { card, context } = fixture(),
			open = vi.fn(),
			menu = vi.fn();
		const parent = new KanbanCard(card, open, { ...context, noteFirst: true, openNoteMenu: menu });
		parent.load();
		const child = new KanbanCard({ ...card, filePath: 'child.md', fileCtime: 22 }, open, {
			...context,
			noteFirst: true,
			openNoteMenu: menu,
		});
		child.load();
		parent.childrenEl.append(child.el);
		child.el.querySelector<HTMLButtonElement>('[data-action="note-menu"]')!.click();
		expect(menu).toHaveBeenCalledExactlyOnceWith('child.md', 22, expect.any(HTMLElement));
		expect(open).not.toHaveBeenCalled();
		menu.mockClear();
		child.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }));
		expect(menu).toHaveBeenCalledTimes(1);
		expect(open).not.toHaveBeenCalled();
		menu.mockClear();
		child.el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(menu).toHaveBeenCalledTimes(1);
		expect(open).not.toHaveBeenCalled();
		child.unload();
		parent.unload();
	});
	it('renders an ordinary V2 note without required Jira identity, status badge or disabled move controls', () => {
		const { card, context } = fixture({ summary: new StringValue('A note') });
		card.issueKey = '';
		card.issueRef = null;
		const renderer = new KanbanCard(card, vi.fn(), { ...context, noteFirst: true, canMove: false });
		expect(renderer.el.querySelector('.jira-kanban-summary')?.textContent).toBe('A note');
		expect(renderer.el.querySelector('.jira-kanban-key')).toBeNull();
		expect(renderer.el.querySelector('.jira-kanban-value')).toBeNull();
		expect(renderer.el.querySelector('[data-action="move-to"]')).toBeNull();
		expect(renderer.el.querySelector('.jira-kanban-readonly')).toBeNull();
		renderer.unload();
	});
	it('keeps the pressed handle in layout while preflight disables new moves', () => {
		const { card, context } = fixture();
		const moveTo = vi.fn();
		const renderer = new KanbanCard(card, vi.fn(), { ...context, canMove: true, moveTo });
		renderer.load();
		const handle = renderer.el.querySelector<HTMLElement>('.jira-kanban-drag-handle')!;
		const move = renderer.el.querySelector<HTMLButtonElement>('[data-action="move-to"]')!;
		renderer.setMoveState(card, undefined, true);
		expect(handle.hidden).toBe(false);
		expect(handle.getAttribute('aria-disabled')).toBe('true');
		expect(handle.tabIndex).toBe(-1);
		move.click();
		expect(moveTo).not.toHaveBeenCalled();
		renderer.setMoveState(card);
		expect(handle.getAttribute('aria-disabled')).toBe('false');
		expect(handle.tabIndex).toBe(0);
		move.click();
		expect(moveTo).toHaveBeenCalledExactlyOnceWith(card.filePath);
		renderer.unload();
	});
	it('uses native order, deduplicates roles and snapshots primitives without retaining Values', () => {
		const value = new StringValue('High');
		const { card, context } = fixture(
			{ summary: new StringValue('Summary'), priority: value, issuetype: new StringValue('Task') },
			['issuetype', 'key', 'priority', 'summary', 'issuetype'],
		);
		const renderer = new KanbanCard(card, vi.fn(), context);
		expect(
			Array.from(renderer.el.querySelectorAll('[data-property]'), (el) => el.getAttribute('data-property')),
		).toEqual(['note.issuetype', 'note.priority']);
		expect(card.properties.map((p) => p.value)).toEqual(['Task', 'High']);
		value.value = 'Changed';
		expect(card.properties[1].value).toBe('High');
		expect(renderer.el.querySelectorAll('.jira-kanban-summary')).toHaveLength(1);
		renderer.unload();
	});
	it('omits typed null/empty values, renders lists and native dates, and falls back to basename', () => {
		const date = DateValue.parseFromString('2026-11-10')!;
		const render = vi.spyOn(date, 'renderTo');
		const { card, context } = fixture({
			empty: new NullValue(),
			blank: new StringValue(''),
			labels: new ListValue([new StringValue('one'), new NullValue(), new StringValue('two')]),
			due: date,
			literal: new StringValue('null'),
		});
		const renderer = new KanbanCard(card, vi.fn(), context);
		expect(renderer.el.querySelector('[data-property="note.empty"]')).toBeNull();
		expect(renderer.el.querySelector('[data-property="note.blank"]')).toBeNull();
		expect(renderer.el.querySelectorAll('li')).toHaveLength(2);
		expect(render).toHaveBeenCalledOnce();
		expect(render.mock.calls[0][1]).toBe(context.app.renderContext);
		expect(renderer.el.querySelector('.jira-kanban-summary')?.textContent).toBe('card');
		expect(renderer.el.querySelector('[data-property="note.literal"]')?.textContent).toContain('null');
		renderer.unload();
	});
	it('parses safe URLs and markdown before native rendering, including list elements', () => {
		const url = new StringValue('https://example.com/path');
		const native = vi.spyOn(url, 'renderTo');
		const { card, context } = fixture({
			links: new ListValue([
				url,
				new StringValue('[Docs](http://example.com/docs)'),
				new StringValue('[[Sibling|Related]]'),
			]),
		});
		const renderer = new KanbanCard(card, vi.fn(), context);
		expect(native).not.toHaveBeenCalled();
		expect(Array.from(renderer.el.querySelectorAll('a.external-link'), (a) => a.getAttribute('href'))).toEqual([
			'https://jira.example/context/browse/A-1',
			'https://example.com/path',
			'http://example.com/docs',
		]);
		expect(renderer.el.querySelector('a.internal-link')?.textContent).toBe('Related');
		expect(renderer.el.querySelector('a.external-link')?.getAttribute('rel')).toContain('noopener');
		renderer.unload();
	});
	it.each([
		'javascript:alert(1)',
		'data:text/html,evil',
		'file:///tmp/a',
		'[Bad](javascript:alert(1))',
		'<img src=x onerror=alert(1)>',
	])('keeps unsafe values as text: %s', (raw) => {
		const value = new StringValue(raw);
		const native = vi.spyOn(value, 'renderTo');
		const { card, context } = fixture({ unsafe: value });
		const renderer = new KanbanCard(card, vi.fn(), context);
		const field = renderer.el.querySelector('[data-property]')!;
		expect(field.textContent).toContain(raw);
		expect(field.querySelector('a,img,script')).toBeNull();
		expect(native).not.toHaveBeenCalled();
		renderer.unload();
	});
	it('refreshes fields even when the key and summary have not changed; never links an unsafe Jira base', () => {
		const first = fixture({ priority: new StringValue('High') });
		const renderer = new KanbanCard(first.card, vi.fn(), first.context);
		const next = fixture({ priority: new StringValue('Low') });
		renderer.update(next.card, { ...next.context, jiraBaseUrl: 'javascript:evil' });
		expect(renderer.el.textContent).toContain('Low');
		expect(renderer.el.querySelector('.jira-kanban-key')?.tagName).toBe('SPAN');
		expect(renderer.el.querySelector('.jira-kanban-summary')?.getAttribute('title')).toBe('card');
		renderer.unload();
	});
	it('shows a localized missing-key warning and never adds a Jira link for an absent key', () => {
		const { card, context } = fixture({ key: new NullValue() });
		const renderer = new KanbanCard(card, vi.fn(), context);
		expect(renderer.el.querySelector('.jira-kanban-key')?.textContent).toBe('Missing issue key — read-only');
		expect(renderer.el.querySelector('.jira-kanban-key')?.tagName).toBe('SPAN');
		renderer.unload();
	});
	it('consumes Values in the current update before the coalesced frame and replaces them with the next generation', async () => {
		vi.useFakeTimers();
		const controller = new QueryController();
		controller.config.set('order', ['key', 'summary', 'priority']);
		const config = emptyBoardConfigV2();
		config.viewId = 'values-generation';
		config.fallbackCollapsed = { unlisted: false, noValue: false };
		controller.config.set('jiraKanban', JSON.stringify(config));
		const file = controller.app.vault.seedFile('generation.md');
		const root = document.createElement('div');
		const View = createJiraKanbanViewClass(BasesView);
		const view = new View(controller, root);
		view.load();
		const first = new StringValue('High');
		const render = vi.spyOn(first, 'renderTo');
		document.body.append(root);
		controller.replaceResults(new BasesQueryResult([new BasesEntry(file, { priority: first })]));
		expect(render).toHaveBeenCalledOnce();
		root.querySelector<HTMLElement>('.jira-kanban-summary')!.focus();
		render.mockImplementation(() => {
			throw new Error('Old generation cannot render');
		});
		controller.replaceResults(new BasesQueryResult([new BasesEntry(file, { priority: new StringValue('Low') })]));
		await vi.runAllTimersAsync();
		expect(root.querySelector('[data-property="note.priority"] dd')?.textContent).toBe('Low');
		expect(render).toHaveBeenCalledOnce();
		expect(document.activeElement).toBe(root.querySelector('.jira-kanban-summary'));
		view.unload();
		root.remove();
	});
	it('does not render deferred Values and obtains their replacements from the current query when a batch is revealed', () => {
		const controller = new QueryController(),
			config = emptyBoardConfigV2();
		config.viewId = 'lazy-values';
		config.fallbackCollapsed = { unlisted: false, noValue: false };
		config.presentation.cardLayout = {
			titleProperty: null,
			blocks: [{ id: 'priority', kind: 'text', property: 'note.priority', showLabel: true, empty: 'omit' }],
		};
		controller.config.set('jiraKanban', JSON.stringify(config));
		const files = Array.from({ length: 65 }, (_, i) => controller.app.vault.seedFile(`${i}.md`));
		const old = new StringValue('Old deferred value'),
			renderOld = vi.spyOn(old, 'renderTo');
		const root = document.createElement('div'),
			View = createJiraKanbanViewClass(BasesView),
			view = new View(controller, root);
		view.load();
		controller.replaceResults(new BasesQueryResult(files.map((file) => new BasesEntry(file, { priority: old }))));
		expect(renderOld).toHaveBeenCalledTimes(40);
		renderOld.mockImplementation(() => {
			throw new Error('Obsolete Value must never render');
		});
		const fresh = new StringValue('Fresh deferred value'),
			renderFresh = vi.spyOn(fresh, 'renderTo');
		controller.replaceResults(new BasesQueryResult(files.map((file) => new BasesEntry(file, { priority: fresh }))));
		expect(renderFresh).toHaveBeenCalledTimes(40);
		root.querySelector<HTMLButtonElement>('[data-action="load-more-cards"]')!.click();
		expect(renderOld).toHaveBeenCalledTimes(40);
		expect(renderFresh).toHaveBeenCalledTimes(65);
		expect(root.querySelectorAll('.jira-kanban-card')).toHaveLength(65);
		view.unload();
	});
	it('skips unchanged query processing but still uses the new native generation for deferred cards', () => {
		const controller = new QueryController(),
			config = emptyBoardConfigV2();
		config.viewId = 'identical-generations';
		config.fallbackCollapsed = { unlisted: false, noValue: false };
		config.presentation.cardLayout = {
			titleProperty: null,
			blocks: [{ id: 'p', kind: 'text', property: 'note.priority', showLabel: false, empty: 'omit' }],
		};
		controller.config.set('jiraKanban', JSON.stringify(config));
		const files = Array.from({ length: 65 }, (_, i) => controller.app.vault.seedFile(`same-${i}.md`));
		const root = document.createElement('div'),
			View = createJiraKanbanViewClass(BasesView),
			view = new View(controller, root);
		view.load();
		controller.replaceResults(
			new BasesQueryResult(files.map((file) => new BasesEntry(file, { priority: new StringValue('Same') }))),
		);
		const surface = (view as any).v2,
			snapshot = surface.snapshot,
			materialize = vi.spyOn(surface, 'materializeCard');
		const current = new StringValue('Same'),
			render = vi.spyOn(current, 'renderTo');
		controller.replaceResults(
			new BasesQueryResult(files.map((file) => new BasesEntry(file, { priority: current }))),
		);
		expect(surface.snapshot).toBe(snapshot);
		expect(materialize).not.toHaveBeenCalled();
		expect(render).not.toHaveBeenCalled();
		root.querySelector<HTMLButtonElement>('[data-action="load-more-cards"]')!.click();
		expect(render).toHaveBeenCalledTimes(25);
		view.unload();
	});
});
it.each(['ctrlKey', 'metaKey'] as const)(
	'opens modified card-title clicks and keyboard activation in a native tab: %s',
	(modifier) => {
		const { card, context } = fixture();
		const open = vi.fn(),
			tab = vi.spyOn(context.app.workspace, 'openLinkText');
		const rendered = new KanbanCard(card, open, { ...context, noteFirst: true });
		document.body.append(rendered.el);
		const title = rendered.el.querySelector<HTMLAnchorElement>('a.jira-kanban-summary')!;
		title.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [modifier]: true }));
		expect(tab).toHaveBeenLastCalledWith(card.filePath, '', 'tab');
		expect(open).not.toHaveBeenCalled();
		title.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, [modifier]: true }),
		);
		expect(tab).toHaveBeenCalledTimes(2);
		rendered.unload();
	},
);
