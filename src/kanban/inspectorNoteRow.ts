import type { Component } from 'obsidian';
import type { CardSnapshot } from '../interfaces/kanban';

export interface InspectorNoteInfo {
	path: string;
	title: string;
	issueKey?: string;
	status?: string;
}

export function inspectorNoteInfo(path: string, card?: CardSnapshot): InspectorNoteInfo {
	const status = card?.status;
	return {
		path,
		title: card?.summary || path.split('/').pop()?.replace(/\.md$/, '') || path,
		issueKey: card?.issueKey,
		status:
			typeof status === 'string' || typeof status === 'number' || typeof status === 'boolean'
				? String(status).trim()
				: undefined,
	};
}

function inspectorButton(container: HTMLElement, owner: Component, open: () => void): HTMLButtonElement {
	const row = document.createElement('button');
	row.className = 'jira-kanban-inspector-note';
	row.type = 'button';
	owner.registerDomEvent(row, 'click', () => {
		if (!row.disabled) open();
	});
	owner.registerDomEvent(row, 'keydown', (event) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		event.stopPropagation();
		if (!event.repeat) row.click();
	});
	container.append(row);
	return row;
}
function rowText(row: HTMLElement, className: string, value: string): void {
	const span = document.createElement('span');
	span.className = className;
	span.textContent = value;
	row.append(span);
}
export function inspectorActionRow(
	container: HTMLElement,
	owner: Component,
	title: string,
	details: readonly string[],
	open: () => void,
	disabled = false,
): HTMLButtonElement {
	const row = inspectorButton(container, owner, open);
	row.disabled = disabled;
	rowText(row, 'jira-kanban-inspector-note-title', title);
	for (const detail of details) rowText(row, 'jira-kanban-inspector-note-detail', detail);
	return row;
}
export function inspectorNoteRow(
	container: HTMLElement,
	owner: Component,
	note: InspectorNoteInfo,
	details: readonly string[],
	open: () => void,
): HTMLButtonElement {
	const row = inspectorButton(container, owner, open);
	rowText(row, 'jira-kanban-inspector-note-title', note.title);
	rowText(row, 'jira-kanban-inspector-note-path', note.path);
	const metadata = [note.issueKey, note.status].filter(Boolean);
	if (metadata.length) rowText(row, 'jira-kanban-inspector-note-meta', metadata.join(' · '));
	for (const detail of details) rowText(row, 'jira-kanban-inspector-note-detail', detail);
	return row;
}
