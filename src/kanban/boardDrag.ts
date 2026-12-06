import Sortable from 'sortablejs';
import type { TargetPermission } from '../interfaces/kanban';

const suppressedCards = new WeakMap<Element, number>();
export function isSuppressedDragClick(card: Element): boolean {
	return Date.now() < (suppressedCards.get(card) ?? 0);
}

export const DRAG_HANDLE = '.jira-kanban-drag-handle';
export const DRAG_CONTROLS = 'a,button,input,select,textarea,[role="button"],[contenteditable="true"]';
export type DropInsertion = { path: string; side: 'before' | 'after' } | { atStart: true };
interface DragOptions {
	wholeCard?: boolean;
	position?: {
		capture(path: string): boolean;
		crossColumn?(path: string): boolean;
		drop(path: string, columnId: string, anchorPath: string, side: 'before' | 'after', generation: number): void;
	};
	generation(): number;
	canDrag(path: string): boolean;
	preflight(path: string, publish: (permissions: TargetPermission[]) => void): Promise<TargetPermission[]>;
	drop(path: string, columnId: string, generation: number, insertion?: DropInsertion): void;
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
	position: boolean;
	siblings: string[];
	sourceColumn?: string;
	preflightStarted: boolean;
}

/** Sortable owns only provisional DOM. The service and latest query own all actual moves. */
export class BoardDrag {
	private instances: Sortable[] = [];
	private session: DragSession | null = null;
	private cancelled: DragSession | null = null;
	private listeners: Array<() => void> = [];
	private disposed = false;
	private suppressUntil = 0;
	private suppressedCard: Element | null = null;
	private point: { clientX: number; clientY: number } | null = null;
	private hovered: HTMLElement | null = null;
	private insertionPreview: HTMLElement | null = null;
	constructor(
		private root: HTMLElement,
		private options: DragOptions,
	) {
		const listen = (type: string, callback: EventListener, capture = true): void => {
			root.addEventListener(type, callback, capture);
			this.listeners.push(() => root.removeEventListener(type, callback, capture));
		};
		listen('click', (event) => {
			const target = event.target as Node | null;
			const card = this.suppressedCard;
			// The click that follows a drag lands on the card or on a common ancestor of the press and release
			// points; a click on an unrelated control must never be swallowed.
			if (card && target && Date.now() < this.suppressUntil && (card.contains(target) || target.contains(card))) {
				event.preventDefault();
				event.stopImmediatePropagation();
			}
		});
		const controlPress = (event: Event): void => {
			if (this.session || !(event.target instanceof Element) || !event.target.closest(DRAG_CONTROLS)) return;
			const card = event.target.closest('.jira-kanban-card');
			if (card) suppressedCards.delete(card);
			if (this.suppressedCard) suppressedCards.delete(this.suppressedCard);
			this.suppressedCard = null;
			this.suppressUntil = 0;
		};
		for (const type of ['pointerdown', 'mousedown', 'touchstart']) listen(type, controlPress);
		listen('keydown', (event) => {
			if (['Enter', ' '].includes((event as KeyboardEvent).key)) controlPress(event);
		});
		const hostWindow = root.ownerDocument.defaultView ?? window;
		const escape = (event: KeyboardEvent): void => {
			if (event.key !== 'Escape' || !this.session) return;
			event.preventDefault();
			event.stopPropagation();
			this.cancel();
		};
		hostWindow.addEventListener('keydown', escape, true);
		this.listeners.push(() => hostWindow.removeEventListener('keydown', escape, true));
		if (options.wholeCard) {
			const track = (event: Event): void => {
				if (!this.session) return;
				const point =
					'changedTouches' in event ? (event as TouchEvent).changedTouches[0] : (event as MouseEvent);
				if (!point || !Number.isFinite(point.clientX) || !Number.isFinite(point.clientY)) return;
				this.point = { clientX: point.clientX, clientY: point.clientY };
				if (this.session.started) this.paintTarget(this.dropHit(event, this.root));
			};
			for (const type of ['pointermove', 'mousemove', 'touchmove', 'pointerup', 'mouseup', 'touchend']) {
				hostWindow.addEventListener(type, track, true);
				this.listeners.push(() => hostWindow.removeEventListener(type, track, true));
			}
		}
		listen('scroll', () => {
			if (this.session && !this.session.started) this.cancel();
			else if (this.session && this.point) this.paintTarget(this.dropHit(undefined, this.root));
		});
		listen('touchcancel', () => this.cancel());
		listen('pointercancel', () => this.cancel());
		for (const zone of Array.from(
			root.querySelectorAll<HTMLElement>('.jira-kanban-column-body,.jira-kanban-children'),
		).filter(
			(zone) =>
				!options.wholeCard ||
				zone.matches('.jira-kanban-column-body') ||
				zone.querySelector(':scope > .jira-kanban-card'),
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
					handle: options.wholeCard ? undefined : DRAG_HANDLE,
					filter: options.wholeCard
						? (event: Event) => {
								const target = event.target;
								if (!(target instanceof Element) || target.closest(DRAG_CONTROLS)) return true;
								const card = target.closest<HTMLElement>('.jira-kanban-card');
								return !card?.dataset.path || !this.options.canDrag(card.dataset.path);
							}
						: DRAG_CONTROLS,
					preventOnFilter: false,
					forceFallback: true,
					fallbackOnBody: true,
					fallbackClass: root.closest('.jira-kanban-v2') ? 'jira-kanban-drag-ghost' : 'sortable-fallback',
					sort: !!options.position && !options.wholeCard,
					ghostClass: options.position ? 'jira-kanban-position-placeholder' : 'sortable-ghost',
					dragoverBubble: false,
					delay: 200,
					delayOnTouchOnly: true,
					touchStartThreshold: 5,
					fallbackTolerance: 4,
					onChoose: (event) => {
						this.begin(event.item);
					},
					onMove: (event, original) => {
						const hit = this.dropHit(original, event.to);
						if (!options.wholeCard) return this.accept(event.to, hit);
						this.paintTarget(hit);
						// Keep geometry stable: our shared hover/release resolver owns the
						// insertion preview, not Sortable's provisional sibling positions.
						return false;
					},
					onStart: () => {
						if (this.session) this.session.started = true;
						const ghost = Sortable.ghost;
						if (ghost && ghost !== this.session?.card) {
							ghost.inert = true;
							ghost.setAttribute('aria-hidden', 'true');
							for (const control of ghost.querySelectorAll<HTMLElement>(DRAG_CONTROLS + ',[tabindex]'))
								control.tabIndex = -1;
						}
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
							this.eventY('originalEvent' in event ? (event.originalEvent as Event) : undefined),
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
			position: false,
			siblings: Array.from(card.parentElement!.children)
				.filter((item) => item.matches('.jira-kanban-card'))
				.map((item) => (item as HTMLElement).dataset.path!),
			sourceColumn: card.closest<HTMLElement>('[data-column-id]')?.dataset.columnId,
			preflightStarted: false,
		};
		this.cancelled = null;
		this.point = null;
		this.session = session;
		session.position = !!this.options.position?.capture(session.path);
		const checking = Array.from(
			this.root.querySelectorAll<HTMLElement>('[data-column-id]'),
			(column): TargetPermission => ({
				columnId: column.dataset.columnId!,
				state: session.position && column.dataset.columnId === session.sourceColumn ? 'allowed' : 'checking',
				actionIds: [],
			}),
		);
		session.permissions = new Map(checking.map((permission) => [permission.columnId, permission]));
		this.options.permissions(checking);
		if (!session.position) this.ensurePreflight(session);
		return true;
	}
	private ensurePreflight(session: DragSession): void {
		if (session.preflightStarted) return;
		session.preflightStarted = true;
		const checking = [...session.permissions.values()];
		const publish = (permissions: TargetPermission[]): void => {
			if (this.session !== session || session.generation !== this.options.generation() || this.disposed) return;
			const painted = permissions.map((permission) =>
				session.position && permission.columnId === session.sourceColumn
					? { ...permission, state: 'allowed' as const, reason: undefined }
					: permission,
			);
			session.permissions = new Map(painted.map((permission) => [permission.columnId, permission]));
			this.options.permissions(painted);
			if (this.options.wholeCard && this.point) this.paintTarget(this.dropHit(undefined, this.root));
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
	}
	accept(zone: HTMLElement, hit: Element): boolean {
		const session = this.session;
		if (
			!session ||
			this.disposed ||
			session.generation !== this.options.generation() ||
			!this.root.contains(zone) ||
			!(zone === hit || zone.contains(hit) || (this.options.wholeCard && this.targetZone(hit) === zone))
		)
			return false;
		if (session.position && zone === session.parent) {
			if (zone.parentElement?.classList.contains('is-collapsed')) return false;
			const nested = hit.closest('.jira-kanban-children');
			return !nested || nested === zone;
		}
		if (
			!zone.matches('.jira-kanban-column-body') ||
			(hit.closest('.jira-kanban-children') &&
				(!this.options.wholeCard || zone.parentElement?.dataset.columnId === session.sourceColumn)) ||
			(!this.options.wholeCard && hit.closest('.jira-kanban-card'))
		)
			return false;
		const id = zone.parentElement?.dataset.columnId;
		if (session.position && id === session.sourceColumn) return false;
		if (session.position) this.ensurePreflight(session);
		const permission = id ? session.permissions.get(id) : undefined;
		// A quick drop may precede GET completion. The captured coordinator still validates
		// at dispatch; this provisional DOM permission never authorizes a write.
		return permission?.state === 'allowed' || (!!this.options.wholeCard && permission?.state === 'checking');
	}
	/** Hover and release share the same visible column lane; never snap across a gap. */
	private targetZone(hit: Element): HTMLElement | null {
		if (!this.root.contains(hit)) return null;
		const nested = hit.closest<HTMLElement>('.jira-kanban-children');
		if (this.session?.position && nested === this.session.parent) return nested;
		let column = hit.closest<HTMLElement>('[data-column-id]');
		if (!column && this.point) {
			const board = this.root.getBoundingClientRect(),
				{ clientX: x, clientY: y } = this.point;
			if (x < board.left || x >= board.right || y < board.top || y >= board.bottom) return null;
			column =
				Array.from(this.root.querySelectorAll<HTMLElement>(':scope > [data-column-id]')).find((candidate) => {
					const rect = candidate.getBoundingClientRect();
					return x >= rect.left && x < rect.right && y >= rect.top && y < board.bottom;
				}) ?? null;
		}
		if (!column || !this.root.contains(column)) return null;
		if (column.classList.contains('is-collapsed'))
			return this.options.wholeCard && column.contains(hit)
				? column.querySelector<HTMLElement>(':scope > .jira-kanban-column-body')
				: null;
		return column.querySelector<HTMLElement>(':scope > .jira-kanban-column-body:not([hidden])');
	}
	private paintTarget(hit: Element): void {
		const zone = this.targetZone(hit);
		this.paintInsertion(zone && this.accept(zone, hit) ? zone : null);
		const column =
			zone && this.accept(zone, hit) && zone.parentElement?.dataset.columnId !== this.session?.sourceColumn
				? zone.parentElement
				: null;
		if (column === this.hovered) return;
		this.hovered?.classList.remove('is-drag-target');
		this.hovered = column;
		this.hovered?.classList.add('is-drag-target');
	}
	private insertion(zone: HTMLElement, y: number): { path: string; side: 'before' | 'after' } | null {
		const siblings = Array.from(zone.children).filter(
			(item) => item !== this.session?.card && item.matches('.jira-kanban-card'),
		) as HTMLElement[];
		const next = siblings.find((item) => {
			const rect = item.getBoundingClientRect();
			return y < rect.top + rect.height / 2;
		});
		const anchor = next ?? siblings.at(-1);
		return anchor?.dataset.path ? { path: anchor.dataset.path, side: next ? 'before' : 'after' } : null;
	}
	private paintInsertion(zone: HTMLElement | null): void {
		this.insertionPreview?.remove();
		this.insertionPreview = null;
		if (!zone || zone.parentElement?.classList.contains('is-collapsed') || !this.options.position || !this.point)
			return;
		if (zone !== this.session?.parent && !this.options.position.crossColumn?.(this.session!.path)) return;
		const insertion = this.insertion(zone, this.point.clientY);
		const anchor =
			insertion &&
			Array.from(zone.children).find((item) => (item as HTMLElement).dataset.path === insertion.path);
		const rect = (anchor ?? zone).getBoundingClientRect();
		const top = insertion?.side === 'after' ? rect.bottom : rect.top;
		const preview = this.root.ownerDocument.createElement('div');
		preview.className = 'jira-kanban-insertion-preview';
		preview.setAttribute('aria-hidden', 'true');
		preview.style.left = rect.left + 'px';
		preview.style.top = top - 2 + 'px';
		preview.style.width = rect.width + 'px';
		this.root.ownerDocument.body.append(preview);
		this.insertionPreview = preview;
	}
	private clearTarget(): void {
		this.insertionPreview?.remove();
		this.insertionPreview = null;
		this.hovered?.classList.remove('is-drag-target');
		this.hovered = null;
		this.point = null;
	}
	private dropHit(event: Event | undefined, fallback: HTMLElement): Element {
		const point = event
			? 'changedTouches' in event
				? (event as TouchEvent).changedTouches[0]
				: (event as MouseEvent)
			: this.point;
		const document = this.root.ownerDocument;
		return point && typeof document.elementFromPoint === 'function'
			? (document.elementFromPoint(point.clientX, point.clientY) ?? document.documentElement)
			: event?.target instanceof Element
				? event.target
				: fallback;
	}
	private eventY(event: Event | undefined): number | undefined {
		if (!event) return undefined;
		const point = 'changedTouches' in event ? (event as TouchEvent).changedTouches[0] : (event as MouseEvent);
		return point && Number.isFinite(point.clientY) ? point.clientY : undefined;
	}
	finish(card: HTMLElement, zone: HTMLElement, hit: Element = zone, y?: number): void {
		const session = this.session;
		if (!session || session.card !== card) {
			if (this.cancelled?.card === card) {
				this.restore(this.cancelled);
				this.cancelled = null;
				card.click();
			}
			return;
		}
		// Sortable may not have reparented yet when a fast release beats its dragover
		// throttle. The actual pointer hit, not provisional DOM, selects the V2 column.
		const destination = this.options.wholeCard ? this.targetZone(hit) : zone;
		const allowed = !!destination && this.accept(destination, hit);
		const id = destination?.parentElement?.dataset.columnId;
		y ??= this.point?.clientY;
		const crossInsertion: DropInsertion | null =
			allowed && destination?.parentElement?.classList.contains('is-collapsed')
				? { atStart: true }
				: allowed &&
					  destination &&
					  destination !== session.parent &&
					  y !== undefined &&
					  this.options.position?.crossColumn?.(session.path)
					? this.insertion(destination, y)
					: null;
		let position: { path: string; side: 'before' | 'after' } | null = null;
		if (allowed && session.position && destination === session.parent) {
			if (y !== undefined) {
				position = this.insertion(session.parent, y);
			} else {
				const next = card.nextElementSibling?.matches('.jira-kanban-card')
					? (card.nextElementSibling as HTMLElement)
					: null;
				const previous = card.previousElementSibling?.matches('.jira-kanban-card')
					? (card.previousElementSibling as HTMLElement)
					: null;
				const anchor = next ?? previous;
				if (anchor?.dataset.path) position = { path: anchor.dataset.path, side: next ? 'before' : 'after' };
			}
			if (position) {
				const ordered = session.siblings.filter((path) => path !== session.path);
				const index = ordered.indexOf(position.path);
				ordered.splice(index + Number(position.side === 'after'), 0, session.path);
				if (JSON.stringify(ordered) === JSON.stringify(session.siblings)) position = null;
			}
		}
		this.restore(session);
		this.session = null;
		this.clearTarget();
		this.suppressUntil = Date.now() + 500;
		this.suppressedCard = session.card;
		suppressedCards.set(session.card, this.suppressUntil);
		// Sortable's fallback latch consumes the next click even when the browser omits
		// the release click. Drain it on the suppressed source, before another control is used.
		session.card.click();
		this.options.permissions([]);
		if (position && session.sourceColumn)
			this.options.position!.drop(
				session.path,
				session.sourceColumn,
				position.path,
				position.side,
				session.generation,
			);
		else if (allowed && id && destination !== session.parent) {
			if (crossInsertion) this.options.drop(session.path, id, session.generation, crossInsertion);
			else this.options.drop(session.path, id, session.generation);
		} else if (allowed && id && !session.position) this.options.drop(session.path, id, session.generation);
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
		this.clearTarget();
		this.suppressUntil = Date.now() + 500;
		this.suppressedCard = this.cancelled.card;
		suppressedCards.set(this.cancelled.card, this.suppressUntil);
		this.options.permissions([]);
		this.options.settled?.();
	}
	destroy(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.cancel();
		// Sortable.destroy() drops without an event and leaves its body-mounted fallback behind.
		// Capture only this adapter's ghost before destroy clears Sortable's global references.
		const ghost = this.instances.includes(Sortable.active!) ? Sortable.ghost : null;
		for (const instance of this.instances) instance.destroy();
		ghost?.remove();
		if (this.cancelled) this.restore(this.cancelled);
		this.cancelled = null;
		for (const remove of this.listeners) remove();
		this.instances = [];
		this.listeners = [];
	}
}
