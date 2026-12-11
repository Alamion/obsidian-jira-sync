import type { Modal } from 'obsidian';

/** Shared bounded native modal: only the results region scrolls. */
export function inspectorLayout(
	modal: Modal,
	options: { wide?: boolean } = {},
): {
	controls: HTMLDivElement;
	list: HTMLDivElement;
	footer: HTMLDivElement;
} {
	modal.modalEl.classList.add('jira-kanban-inspector-modal');
	if (options.wide) modal.modalEl.classList.add('is-wide');
	modal.contentEl.classList.add('jira-kanban-inspector');
	const controls = modal.contentEl.createDiv('jira-kanban-inspector-controls');
	const list = modal.contentEl.createDiv('jira-kanban-inspector-list');
	const footer = modal.contentEl.createDiv('jira-kanban-inspector-footer');
	return { controls, list, footer };
}
