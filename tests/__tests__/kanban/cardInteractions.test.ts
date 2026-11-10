import { afterEach, describe, expect, it, vi } from 'vitest';
import { StringValue, Value } from '../../__mocks__/obsidian';
import { KanbanCard } from '../../../src/kanban/cardRenderer';
import { fixture } from './cardFixtures';

afterEach(() => vi.restoreAllMocks());

describe('card interaction ownership', () => {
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
