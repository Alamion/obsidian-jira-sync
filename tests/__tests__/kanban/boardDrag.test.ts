import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoveEvent, Options } from 'sortablejs';
import { BoardDrag } from '../../../src/kanban/boardDrag';

const instances = vi.hoisted(
	() => [] as Array<{ el: HTMLElement; options: Options; destroy: ReturnType<typeof vi.fn> }>,
);
vi.mock('sortablejs', () => ({
	default: class {
		destroy = vi.fn();
		constructor(el: HTMLElement, options: Options) {
			instances.push({ el, options, destroy: this.destroy });
		}
	},
}));
function setup() {
	const root = document.createElement('div');
	root.innerHTML =
		'<section data-column-id="a"><div class="jira-kanban-column-body"><article class="jira-kanban-card" data-path="one.md"><span class="jira-kanban-drag-handle"></span><a>link</a><div class="jira-kanban-children"></div></article><article data-path="two.md"></article></div></section><section data-column-id="b"><div class="jira-kanban-column-body"></div></section>';
	document.body.append(root);
	let generation = 1;
	let publish: (
		permissions: Array<{ columnId: string; state: 'allowed' | 'blocked'; actionIds: string[]; reason?: string }>,
	) => void = () => {};
	const move = vi.fn();
	const state = vi.fn();
	const drag = new BoardDrag(root, {
		generation: () => generation,
		canDrag: () => true,
		preflight: (_path, update) => {
			publish = update;
			return Promise.resolve([]);
		},
		drop: move,
		permissions: state,
	});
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
		stale: () => generation++,
		publish: () =>
			publish([
				{ columnId: 'b', state: 'allowed', actionIds: ['finish'] },
				{ columnId: 'a', state: 'blocked', actionIds: [], reason: 'required-input: Resolution' },
			]),
	};
}
afterEach(() => {
	document.body.replaceChildren();
	instances.length = 0;
});
describe('column-only drag adapter', () => {
	it('uses fallback handles, touch thresholds, no ranking, and synchronous checking/blocked rejection', () => {
		const h = setup();
		const options = instances[0].options;
		expect(options).toMatchObject({
			forceFallback: true,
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
		const h = setup();
		h.drag.begin(h.card);
		h.publish();
		expect(h.drag.accept(h.target, h.card)).toBe(false);
		expect(h.drag.accept(h.target, h.card.querySelector('.jira-kanban-children')!)).toBe(false);
		h.target.append(h.card);
		h.drag.finish(h.card, h.target);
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
