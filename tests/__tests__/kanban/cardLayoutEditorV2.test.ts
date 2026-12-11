import { describe, expect, it, vi } from 'vitest';
import { CardLayoutEditor } from '../../../src/kanban/settings/CardLayoutEditor';
import type { CardLayoutV2 } from '../../../src/interfaces/kanban';
import { fixture } from './cardFixtures';
import { StringValue } from '../../__mocks__/obsidian';
import { dragImage } from '../../../src/kanban/settings/editorDrag';

vi.mock('../../../src/localization/translator', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));
function setup() {
	const h = fixture({ status: new StringValue('Review'), assignee: new StringValue('Alice') });
	const layout: CardLayoutV2 = {
		titleProperty: null,
		blocks: ['assignee', 'status'].map((id) => ({
			id,
			kind: 'text',
			property: `note.${id}`,
			showLabel: true,
			empty: 'omit',
		})),
		rows: [{ id: 'people', blockIds: ['assignee', 'status'] }],
	};
	const changed = vi.fn(),
		editor = new CardLayoutEditor(h.app, {
			value: layout,
			properties: ['note.status', 'note.assignee'],
			sample: h.card,
			onChange: changed,
		});
	editor.load();
	document.body.append(editor.el);
	return { ...h, editor, layout, changed };
}
describe('draft-only native layout editor', () => {
	it.each(['', '240px'])('restores the modal height %s after temporary drag locking', (height) => {
		const modal = document.createElement('div');
		modal.className = 'modal';
		const row = document.createElement('div');
		modal.append(row);
		document.body.append(modal);
		if (height) modal.style.setProperty('height', height, 'important');
		const cleanup = dragImage({} as DragEvent, row);
		cleanup();
		expect(modal.style.getPropertyValue('height')).toBe(height);
		expect(modal.style.getPropertyPriority('height')).toBe(height ? 'important' : '');
		expect(modal.classList.contains('jira-editor-drag-lock')).toBe(false);
		modal.remove();
	});
	it('exposes focusable row and preview regions without moving outer actions into the row list', () => {
		const h = setup();
		const rows = h.editor.el.querySelector<HTMLElement>('.jira-kanban-layout-rows')!;
		expect(rows.tabIndex).toBe(0);
		expect(rows.getAttribute('role')).toBe('region');
		expect(rows.getAttribute('aria-label')).toBe('v2.layout.title');
		expect(rows.querySelectorAll('[data-layout-cell]')).toHaveLength(2);
		expect(rows.contains(h.editor.el.querySelector('[data-action="add-layout-field"]'))).toBe(false);
		const preview = h.editor.el.querySelector<HTMLElement>('.jira-kanban-layout-preview')!;
		expect(preview.tabIndex).toBe(0);
		expect(preview.getAttribute('aria-label')).toBe('v2.layout.preview');
		rows.focus();
		preview.focus();
		expect(h.changed).not.toHaveBeenCalled();
		h.editor.unload();
	});
	it('shows the normal note menu chrome while keeping the preview inert and non-writing', () => {
		const h = setup();
		const preview = h.editor.el.querySelector<HTMLElement>('.jira-kanban-layout-preview .jira-kanban-card')!;
		expect(preview.querySelector('[data-action="note-menu"]')).not.toBeNull();
		expect(preview.inert).toBe(true);
		preview.querySelector<HTMLButtonElement>('[data-action="note-menu"]')!.click();
		expect(h.changed).not.toHaveBeenCalled();
		h.editor.unload();
	});
	it('reorders whole rows with an owned row grip independently of field drags', () => {
		const h = setup(),
			input = h.editor.el.querySelector<HTMLInputElement>('[data-action="layout-new-property"]')!;
		input.value = 'note.priority';
		h.editor.el.querySelector<HTMLButtonElement>('[data-action="add-layout-field"]')!.click();
		const rows = [...h.editor.el.querySelectorAll<HTMLElement>('[data-row-sort]')];
		rows[0].getBoundingClientRect = () => ({
			top: 100,
			height: 60,
			width: 200,
			left: 0,
			right: 200,
			bottom: 160,
			x: 0,
			y: 100,
			toJSON: () => ({}),
		});
		const store = new Map<string, string>(),
			transfer = {
				setData: (key: string, value: string) => store.set(key, value),
				getData: (key: string) => store.get(key) ?? '',
				effectAllowed: '',
			};
		const event = (type: string): Event => {
			const event = new Event(type, { bubbles: true, cancelable: true });
			Object.defineProperty(event, 'dataTransfer', { value: transfer });
			Object.defineProperty(event, 'clientY', { value: 110 });
			return event;
		};
		rows[1].querySelector<HTMLElement>('[data-row-grip]')!.dispatchEvent(event('dragstart'));
		rows[0].dispatchEvent(event('dragover'));
		rows[0].dispatchEvent(event('drop'));
		expect(h.changed.mock.lastCall![0].rows[0].id).toBe(rows[1].dataset.rowSort);
		h.editor.unload();
	});
	it('accepts only an editor-owned drag token and clears it after a drop', () => {
		const h = setup(),
			store = new Map<string, string>(),
			transfer = {
				setData: (type: string, value: string) => store.set(type, value),
				getData: (type: string) => store.get(type) ?? '',
				effectAllowed: '',
			};
		const event = (type: string): Event => {
			const event = new Event(type, { bubbles: true, cancelable: true });
			Object.defineProperty(event, 'dataTransfer', { value: transfer });
			return event;
		};
		const target = h.editor.el.querySelector<HTMLElement>('.jira-kanban-layout-new-row')!;
		target.dispatchEvent(event('drop'));
		expect(h.changed).not.toHaveBeenCalled();
		h.editor.el.querySelector<HTMLElement>('[data-layout-handle="status"]')!.dispatchEvent(event('dragstart'));
		target.dispatchEvent(event('dragover'));
		expect(target.classList.contains('is-layout-drop')).toBe(true);
		target.dispatchEvent(event('drop'));
		expect(h.changed.mock.lastCall![0].rows.map((row: { blockIds: string[] }) => row.blockIds)).toEqual([
			['assignee'],
			['status'],
		]);
		const count = h.changed.mock.calls.length;
		h.editor.el.querySelector<HTMLElement>('.jira-kanban-layout-new-row')!.dispatchEvent(event('drop'));
		expect(h.changed).toHaveBeenCalledTimes(count);
		h.editor.unload();
	});
	it('independently hides and restores a cell without changing its saved row or the input layout', () => {
		const h = setup(),
			before = JSON.stringify(h.layout);
		const toggle = h.editor.el.querySelector<HTMLInputElement>('[data-layout-toggle="assignee"]')!;
		toggle.click();
		expect(h.editor.el.querySelectorAll('.jira-kanban-layout-preview [data-block-id]')).toHaveLength(1);
		expect(h.changed.mock.lastCall![0].rows[0].blockIds).toEqual(['assignee', 'status']);
		expect(JSON.stringify(h.layout)).toBe(before);
		expect(h.changed.mock.lastCall![0].blocks[0].visible).toBe(false);
		h.editor.el.querySelector<HTMLInputElement>('[data-layout-toggle="assignee"]')!.click();
		expect(h.editor.el.querySelectorAll('.jira-kanban-layout-preview [data-block-id]')).toHaveLength(2);
		h.editor.unload();
		expect(document.body.contains(h.editor.el)).toBe(false);
	});
	it('keeps visibility inside field settings, removes the placement menu and preserves inert preview', () => {
		const h = setup();
		expect(h.editor.el.querySelector('.jira-kanban-layout-keyboard')).toBeNull();
		expect(h.editor.el.querySelector('[data-layout-toggle="status"]')!.closest('details')).not.toBeNull();
		expect(h.editor.el.querySelector<HTMLElement>('.jira-kanban-layout-preview .jira-kanban-card')!.inert).toBe(
			true,
		);
		expect(h.editor.el.querySelector('[data-action="move-to"]')).toBeNull();
		h.editor.unload();
	});
	it('updates custom names on blur/Enter, falls back to property and supports horizontal labels', () => {
		const h = setup(),
			cell = h.editor.el.querySelector<HTMLElement>('[data-layout-cell="status"]')!,
			label = cell.querySelector<HTMLInputElement>('input[aria-label="v2.layout.field-label"]')!;
		label.value = 'Custom';
		label.dispatchEvent(new Event('input'));
		label.dispatchEvent(new Event('blur'));
		expect(cell.querySelector('.jira-kanban-editor-field-name')!.textContent).toBe('Custom');
		label.value = '  ';
		label.dispatchEvent(new Event('input'));
		label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
		expect(cell.querySelector('.jira-kanban-editor-field-name')!.textContent).toBe('status');
		const property = cell.querySelector<HTMLInputElement>('input[aria-label="v2.layout.field-property"]')!;
		property.value = 'note.assignee';
		property.dispatchEvent(new Event('change'));
		expect(cell.querySelector('.jira-kanban-editor-field-name')!.textContent).toBe('assignee');
		const horizontal = [...cell.querySelectorAll('label')]
			.find((el) => el.textContent === 'v2.layout.horizontal')!
			.querySelector('input')!;
		horizontal.click();
		expect(h.changed.mock.lastCall![0].blocks[1].horizontal).toBe(true);
		expect(
			h.editor.el
				.querySelector('.jira-kanban-layout-preview [data-block-id="status"]')!
				.classList.contains('is-horizontal'),
		).toBe(true);
		h.editor.unload();
	});
});
