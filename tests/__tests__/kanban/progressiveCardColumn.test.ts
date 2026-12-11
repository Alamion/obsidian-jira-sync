import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProgressiveCardColumn } from '../../../src/kanban/ProgressiveCardColumn';

const owners: ProgressiveCardColumn[] = [];
afterEach(() => {
	for (const owner of owners.splice(0)) owner.unload();
	document.body.replaceChildren();
	vi.restoreAllMocks();
});
function fixture(paused = () => false) {
	const body = document.createElement('div');
	document.body.append(body);
	const remembered = new Map<string, number>(),
		materialized = new Set<string>();
	const changed = vi.fn();
	const render = vi.fn((path: string) => {
		materialized.add(path);
		const el = document.createElement('article');
		el.dataset.path = path;
		const title = document.createElement('a');
		title.className = 'jira-kanban-summary';
		title.tabIndex = 0;
		el.append(title);
		return el;
	});
	const column = new ProgressiveCardColumn(
		body,
		remembered,
		render,
		(path) => materialized.has(path),
		paused,
		changed,
		(count) => `Show ${count}`,
	);
	column.load();
	owners.push(column);
	return { body, remembered, render, column, changed };
}
describe('progressive lazy card materialization', () => {
	it('transfers pending frames to an adopted owner window and removes its resize listener on unload', () => {
		const mainRequest = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(11);
		const mainCancel = vi.spyOn(window, 'cancelAnimationFrame');
		const h = fixture();
		h.column.mount(['a'], h.body, 'root');
		expect(mainRequest).toHaveBeenCalledOnce();
		const iframe = document.createElement('iframe');
		document.body.append(iframe);
		const child = iframe.contentWindow!;
		const request = vi.fn(() => 22);
		const cancel = vi.fn();
		Object.defineProperty(child, 'requestAnimationFrame', { configurable: true, value: request });
		Object.defineProperty(child, 'cancelAnimationFrame', { configurable: true, value: cancel });
		child.document.body.append(h.body);
		h.column.schedule();
		expect(mainCancel).toHaveBeenCalledWith(11);
		expect(request).toHaveBeenCalledOnce();
		h.column.unload();
		expect(cancel).toHaveBeenCalledExactlyOnceWith(22);
		child.dispatchEvent(new child.Event('resize'));
		expect(request).toHaveBeenCalledOnce();
		iframe.remove();
	});
	it('fills the initial batch when a previously short column grows, even before viewport callbacks', () => {
		const h = fixture();
		h.remembered.set('growing', 1);
		h.column.mount(['a', 'b', 'c'], h.body, 'growing');
		expect(h.render).toHaveBeenCalledTimes(3);
	});
	it('adds at most one creation budget per viewport frame and does not steal a focused load-more action', () => {
		const frames: FrameRequestCallback[] = [];
		vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
			frames.push(callback);
			return frames.length;
		});
		const h = fixture(),
			rect = {
				top: 0,
				bottom: 500,
				left: 0,
				right: 280,
				width: 280,
				height: 500,
				x: 0,
				y: 0,
				toJSON: () => ({}),
			};
		vi.spyOn(h.body, 'getClientRects').mockReturnValue([rect] as unknown as DOMRectList);
		vi.spyOn(h.body, 'getBoundingClientRect').mockReturnValue(rect);
		h.column.mount(
			Array.from({ length: 90 }, (_, i) => String(i)),
			h.body,
			'root',
		);
		const more = h.body.querySelector<HTMLButtonElement>('button')!;
		vi.spyOn(more, 'getClientRects').mockReturnValue([rect] as unknown as DOMRectList);
		vi.spyOn(more, 'getBoundingClientRect').mockReturnValue({ ...rect, top: 400 });
		frames.shift()!(0);
		expect(h.render).toHaveBeenCalledTimes(80);
		more.focus();
		frames.shift()!(1);
		expect(h.render).toHaveBeenCalledTimes(80);
		more.click();
		expect(h.render).toHaveBeenCalledTimes(90);
		expect((document.activeElement as HTMLElement).closest('article')?.dataset.path).toBe('80');
	});
	it('constructs only the initial prefix, then appends a batch without replacing focused cards or the full source', () => {
		const h = fixture(),
			paths = Array.from({ length: 105 }, (_, i) => String(i));
		h.column.mount(paths, h.body, 'root');
		expect(h.render).toHaveBeenCalledTimes(40);
		const first = h.body.firstElementChild!,
			title = first.querySelector<HTMLElement>('a')!;
		title.focus();
		h.body.querySelector<HTMLButtonElement>('button')!.click();
		expect(h.render).toHaveBeenCalledTimes(80);
		expect(h.body.firstElementChild).toBe(first);
		expect(document.activeElement).toBe(title);
		expect(paths).toHaveLength(105);
		expect(h.remembered.get('root')).toBe(80);
	});
	it('creates no cards for an initially collapsed column and allows keyboard activation when expanded', () => {
		const h = fixture();
		h.column.mount(['a', 'b'], h.body, 'collapsed', false);
		expect(h.render).not.toHaveBeenCalled();
		const more = h.body.querySelector<HTMLButtonElement>('button')!;
		more.focus();
		more.click();
		expect(h.render).toHaveBeenCalledTimes(2);
		expect(h.body.querySelector('button')).toBeNull();
		expect(document.activeElement).toBe(h.body.querySelector('a'));
	});
	it('does not materialize while a drag is active or after disposal', () => {
		let paused = true;
		const h = fixture(() => paused);
		h.column.mount(
			Array.from({ length: 90 }, (_, i) => String(i)),
			h.body,
			'root',
		);
		const more = h.body.querySelector<HTMLButtonElement>('button')!;
		more.click();
		expect(h.render).toHaveBeenCalledTimes(40);
		paused = false;
		h.column.unload();
		more.click();
		expect(h.render).toHaveBeenCalledTimes(40);
	});
	it('shares the initial creation budget across nested sibling lists instead of eagerly expanding a subtree', () => {
		const body = document.createElement('div');
		document.body.append(body);
		const render = vi.fn((path: string) => {
			const card = document.createElement('article');
			if (path === 'root')
				column.mount(
					Array.from({ length: 100 }, (_, i) => `child-${i}`),
					card,
					'children',
				);
			return card;
		});
		const column = new ProgressiveCardColumn(
			body,
			new Map(),
			render,
			() => false,
			() => false,
			vi.fn(),
			String,
		);
		column.load();
		owners.push(column);
		column.mount(['root', 'second'], body, 'root');
		expect(render).toHaveBeenCalledTimes(40);
		expect(render.mock.calls.some(([path]) => path === 'second')).toBe(false);
		expect(body.querySelectorAll('[data-action="load-more-cards"]')).toHaveLength(2);
	});
});
