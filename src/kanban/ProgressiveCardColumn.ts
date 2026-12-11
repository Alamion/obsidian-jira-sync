import { Component } from 'obsidian';

interface SiblingList {
	paths: readonly string[];
	target: HTMLElement;
	key: string;
	count: number;
	button: HTMLButtonElement;
}

/** Materialize sibling prefixes only; the board model, not this queue, owns all ordering. */
export class ProgressiveCardColumn extends Component {
	private readonly lists: SiblingList[] = [];
	private frame = 0;
	private budget = 40;
	private alive = true;
	private frameWindow: Window | null = null;
	private resizeWindow: Window | null = null;
	private readonly resized = (): void => this.schedule();
	private get view(): Window {
		return this.body.ownerDocument.defaultView ?? window;
	}
	constructor(
		private readonly body: HTMLElement,
		private readonly remembered: Map<string, number>,
		private readonly renderCard: (path: string) => HTMLElement | null,
		private readonly exists: (path: string) => boolean,
		private readonly paused: () => boolean,
		private readonly changed: () => void,
		private readonly label: (remaining: number) => string,
	) {
		super();
		this.registerDomEvent(body, 'scroll', () => this.schedule());
		if (typeof ResizeObserver !== 'undefined') {
			const observer = new ResizeObserver(() => this.schedule());
			observer.observe(body);
			this.register(() => observer.disconnect());
		}
		this.register(() => {
			this.alive = false;
			this.frameWindow?.cancelAnimationFrame(this.frame);
			this.frameWindow = null;
			this.resizeWindow?.removeEventListener('resize', this.resized);
			this.resizeWindow = null;
			this.lists.length = 0;
		});
	}
	mount(paths: readonly string[], target: HTMLElement, key: string, initiallyVisible = true): void {
		if (!paths.length) return;
		const button = document.createElement('button');
		button.className = 'jira-kanban-load-more';
		button.dataset.action = 'load-more-cards';
		const list: SiblingList = { paths, target, key, count: 0, button };
		this.lists.push(list);
		target.append(button);
		this.registerDomEvent(button, 'click', () => {
			if (!this.alive || this.paused()) return;
			this.budget = 40;
			this.append(list, list.count + 40);
			this.changed();
			this.schedule();
		});
		if (initiallyVisible) this.append(list, Math.max(40, this.remembered.get(key) ?? 0));
		this.paint(list);
		this.schedule();
	}
	private paint(list: SiblingList): void {
		const remaining = list.paths.length - list.count;
		list.button.textContent = this.label(remaining);
		list.button.hidden = remaining === 0;
		if (!remaining) list.button.remove();
		this.remembered.set(list.key, list.count);
	}
	private append(list: SiblingList, desired: number): void {
		const focused = this.body.ownerDocument.activeElement === list.button;
		let first: HTMLElement | null = null;
		while (list.count < Math.min(desired, list.paths.length)) {
			const path = list.paths[list.count];
			if (!this.exists(path)) {
				if (this.budget <= 0) break;
				this.budget--;
			}
			const card = this.renderCard(path);
			if (!card) break;
			list.target.insertBefore(card, list.button);
			first ??= card;
			list.count++;
		}
		this.paint(list);
		if (focused) first?.querySelector<HTMLElement>('.jira-kanban-summary')?.focus();
	}
	schedule(): void {
		if (!this.alive) return;
		const view = this.view;
		if (this.resizeWindow !== view) {
			this.resizeWindow?.removeEventListener('resize', this.resized);
			view.addEventListener('resize', this.resized);
			this.resizeWindow = view;
		}
		if (this.frame && this.frameWindow !== view) {
			this.frameWindow?.cancelAnimationFrame(this.frame);
			this.frame = 0;
		}
		if (this.frame) return;
		this.frameWindow = view;
		this.frame = view.requestAnimationFrame(() => {
			this.frame = 0;
			this.frameWindow = null;
			if (!this.alive || this.paused() || !this.body.getClientRects().length) return;
			const viewport = this.body.getBoundingClientRect();
			if (!viewport.height || !viewport.width) return;
			this.budget = 40;
			let appended = false;
			for (const list of [...this.lists]) {
				if (
					list.button.hidden ||
					this.body.ownerDocument.activeElement === list.button ||
					!list.button.getClientRects().length
				)
					continue;
				const rect = list.button.getBoundingClientRect();
				if (rect.bottom < viewport.top - 120 || rect.top > viewport.bottom + 120) continue;
				const previous = list.count;
				this.append(list, list.count + 40);
				appended ||= previous !== list.count;
				if (!this.budget) break;
			}
			if (appended) {
				this.changed();
				this.schedule();
			}
		});
	}
}
