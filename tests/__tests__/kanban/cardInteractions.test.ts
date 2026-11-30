import { afterEach, describe, expect, it, vi } from 'vitest';
import { BooleanValue, StringValue, Value } from '../../__mocks__/obsidian';
import { KanbanCard } from '../../../src/kanban/cardRenderer';
import { fixture } from './cardFixtures';

afterEach(() => vi.restoreAllMocks());

describe('card interaction ownership', () => {
	it('renders an explicit false rather than borrowing a host BooleanValue checkbox action', () => {
		const value = new BooleanValue(false);
		vi.spyOn(value, 'renderTo').mockImplementation((el) => {
			el.append(document.createElement('input'));
		});
		const h = fixture({ flag: value });
		const card = new KanbanCard(h.card, vi.fn(), {
			...h.context,
			noteFirst: true,
			layout: {
				titleProperty: null,
				blocks: [{ id: 'flag', kind: 'text', property: 'note.flag', showLabel: false, empty: 'omit' }],
			},
		});
		expect(card.el.querySelector('[data-block-id="flag"] dd')?.textContent).toBe('false');
		expect(card.el.querySelector('input')).toBeNull();
		card.unload();
	});
	it('renders V2 independent row cells and safe links without letting hidden fields or anchors open the note', () => {
		const h = fixture({
			status: new StringValue('Review'),
			assignee: new StringValue('Alice'),
			web: new StringValue('[Docs](https://example.com/docs)'),
			related: new StringValue('[[Sibling]]'),
		});
		const open = vi.fn(),
			context = {
				...h.context,
				noteFirst: true,
				layout: {
					titleProperty: null,
					blocks: [
						{
							id: 'status',
							kind: 'text' as const,
							property: 'note.status',
							showLabel: false,
							empty: 'omit' as const,
						},
						{
							id: 'assignee',
							kind: 'text' as const,
							property: 'note.assignee',
							showLabel: true,
							visible: false,
							empty: 'omit' as const,
						},
						{
							id: 'web',
							kind: 'link' as const,
							property: 'note.web',
							showLabel: false,
							empty: 'omit' as const,
						},
						{
							id: 'related',
							kind: 'link' as const,
							property: 'note.related',
							showLabel: false,
							empty: 'omit' as const,
						},
					],
					rows: [
						{ id: 'meta', blockIds: ['assignee', 'status', 'web'] },
						{ id: 'related', blockIds: ['related'] },
					],
				},
			};
		const card = new KanbanCard(h.card, open, context);
		card.load();
		expect(card.el.querySelectorAll('[data-layout-row="meta"] [data-block-id]')).toHaveLength(2);
		expect(card.el.querySelector('[data-block-id="assignee"]')).toBeNull();
		expect(card.el.querySelector('[data-block-id="status"] dt')).toBeNull();
		expect(card.el.querySelector<HTMLAnchorElement>('[data-block-id="web"] a')!.href).toBe(
			'https://example.com/docs',
		);
		const note = vi.spyOn(h.app.workspace, 'openLinkText');
		card.el.querySelector<HTMLAnchorElement>('[data-block-id="related"] a')!.click();
		expect(note).toHaveBeenCalledExactlyOnceWith('Sibling', h.card.filePath, false);
		expect(open).not.toHaveBeenCalled();
		card.unload();
	});
	it('keeps child body/link/keyboard/pointer actions on the nearest card and preserves children during parent updates', () => {
		const parent = fixture({ related: new StringValue('[[ParentTarget]]') });
		const child = fixture({ related: new StringValue('[[ChildTarget]]'), status: new StringValue('Done') });
		child.card.filePath = 'issues/child.md';
		child.card.parentKey = 'A-1';
		child.card.displayedParentPath = parent.card.filePath;
		parent.card.displayedChildren = [child.card.filePath];
		const openParent = vi.fn();
		const openChild = vi.fn();
		const moveChild = vi.fn();
		const parentRenderer = new KanbanCard(parent.card, openParent, { ...parent.context, canMove: true });
		const childContext = { ...child.context, canMove: true, moveTo: moveChild };
		const childRenderer = new KanbanCard(child.card, openChild, childContext);
		parentRenderer.load();
		childRenderer.load();
		parentRenderer.childrenEl.append(childRenderer.el);
		const parentNote = vi.spyOn(parent.app.workspace, 'openLinkText');
		const childNote = vi.spyOn(child.app.workspace, 'openLinkText');
		(childRenderer.el.querySelector('.jira-kanban-summary') as HTMLElement).click();
		expect(openChild).toHaveBeenCalledExactlyOnceWith(child.card.filePath);
		openChild.mockClear();
		(childRenderer.el.querySelector('a.internal-link') as HTMLElement).click();
		expect(childNote).toHaveBeenCalledExactlyOnceWith('ChildTarget', child.card.filePath, false);
		expect(parentNote).not.toHaveBeenCalled();
		childRenderer.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(openChild).toHaveBeenCalledExactlyOnceWith(child.card.filePath);
		(childRenderer.el.querySelector('button') as HTMLElement).click();
		expect(moveChild).toHaveBeenCalledExactlyOnceWith(child.card.filePath);
		const ancestorPointer = vi.fn();
		parentRenderer.el.addEventListener('pointerdown', ancestorPointer);
		childRenderer.el
			.querySelector('.jira-kanban-summary')!
			.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(ancestorPointer).not.toHaveBeenCalled();
		expect(openParent).not.toHaveBeenCalled();
		expect(childRenderer.el.querySelector('.jira-kanban-value')!.textContent).toBe('Done');
		expect(childRenderer.el.querySelector('.jira-kanban-status')!.textContent).toContain('Done');
		const container = parentRenderer.childrenEl;
		parentRenderer.update(parent.card, parent.context);
		expect(parentRenderer.childrenEl).toBe(container);
		expect(container.firstElementChild).toBe(childRenderer.el);
		// Parent capability updates must never find/disable a descendant's controls.
		parentRenderer.setMoveState(parent.card, undefined, true);
		expect(childRenderer.el.querySelector('button')!.disabled).toBe(false);
		childRenderer.unload();
		parentRenderer.unload();
	});
	it('shows parent diagnostics in flat/orphan mode independently of pending status', () => {
		const { card, context } = fixture();
		card.parentKey = 'MISSING-1';
		card.parentWarning = 'missing-parent';
		const renderer = new KanbanCard(card, vi.fn(), context);
		renderer.load();
		expect(renderer.el.querySelector('.jira-kanban-parent')!.getAttribute('data-reason')).toBe('missing-parent');
		expect(renderer.el.querySelector('.jira-kanban-parent')!.textContent).toContain('MISSING-1');
		expect(renderer.childrenEl.hidden).toBe(true);
		expect(renderer.el.querySelector('.jira-kanban-status')).toBeNull();
		renderer.unload();
	});
	it('opens body/Enter once and resolves a wikilink relative to its source without opening the card', () => {
		const { card, context, app } = fixture({ related: new StringValue('[[Sibling|Related]]') });
		const open = vi.fn();
		const renderer = new KanbanCard(card, open, context);
		renderer.load();
		const note = vi.spyOn(app.workspace, 'openLinkText');
		(renderer.el.querySelector('a.internal-link') as HTMLElement).click();
		expect(note).toHaveBeenCalledExactlyOnceWith('Sibling', card.filePath, false);
		expect(open).not.toHaveBeenCalled();
		(renderer.el.querySelector('.jira-kanban-summary') as HTMLElement).click();
		expect(open).toHaveBeenCalledExactlyOnceWith(card.filePath);
		open.mockClear();
		renderer.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(open).toHaveBeenCalledExactlyOnceWith(card.filePath);
		renderer.unload();
	});
	it('isolates controls and external anchors from ancestor click/pointer/drag/keyboard handlers and disposes listeners', () => {
		const { card, context } = fixture({ web: new StringValue('https://example.com') });
		const external = vi.spyOn(window, 'open').mockReturnValue(null);
		const open = vi.fn();
		const renderer = new KanbanCard(card, open, context);
		renderer.load();
		const parent = document.createElement('div');
		parent.append(renderer.el);
		const bubble = vi.fn();
		for (const type of ['click', 'pointerdown', 'mousedown', 'touchstart', 'dragstart', 'keydown'])
			parent.addEventListener(type, bubble);
		const link = renderer.el.querySelector('[data-property] a')!;
		const button = renderer.el.querySelector('button')!;
		for (const el of [link, button]) {
			for (const type of ['pointerdown', 'mousedown', 'touchstart', 'dragstart', 'keydown'])
				el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
			el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
		}
		expect(open).not.toHaveBeenCalled();
		expect(bubble).not.toHaveBeenCalled();
		expect(button.getAttribute('aria-disabled')).toBe('true');
		expect(external).toHaveBeenCalledExactlyOnceWith('https://example.com/', '_blank', 'noopener,noreferrer');
		const summary = renderer.el.querySelector('.jira-kanban-summary')!;
		renderer.unload();
		summary.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		link.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(open).not.toHaveBeenCalled();
		expect(renderer.el.isConnected).toBe(false);
		expect(external).toHaveBeenCalledTimes(1);
	});
	it('owns native span link activation and replaces its handler on updates without retaining native listeners', () => {
		const value = new Value('native related note');
		const nativeClick = vi.fn();
		vi.spyOn(value, 'renderTo').mockImplementation((el) => {
			const link = document.createElement('span');
			link.className = 'internal-link';
			link.dataset.href = 'Sibling';
			link.textContent = 'Native link';
			link.addEventListener('click', nativeClick);
			el.append(link);
		});
		const first = fixture({ related: value });
		const open = vi.fn();
		const note = vi.spyOn(first.app.workspace, 'openLinkText');
		const renderer = new KanbanCard(first.card, open, first.context);
		renderer.load();
		const old = renderer.el.querySelector('a.internal-link') as HTMLAnchorElement;
		old.click();
		expect(note).toHaveBeenCalledExactlyOnceWith('Sibling', first.card.filePath, false);
		expect(nativeClick).not.toHaveBeenCalled();
		const next = fixture({ related: new StringValue('[[Other]]') });
		const nextNote = vi.spyOn(next.app.workspace, 'openLinkText');
		renderer.update(next.card, next.context);
		old.click();
		expect(note).toHaveBeenCalledTimes(1);
		(renderer.el.querySelector('a.internal-link') as HTMLAnchorElement).click();
		expect(nextNote).toHaveBeenCalledExactlyOnceWith('Other', next.card.filePath, false);
		expect(renderer.children.size).toBe(1);
		renderer.unload();
		expect(renderer.children.size).toBe(0);
	});
});
