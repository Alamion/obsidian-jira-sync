import { Component, setIcon } from 'obsidian';

let sequence = 0;
export function dragGrip(label: string): HTMLElement {
	const handle = document.createElement('span');
	handle.className = 'jira-kanban-layout-grip';
	handle.draggable = true;
	handle.tabIndex = 0;
	handle.setAttribute('role', 'button');
	handle.setAttribute('aria-label', label);
	setIcon(handle, 'grip-vertical');
	return handle;
}
export function dragImage(event: DragEvent, element: HTMLElement): () => void {
	const modal = element.closest<HTMLElement>('.modal');
	const previousHeight = modal?.style.getPropertyValue('height');
	const previousPriority = modal?.style.getPropertyPriority('height');
	if (modal) {
		modal.style.height = `${modal.getBoundingClientRect().height}px`;
		modal.classList.add('jira-editor-drag-lock');
	}
	const image = element.cloneNode(true) as HTMLElement;
	image.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
	image.removeAttribute('id');
	image.inert = true;
	image.setAttribute('aria-hidden', 'true');
	image.classList.add('jira-kanban-editor-drag-image');
	Object.assign(image.style, {
		position: 'fixed',
		left: '-10000px',
		top: '0',
		width: `${Math.min(element.getBoundingClientRect().width, 480)}px`,
	});
	document.body.append(image);
	event.dataTransfer?.setDragImage?.(image, 16, 16);
	return () => {
		image.remove();
		if (modal) {
			if (previousHeight) modal.style.setProperty('height', previousHeight, previousPriority);
			else modal.style.removeProperty('height');
			modal.classList.remove('jira-editor-drag-lock');
		}
	};
}

/** A scoped, draft-only reorder with a native following image and a real insertion gap. */
export function sortableEditor(
	owner: Component,
	root: HTMLElement,
	itemSelector: string,
	handleSelector: string,
	move: (id: string, before: string | null) => void,
): void {
	root.classList.add('jira-kanban-editor-root');
	const token = `jira-editor-${++sequence}`;
	let dragged: HTMLElement | null = null,
		cleanup: (() => void) | undefined;
	const placeholder = document.createElement('div');
	placeholder.className = 'jira-kanban-editor-placeholder';
	placeholder.setAttribute('aria-hidden', 'true');
	const clear = (): void => {
		dragged?.classList.remove('jira-kanban-editor-dragging');
		dragged = null;
		cleanup?.();
		cleanup = undefined;
		placeholder.remove();
	};
	owner.register(clear);
	owner.registerDomEvent(root, 'dragstart', (event) => {
		const handle = (event.target as Element).closest(handleSelector);
		if (!handle || !root.contains(handle) || !event.dataTransfer) return;
		const item = handle.closest<HTMLElement>(itemSelector);
		if (!item) return;
		event.stopPropagation();
		dragged = item;
		cleanup = dragImage(event, item);
		event.dataTransfer.setData('text/plain', token);
		event.dataTransfer.effectAllowed = 'move';
		placeholder.style.height = `${Math.min(item.getBoundingClientRect().height, 150)}px`;
		item.classList.add('jira-kanban-editor-dragging');
	});
	owner.registerDomEvent(root, 'dragover', (event) => {
		if (!dragged) return;
		event.preventDefault();
		event.stopPropagation();
		if (placeholder.isConnected) {
			const gap = placeholder.getBoundingClientRect();
			if (event.clientY >= gap.top && event.clientY <= gap.bottom) return;
		}
		placeholder.remove();
		const items = Array.from(root.querySelectorAll<HTMLElement>(itemSelector)).filter((item) => item !== dragged);
		const before = items.find(
			(item) => event.clientY < item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2,
		);
		if (before) before.before(placeholder);
		else dragged.parentElement?.append(placeholder);
	});
	owner.registerDomEvent(root, 'drop', (event) => {
		if (!dragged || event.dataTransfer?.getData('text/plain') !== token) return;
		event.preventDefault();
		event.stopPropagation();
		if (!placeholder.isConnected) {
			clear();
			return;
		}
		const id = dragged.dataset.sortId!;
		const before = placeholder.isConnected
			? (placeholder.nextElementSibling?.closest<HTMLElement>(itemSelector)?.dataset.sortId ?? null)
			: null;
		clear();
		move(id, before);
	});
	owner.registerDomEvent(root, 'dragend', clear);
	owner.registerDomEvent(root, 'keydown', (event) => {
		if (!['ArrowUp', 'ArrowDown'].includes(event.key) || !(event.target as Element).matches(handleSelector)) return;
		const item = (event.target as Element).closest<HTMLElement>(itemSelector);
		if (!item) return;
		event.preventDefault();
		event.stopPropagation();
		const items = Array.from(root.querySelectorAll<HTMLElement>(itemSelector)),
			index = items.indexOf(item);
		const target = event.key === 'ArrowUp' ? index - 1 : index + 1;
		if (target < 0 || target >= items.length) return;
		const focusOwner = root.closest('.jira-kanban-column-editor-v2, .jira-kanban-layout-editor') ?? root;
		move(
			item.dataset.sortId!,
			event.key === 'ArrowUp' ? items[target].dataset.sortId! : (items[target + 1]?.dataset.sortId ?? null),
		);
		Array.from(focusOwner.querySelectorAll<HTMLElement>(itemSelector))
			.find((element) => element.dataset.sortId === item.dataset.sortId)
			?.querySelector<HTMLElement>(handleSelector)
			?.focus();
	});
}

export function reorderById<T>(items: T[], id: string, before: string | null, key: (item: T) => string): void {
	if (id === before) return;
	const index = items.findIndex((item) => key(item) === id);
	if (index < 0 || (before !== null && !items.some((item) => key(item) === before))) return;
	const [item] = items.splice(index, 1);
	items.splice(before === null ? items.length : items.findIndex((item) => key(item) === before), 0, item);
}
