import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoveEvent, Options, SortableEvent } from 'sortablejs';
import Sortable from 'sortablejs';
import { BoardDrag, isSuppressedDragClick } from '../../../src/kanban/boardDrag';

const instances = vi.hoisted(
	() => [] as Array<{ el: HTMLElement; options: Options; destroy: ReturnType<typeof vi.fn> }>,
);
const adapters: BoardDrag[] = [];
vi.mock('sortablejs', () => ({
	default: class {
		destroy = vi.fn();
		constructor(el: HTMLElement, options: Options) {
			instances.push({ el, options, destroy: this.destroy });
		}
	},
}));
function setup(wholeCard = false, positioning = false) {
	const root = document.createElement('div');
	root.innerHTML =
		'<section data-column-id="a"><div class="jira-kanban-column-body"><article class="jira-kanban-card" data-path="one.md"><span class="jira-kanban-drag-handle"></span><a>link</a><div class="jira-kanban-children"></div></article><article class="jira-kanban-card" data-path="two.md"></article></div></section><section data-column-id="b"><div class="jira-kanban-column-body"></div></section>';
	document.body.append(root);
	let generation = 1;
	let publish: (
		permissions: Array<{ columnId: string; state: 'allowed' | 'blocked'; actionIds: string[]; reason?: string }>,
	) => void = () => {};
	const move = vi.fn();
	const state = vi.fn();
	const position = vi.fn();
	const preflight = vi.fn((_path, update) => {
		publish = update;
		return Promise.resolve([]);
	});
	const drag = new BoardDrag(root, {
		wholeCard,
		position: positioning ? { capture: () => true, crossColumn: () => true, drop: position } : undefined,
		generation: () => generation,
		canDrag: () => true,
		preflight,
		drop: move,
		permissions: state,
	});
	adapters.push(drag);
	const card = root.querySelector<HTMLElement>('.jira-kanban-card')!;
	const source = card.parentElement!;
	const target = root.querySelectorAll<HTMLElement>('.jira-kanban-column-body')[1];
	return {
		root,
		drag,
		card,
		source,
		target,
		move,
		state,
		position,
		preflight,
		stale: () => generation++,
		publish: () =>
			publish([
				{ columnId: 'b', state: 'allowed', actionIds: ['finish'] },
				{ columnId: 'a', state: 'blocked', actionIds: [], reason: 'required-input: Resolution' },
			]),
	};
}
afterEach(() => {
	adapters.splice(0).forEach((drag) => drag.destroy());
	document.body.replaceChildren();
	instances.length = 0;
});
describe('column-only drag adapter', () => {
	it('makes only the owned fallback ghost inert, including copied warning/menu controls', () => {
		const h = setup(true);
		const ghost = h.card.cloneNode(true) as HTMLElement;
		const button = document.createElement('button');
		button.dataset.action = 'unbound-jira-warning';
		ghost.append(button);
		document.body.append(ghost);
		Sortable.ghost = ghost;
		instances[0].options.onStart?.({ item: h.card } as SortableEvent);
		expect(ghost.inert).toBe(true);
		expect(ghost.getAttribute('aria-hidden')).toBe('true');
		expect(button.tabIndex).toBe(-1);
		expect(h.card.inert).not.toBe(true);
		Sortable.ghost = null;
	});
	it.each(['before', 'after'] as const)(
		'uses stable two-card geometry for same-column %s insertion without Sortable reparenting',
		(side) => {
			const h = setup(true, true);
			const sibling = h.source.children[1] as HTMLElement;
			vi.spyOn(sibling, 'getBoundingClientRect').mockReturnValue({
				top: 100,
				bottom: 200,
				height: 100,
			} as DOMRect);
			h.drag.begin(h.card);
			h.drag.finish(h.card, h.source, sibling, side === 'before' ? 110 : 190);
			if (side === 'after') expect(h.position).toHaveBeenCalledExactlyOnceWith('one.md', 'a', 'two.md', side, 1);
			else expect(h.position).not.toHaveBeenCalled(); // already before sibling
			expect(h.source.firstElementChild).toBe(h.card);
			expect(h.preflight).not.toHaveBeenCalled();
		},
	);
	it.each(['before', 'after'] as const)(
		'dispatches cross-column %s insertion with the exact target anchor',
		(side) => {
			const h = setup(true, true);
			const anchor = document.createElement('article');
			anchor.className = 'jira-kanban-card';
			anchor.dataset.path = 'destination.md';
			h.target.append(anchor);
			vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({
				top: 100,
				bottom: 200,
				height: 100,
			} as DOMRect);
			h.drag.begin(h.card);
			h.drag.finish(h.card, h.source, anchor, side === 'before' ? 110 : 190);
			expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1, { path: 'destination.md', side });
			expect(h.position).not.toHaveBeenCalled();
			expect(h.source.firstElementChild).toBe(h.card);
		},
	);
	it('paints an inert insertion preview without changing card geometry, and removes it on cancel', () => {
		const h = setup(true, true);
		h.drag.begin(h.card);
		h.drag['point'] = { clientX: 10, clientY: 110 };
		h.drag['paintTarget'](h.target);
		const marker = document.querySelector('.jira-kanban-insertion-preview')!;
		expect(marker.getAttribute('aria-hidden')).toBe('true');
		expect(marker.parentElement).toBe(document.body);
		expect(h.target.children).toHaveLength(0);
		h.drag.cancel();
		expect(marker.isConnected).toBe(false);
		expect(h.move).not.toHaveBeenCalled();
	});
	it('does not advertise an insertion rank for a cross-column mutation that cannot persist one', () => {
		const h = setup(true, true);
		h.drag['options'].position!.crossColumn = () => false;
		h.drag.begin(h.card);
		h.drag['point'] = { clientX: 10, clientY: 110 };
		h.drag['paintTarget'](h.target);
		expect(document.querySelector('.jira-kanban-insertion-preview')).toBeNull();
		h.drag.finish(h.card, h.source, h.target, 110);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1);
	});
	it('cancels an off-viewport release instead of falling back to Sortable’s stale source and reordering it', () => {
		const h = setup(true, true);
		const descriptor = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
		Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => null });
		try {
			h.drag.begin(h.card);
			instances[0].options.onEnd?.({
				item: h.card,
				to: h.source,
				originalEvent: new MouseEvent('mouseup', { clientX: -20, clientY: -20 }),
			} as SortableEvent);
			expect(h.move).not.toHaveBeenCalled();
			expect(h.position).not.toHaveBeenCalled();
			expect(h.source.firstElementChild).toBe(h.card);
		} finally {
			if (descriptor) Object.defineProperty(document, 'elementFromPoint', descriptor);
			else delete (document as Partial<Document>).elementFromPoint;
		}
	});
	it('uses the same expanded column target for header/footer release, not only its body', () => {
		for (const tag of ['header', 'footer']) {
			const h = setup(true, true);
			const edge = document.createElement(tag);
			h.target.parentElement!.append(edge);
			h.drag.begin(h.card);
			expect(h.drag.accept(h.target, edge)).toBe(true);
			h.drag.finish(h.card, h.source, edge);
			expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1);
			expect(h.source.firstElementChild).toBe(h.card);
		}
	});
	it('drops on the real collapsed rail at the start without expanding it or using hidden geometry', () => {
		const h = setup(true, true);
		h.target.parentElement!.classList.add('is-collapsed');
		h.target.hidden = true;
		h.drag.begin(h.card);
		h.drag.finish(h.card, h.target, h.target);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1, { atStart: true });
		expect(h.target.parentElement!.classList.contains('is-collapsed')).toBe(true);
		expect(h.target.hidden).toBe(true);
	});
	it('does not reorder the source through hidden geometry if its column collapses during a gesture', () => {
		const h = setup(true, true);
		h.drag.begin(h.card);
		h.source.parentElement!.classList.add('is-collapsed');
		h.source.hidden = true;
		h.drag.finish(h.card, h.source, h.source, 999);
		expect(h.position).not.toHaveBeenCalled();
		expect(h.move).not.toHaveBeenCalled();
	});
	it('sorts within the original sibling scope without fetching remote permissions and restores DOM before rank dispatch', () => {
		const h = setup(true, true);
		expect(instances[0].options.sort).toBe(false);
		h.drag.begin(h.card);
		expect(h.preflight).not.toHaveBeenCalled();
		h.source.append(h.card);
		expect(h.drag.accept(h.source, h.card)).toBe(true);
		h.drag.finish(h.card, h.source, h.card);
		expect(h.position).toHaveBeenCalledExactlyOnceWith('one.md', 'a', 'two.md', 'after', 1);
		expect(h.move).not.toHaveBeenCalled();
		expect(h.source.firstElementChild).toBe(h.card);
		expect(h.preflight).not.toHaveBeenCalled();
	});
	it('loads cross-column permissions lazily while an unchanged same-column drop remains a no-op', () => {
		const h = setup(true, true);
		h.drag.begin(h.card);
		expect(h.preflight).not.toHaveBeenCalled();
		h.drag.finish(h.card, h.source, h.card);
		expect(h.position).not.toHaveBeenCalled();
		expect(h.move).not.toHaveBeenCalled();
		h.drag.begin(h.card);
		h.drag.accept(h.target, h.target);
		h.drag.accept(h.target, h.target);
		expect(h.preflight).toHaveBeenCalledOnce();
		h.publish();
		h.drag.finish(h.card, h.target, h.target);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1);
	});
	it('uses the whole V2 card except controls and permits a checking drop only through guarded dispatch', () => {
		const h = setup(true);
		expect(instances[0].options.handle).toBeUndefined();
		expect(instances).toHaveLength(2);
		const filter = instances[0].options.filter as (event: Event) => boolean;
		const linkEvent = new MouseEvent('mousedown');
		Object.defineProperty(linkEvent, 'target', { value: h.card.querySelector('a') });
		expect(filter(linkEvent)).toBe(true);
		const bodyEvent = new MouseEvent('mousedown');
		Object.defineProperty(bodyEvent, 'target', { value: h.card });
		expect(filter(bodyEvent)).toBe(false);
		const canDrag = h.drag['options'].canDrag;
		h.drag['options'].canDrag = () => false;
		expect(filter(bodyEvent)).toBe(true);
		h.drag['options'].canDrag = canDrag;
		h.drag.begin(h.card);
		h.target.append(h.card);
		expect(h.drag.accept(h.target, h.card)).toBe(true);
		h.drag.finish(h.card, h.target, h.card);
		expect(h.card.parentElement).toBe(h.source);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1);
	});
	it('uses the actual release column when Sortable has not reparented a fast V2 gesture yet', () => {
		const h = setup(true);
		h.drag.begin(h.card);
		h.drag.finish(h.card, h.source, h.target);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1);
		expect(h.card.parentElement).toBe(h.source);
	});
	it('removes only its owned body fallback when native updates destroy an active adapter', () => {
		const h = setup(),
			ghost = document.createElement('div');
		document.body.append(ghost);
		Sortable.active = h.drag['instances'][0];
		Sortable.ghost = ghost;
		h.drag.destroy();
		expect(ghost.isConnected).toBe(false);
		const other = setup(),
			unrelated = document.createElement('div');
		document.body.append(unrelated);
		Sortable.ghost = unrelated;
		other.drag.destroy();
		expect(unrelated.isConnected).toBe(true);
		Sortable.active = null;
		Sortable.ghost = null;
	});
	it('allows a distinct new control press after a drag without allowing the synthetic release click', () => {
		const h = setup(),
			action = vi.fn(),
			button = document.createElement('button');
		h.card.append(button);
		button.addEventListener('click', action);
		h.drag.begin(h.card);
		h.publish();
		h.drag.finish(h.card, h.target);
		expect(isSuppressedDragClick(h.card)).toBe(true);
		button.click();
		expect(action).not.toHaveBeenCalled();
		button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		expect(isSuppressedDragClick(h.card)).toBe(false);
		button.click();
		expect(action).toHaveBeenCalledOnce();
	});
	it('clears the card release guard for a new control press even after native rendering replaced the adapter', () => {
		const h = setup(),
			action = vi.fn(),
			button = document.createElement('button');
		h.card.append(button);
		button.addEventListener('click', action);
		h.drag.begin(h.card);
		h.publish();
		h.drag.finish(h.card, h.target);
		h.drag.destroy();
		const next = new BoardDrag(h.root, {
			generation: () => 2,
			canDrag: () => true,
			preflight: async () => [],
			drop: vi.fn(),
			permissions: vi.fn(),
		});
		adapters.push(next);
		button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		button.click();
		expect(action).toHaveBeenCalledOnce();
		expect(isSuppressedDragClick(h.card)).toBe(false);
	});
	it('cancels Escape even when focus stays outside the board and releases its window listener on destroy', () => {
		const h = setup(),
			outside = document.createElement('button');
		document.body.append(outside);
		outside.focus();
		h.drag.begin(h.card);
		h.publish();
		h.target.append(h.card);
		const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		outside.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(true);
		expect(h.card.parentElement).toBe(h.source);
		h.drag.finish(h.card, h.target);
		expect(h.move).not.toHaveBeenCalled();
		h.drag.destroy();
		const after = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
		outside.dispatchEvent(after);
		expect(after.defaultPrevented).toBe(false);
	});
	it('isolates nested handle initiation at its own zone and restores only the child before its independent move', () => {
		const h = setup();
		const children = h.card.querySelector<HTMLElement>('.jira-kanban-children')!;
		const child = document.createElement('article');
		child.className = 'jira-kanban-card';
		child.dataset.path = 'child.md';
		child.innerHTML = '<span class="jira-kanban-drag-handle"></span>';
		children.append(child);
		const handle = child.firstElementChild!;
		const ancestorPointer = vi.fn();
		h.card.addEventListener('pointerdown', ancestorPointer);
		h.card.addEventListener('mousedown', ancestorPointer);
		h.card.addEventListener('touchstart', ancestorPointer);
		for (const type of ['pointerdown', 'mousedown', 'touchstart'])
			handle.dispatchEvent(new Event(type, { bubbles: true }));
		expect(ancestorPointer).not.toHaveBeenCalled();
		expect(instances.some((instance) => instance.el === children)).toBe(true);
		expect(h.drag.begin(handle)).toBe(true);
		h.publish();
		expect(h.drag.accept(children, children)).toBe(false);
		h.target.append(child);
		h.drag.finish(child, h.target);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('child.md', 'b', 1);
		expect(child.parentElement).toBe(children);
		expect(h.card.parentElement).toBe(h.source);
		h.drag.destroy();
	});
	it('uses fallback handles, touch thresholds, no ranking, and synchronous checking/blocked rejection', () => {
		const h = setup();
		const options = instances[0].options;
		expect(options).toMatchObject({
			forceFallback: true,
			fallbackOnBody: true,
			sort: false,
			delay: 200,
			delayOnTouchOnly: true,
			touchStartThreshold: 5,
			fallbackTolerance: 4,
			dragoverBubble: false,
		});
		h.drag.begin(h.card);
		expect(h.drag.accept(h.target, h.target)).toBe(false);
		h.publish();
		expect(h.drag.accept(h.target, h.target)).toBe(true);
		expect(h.drag.accept(h.source, h.source)).toBe(false);
		expect(h.state.mock.lastCall?.[0][1]).toMatchObject({ reason: 'required-input: Resolution' });
		h.drag.destroy();
	});
	it('rejects stale asynchronous offers and drops without calling the service', () => {
		const h = setup();
		h.drag.begin(h.card);
		h.stale();
		h.publish();
		expect(h.drag.accept(h.target, h.target)).toBe(false);
		h.target.append(h.card);
		h.drag.finish(h.card, h.target);
		expect(h.move).not.toHaveBeenCalled();
		expect(h.source.firstElementChild).toBe(h.card);
		h.drag.destroy();
	});
	it('restores authoritative DOM before submitting and never accepts card/nesting re-parent zones', () => {
		const h = setup(true);
		h.drag.begin(h.card);
		h.publish();
		expect(h.drag.accept(h.target, h.card)).toBe(false);
		expect(h.drag.accept(h.target, h.card.querySelector('.jira-kanban-children')!)).toBe(false);
		h.target.append(h.card);
		expect(h.drag.accept(h.target, h.card)).toBe(true);
		h.drag.finish(h.card, h.target, h.card);
		expect(h.source.firstElementChild).toBe(h.card);
		expect(h.move).toHaveBeenCalledExactlyOnceWith('one.md', 'b', 1);
		const click = new MouseEvent('click', { bubbles: true, cancelable: true });
		h.card.dispatchEvent(click);
		expect(click.defaultPrevented).toBe(true);
		h.drag.destroy();
	});
	it('uses touch coordinates because a touch event keeps its original source target', () => {
		const h = setup();
		h.drag.begin(h.card);
		h.publish();
		const original = new Event('touchmove');
		Object.defineProperty(original, 'changedTouches', { value: [{ clientX: 50, clientY: 100 }] });
		h.card.querySelector('.jira-kanban-drag-handle')!.dispatchEvent(original);
		const descriptor = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
		const hit = vi.fn(() => h.target);
		Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit });
		try {
			expect(instances[0].options.onMove?.({ to: h.target } as MoveEvent, original)).toBe(true);
			expect(hit).toHaveBeenCalledWith(50, 100);
		} finally {
			if (descriptor) Object.defineProperty(document, 'elementFromPoint', descriptor);
			else delete (document as Partial<Document>).elementFromPoint;
			h.drag.destroy();
		}
	});
	it('consumes a fallback click on the source and allows the next deliberate unrelated control click', () => {
		const h = setup();
		let ignoreNextClick = true;
		const fallbackClick = (event: MouseEvent): void => {
			if (!ignoreNextClick) return;
			expect(event.target).toBe(h.card);
			ignoreNextClick = false;
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		document.addEventListener('click', fallbackClick, true);
		try {
			const action = document.createElement('button');
			h.root.append(action);
			const activate = vi.fn();
			action.addEventListener('click', activate);
			const sourceClick = vi.fn();
			h.card.addEventListener('click', sourceClick);
			h.drag.begin(h.card);
			h.publish();
			h.drag.finish(h.card, h.source);
			expect(ignoreNextClick).toBe(false);
			expect(sourceClick).not.toHaveBeenCalled();
			action.click();
			expect(activate).toHaveBeenCalledOnce();
		} finally {
			document.removeEventListener('click', fallbackClick, true);
			h.drag.destroy();
		}
	});

	it('cancels scrolling and touch cancellation, ignores foreign boards, and rejects a final release on a card', () => {
		const h = setup();
		h.drag.begin(h.card);
		h.publish();
		const foreign = document.createElement('div');
		foreign.className = 'jira-kanban-column-body';
		expect(h.drag.accept(foreign, foreign)).toBe(false);
		h.target.append(h.card);
		h.drag.finish(h.card, h.target, h.card);
		expect(h.move).not.toHaveBeenCalled();
		expect(h.source.firstElementChild).toBe(h.card);
		h.drag.begin(h.card);
		h.publish();
		h.root.dispatchEvent(new Event('scroll'));
		h.target.append(h.card);
		h.drag.finish(h.card, h.target);
		expect(h.source.firstElementChild).toBe(h.card);
		expect(h.move).not.toHaveBeenCalled();
		h.drag.begin(h.card);
		h.publish();
		h.root.dispatchEvent(new Event('touchcancel'));
		h.drag.finish(h.card, h.target);
		expect(h.move).not.toHaveBeenCalled();
		h.drag.destroy();
	});

	it('cancels gestures, excludes controls, destroys every instance and removes listeners', () => {
		const h = setup();
		expect(h.drag.begin(h.card.querySelector('a')!)).toBe(false);
		h.drag.begin(h.card);
		h.publish();
		h.target.append(h.card);
		h.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		h.drag.finish(h.card, h.target);
		expect(h.move).not.toHaveBeenCalled();
		expect(h.source.firstElementChild).toBe(h.card);
		h.drag.destroy();
		h.drag.destroy();
		for (const instance of instances) expect(instance.destroy).toHaveBeenCalledOnce();
		const event = new MouseEvent('click', { bubbles: true, cancelable: true });
		h.card.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
	});
});
