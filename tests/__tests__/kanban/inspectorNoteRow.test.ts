import { Component } from 'obsidian';
import { describe, expect, it, vi } from 'vitest';
import { inspectorActionRow, inspectorNoteInfo, inspectorNoteRow } from '../../../src/kanban/inspectorNoteRow';
import type { CardSnapshot } from '../../../src/interfaces/kanban';

describe('shared inspector note rows', () => {
	it('reuses whole-row keyboard activation for destination choices without inventing note metadata', () => {
		const owner = new Component();
		owner.load();
		const action = vi.fn(),
			root = document.createElement('div');
		const row = inspectorActionRow(root, owner, 'Done', [], action);
		expect(row.querySelector('.jira-kanban-inspector-note-path')).toBeNull();
		row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		expect(action).toHaveBeenCalledOnce();
		owner.unload();
		row.click();
		expect(action).toHaveBeenCalledOnce();
	});
	it('keeps blocked reasons readable while disabled destination choices cannot activate', () => {
		const owner = new Component();
		owner.load();
		const action = vi.fn(),
			row = inspectorActionRow(
				document.createElement('div'),
				owner,
				'Mixed',
				['Only one scalar is writable'],
				action,
				true,
			);
		expect(row.disabled).toBe(true);
		expect(row.textContent).toContain('Only one scalar');
		row.click();
		row.dispatchEvent(new Event('click'));
		row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
		expect(action).not.toHaveBeenCalled();
		owner.unload();
	});
	it('shows only the captured title, path, key and scalar local status', () => {
		const card = { summary: 'Review proposal', issueKey: 'EX-12', status: 'In progress' } as CardSnapshot;
		expect(inspectorNoteInfo('Notes/proposal.md', card)).toEqual({
			path: 'Notes/proposal.md',
			title: 'Review proposal',
			issueKey: 'EX-12',
			status: 'In progress',
		});
		expect(inspectorNoteInfo('Notes/proposal.md').title).toBe('proposal');
		expect(inspectorNoteInfo('Notes/proposal.md', { ...card, status: ['A', 'B'] }).status).toBeUndefined();
	});

	it('renders a single native button, inert text metadata and owned activation', () => {
		const owner = new Component();
		owner.load();
		const open = vi.fn(),
			container = document.createElement('div');
		const row = inspectorNoteRow(
			container,
			owner,
			{
				path: 'Notes/proposal.md',
				title: '<img src=x onerror=alert(1)>',
				issueKey: 'EX-12',
				status: 'Review',
			},
			['Binding changed'],
			open,
		);
		expect(row.tagName).toBe('BUTTON');
		expect(row.type).toBe('button');
		expect(row.querySelectorAll('button,img,a').length).toBe(0);
		expect(row.textContent).toContain('EX-12 · Review');
		expect(row.textContent).toContain('Binding changed');
		row.querySelector<HTMLElement>('.jira-kanban-inspector-note-path')!.click();
		expect(open).toHaveBeenCalledOnce();
		row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
		expect(open).toHaveBeenCalledTimes(3);
		owner.unload();
		row.click();
		expect(open).toHaveBeenCalledTimes(3);
	});
});
