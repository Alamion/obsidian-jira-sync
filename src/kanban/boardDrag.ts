import Sortable from 'sortablejs';
import type { TargetPermission } from '../interfaces/kanban';

const suppressedCards = new WeakMap<Element, number>();
export function isSuppressedDragClick(card: Element): boolean {
	return Date.now() < (suppressedCards.get(card) ?? 0);
}

export const DRAG_HANDLE = '.jira-kanban-drag-handle';
export const DRAG_CONTROLS = 'a,button,input,select,textarea,[role="button"],[contenteditable="true"]';
interface DragOptions {
	generation(): number;
	canDrag(path: string): boolean;
	preflight(path: string, publish: (permissions: TargetPermission[]) => void): Promise<TargetPermission[]>;
	drop(path: string, columnId: string, generation: number): void;
	permissions(permissions: TargetPermission[]): void;
	settled?(): void;
}
interface DragSession {
	card: HTMLElement;
	parent: HTMLElement;
	next: ChildNode | null;
	path: string;
	generation: number;
	permissions: Map<string, TargetPermission>;
	started: boolean;
}

/** Sortable owns only provisional DOM. The service and latest query own all actual moves. */
export class BoardDrag {
	private instances: Sortable[] = [];
	private session: DragSession | null = null;
	private cancelled: DragSession | null = null;
	private listeners: Array<() => void> = [];
	private disposed = false;
	private suppressUntil = 0;
	constructor(
		private root: HTMLElement,
		private options: DragOptions,
	) {
		const listen = (type: string, callback: EventListener, capture = true): void => {
			root.addEventListener(type, callback, capture);
			this.listeners.push(() => root.removeEventListener(type, callback, capture));
		};
		listen('click', (event) => {
			if (Date.now() < this.suppressUntil) {
				event.preventDefault();
				event.stopImmediatePropagation();
			}
		});
		listen('keydown', (event) => {
			if ((event as KeyboardEvent).key === 'Escape') this.cancel();
		});
		listen('scroll', () => {
			if (this.session && !this.session.started) this.cancel();
		});
		listen('touchcancel', () => this.cancel());
		listen('pointercancel', () => this.cancel());
		for (const zone of Array.from(
			root.querySelectorAll<HTMLElement>('.jira-kanban-column-body,.jira-kanban-children'),
		)) {
			this.instances.push(
				new Sortable(zone, {
					group: {
						name: 'jira-kanban',
						pull: true,
						put: (_to, _from, card) =>
							zone.matches('.jira-kanban-column-body') && !!this.session && card === this.session.card,
					},
					draggable: '.jira-kanban-card',
					handle: DRAG_HANDLE,
					filter: DRAG_CONTROLS,
					preventOnFilter: false,
					forceFallback: true,
					sort: false,
					dragoverBubble: false,
					delay: 200,
					delayOnTouchOnly: true,
					touchStartThreshold: 5,
					fallbackTolerance: 4,
					onChoose: (event) => {
						this.begin(event.item);
					},
					onMove: (event, original) => this.accept(event.to, this.dropHit(original, event.to)),
					onStart: () => {
						if (this.session) this.session.started = true;
					},
					onEnd: (event) =>
						this.finish(
							event.item,
							event.to,
							this.dropHit(
								'originalEvent' in event && event.originalEvent instanceof Event
									? event.originalEvent
									: undefined,
								event.to,
							),
						),
					onUnchoose: () => {
						if (this.session && !Sortable.active) this.cancel();
					},
				}),
			);
			for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
				const stop = (event: Event): void => {
					event.stopPropagation();
				};
				zone.addEventListener(type, stop);
				this.listeners.push(() => zone.removeEventListener(type, stop));
			}
		}
	}
	get active(): boolean {
		return this.session !== null;
	}
	begin(target: Element): boolean {
		if (this.disposed || target.closest(DRAG_CONTROLS)) return false;
		const card = target.closest<HTMLElement>('.jira-kanban-card');
		if (!card || !this.root.contains(card) || !card.dataset.path || !this.options.canDrag(card.dataset.path))
			return false;
		this.cancel();
		const session: DragSession = {
			card,
			parent: card.parentElement!,
			next: card.nextSibling,
			path: card.dataset.path,
			generation: this.options.generation(),
			permissions: new Map(),
			started: false,
		};
		this.cancelled = null;
		this.session = session;
		const checking = Array.from(
			this.root.querySelectorAll<HTMLElement>('[data-column-id]'),
			(column): TargetPermission => ({ columnId: column.dataset.columnId!, state: 'checking', actionIds: [] }),
		);
		this.options.permissions(checking);
		const publish = (permissions: TargetPermission[]): void => {
			if (this.session !== session || session.generation !== this.options.generation() || this.disposed) return;
			session.permissions = new Map(permissions.map((permission) => [permission.columnId, permission]));
			this.options.permissions(permissions);
		};
		void this.options
			.preflight(session.path, publish)
			.then((permissions) => {
				if (permissions.length) publish(permissions);
			})
			.catch(() =>
				publish(
					checking.map((permission) => ({
						...permission,
						state: 'blocked',
						reason: 'kanban-operation-failed',
					})),
				),
			);
		return true;
	}
	accept(zone: HTMLElement, hit: Element): boolean {
		const session = this.session;
		if (
			!session ||
			this.disposed ||
			session.generation !== this.options.generation() ||
			!this.root.contains(zone) ||
			!zone.matches('.jira-kanban-column-body') ||
			!(zone === hit || zone.contains(hit)) ||
			hit.closest('.jira-kanban-card,.jira-kanban-children')
		)
			return false;
		const id = zone.parentElement?.dataset.columnId;
		return !!id && session.permissions.get(id)?.state === 'allowed';
	}
	private dropHit(event: Event | undefined, fallback: HTMLElement): Element {
		if (!event) return fallback;
		const point = 'changedTouches' in event ? (event as TouchEvent).changedTouches[0] : (event as MouseEvent);
		return point && typeof document.elementFromPoint === 'function'
			? (document.elementFromPoint(point.clientX, point.clientY) ?? fallback)
			: event.target instanceof Element
				? event.target
				: fallback;
	}
	finish(card: HTMLElement, zone: HTMLElement, hit: Element = zone): void {
		const session = this.session;
		if (!session || session.card !== card) {
			if (this.cancelled?.card === card) {
				this.restore(this.cancelled);
				this.cancelled = null;
			}
			return;
		}
		const allowed = this.accept(zone, hit);
		const id = zone.parentElement?.dataset.columnId;
		this.restore(session);
		this.session = null;
		this.suppressUntil = Date.now() + 500;
		suppressedCards.set(session.card, this.suppressUntil);
		this.options.permissions([]);
		if (allowed && id) this.options.drop(session.path, id, session.generation);
		this.options.settled?.();
	}
	private restore(session: DragSession): void {
		session.parent.insertBefore(session.card, session.next?.parentNode === session.parent ? session.next : null);
	}
	cancel(): void {
		if (!this.session) return;
		this.restore(this.session);
		this.cancelled = this.session;
		this.session = null;
		this.suppressUntil = Date.now() + 500;
		suppressedCards.set(this.cancelled.card, this.suppressUntil);
		this.options.permissions([]);
		this.options.settled?.();
	}
	destroy(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.cancel();
		for (const instance of this.instances) instance.destroy();
		if (this.cancelled) this.restore(this.cancelled);
		this.cancelled = null;
		for (const remove of this.listeners) remove();
		this.instances = [];
		this.listeners = [];
	}
}
