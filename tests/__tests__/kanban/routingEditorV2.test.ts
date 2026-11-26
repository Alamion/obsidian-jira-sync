import { Component } from 'obsidian';
import { describe, expect, it, vi } from 'vitest';
import { RoutingEditor } from '../../../src/kanban/settings/RoutingEditor';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { scalarId } from '../../../src/kanban/boardConfig';
import type { RoutingMetadataV2 } from '../../../src/kanban/settings/routingDraft';
import type { CardSnapshot } from '../../../src/interfaces/kanban';

vi.mock('../../../src/localization/translator', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));
vi.mock('obsidian', async (original) => {
	const base = await original<typeof import('obsidian')>();
	type NativeSetting = import('obsidian').Setting;
	class Setting extends base.Setting {
		private control(tag: 'input' | 'select' | 'button') {
			const element = document.createElement(tag);
			this.controlEl.append(element);
			const control = {
				inputEl: element,
				selectEl: element,
				buttonEl: element,
				extraSettingsEl: element,
				setValue: (value: string) => {
					element.value = value;
					return control;
				},
				setPlaceholder: (value: string) => {
					element.setAttribute('placeholder', value);
					return control;
				},
				setButtonText: (value: string) => {
					element.textContent = value;
					return control;
				},
				setDisabled: (value: boolean) => {
					element.disabled = value;
					return control;
				},
				setTooltip: (value: string) => {
					element.title = value;
					return control;
				},
				setIcon: (value: string) => {
					element.dataset.icon = value;
					return control;
				},
				addOption: (value: string, label: string) => {
					const option = document.createElement('option');
					option.value = value;
					option.textContent = label;
					element.append(option);
					return control;
				},
				onChange: (callback: (value: string) => void) => {
					element.addEventListener(tag === 'select' ? 'change' : 'input', () => callback(element.value));
					return control;
				},
				onClick: (callback: () => void) => {
					element.addEventListener('click', callback);
					return control;
				},
			};
			return control;
		}
		addText(callback: Parameters<NativeSetting['addText']>[0]): this {
			callback(this.control('input') as never);
			return this;
		}
		addSearch(callback: Parameters<NativeSetting['addSearch']>[0]): this {
			callback(this.control('input') as never);
			return this;
		}
		addDropdown(callback: Parameters<NativeSetting['addDropdown']>[0]): this {
			callback(this.control('select') as never);
			return this;
		}
		addButton(callback: Parameters<NativeSetting['addButton']>[0]): this {
			callback(this.control('button') as never);
			return this;
		}
		addExtraButton(callback: Parameters<NativeSetting['addExtraButton']>[0]): this {
			callback(this.control('button') as never);
			return this;
		}
	}
	return { ...base, Setting };
});
const change = (root: HTMLElement, selector: string, value: string): void => {
	const input = root.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
	input.value = value;
	input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
};
const click = (root: HTMLElement, selector: string): void => root.querySelector<HTMLElement>(selector)!.click();
function fixture(read?: (path: string, ctime: number, account: string) => Promise<RoutingMetadataV2>) {
	const saved = emptyBoardConfigV2();
	saved.viewId = 'editor';
	saved.mode = 'jira';
	saved.columnsByProperty[saved.jira.fields.status] = [
		{ id: 'done', label: 'Finished', representedValues: ['Done'], collapsed: false },
	];
	const draft = structuredClone(saved);
	const owner = new Component();
	owner.load();
	const cards = [
		{
			filePath: 'a.md',
			fileCtime: 100,
			issueKey: 'A-1',
			summary: 'Task A',
			status: 'Done',
			issueRef: { connectionId: 'a', issueKey: 'A-1', filePath: 'a.md' },
		},
	] as CardSnapshot[];
	const editor = owner.addChild(
		new RoutingEditor(draft, {
			cards,
			connections: [
				{ connectionId: 'a', name: 'Account A' },
				{ connectionId: 'b', name: 'Account B' },
			],
			read,
		}),
	);
	document.body.append(editor.el);
	const selectAccount = (id: string) => change(editor.el, '[data-routing-account]', id);
	const expand = (id: string) => {
		const selector = `[data-routing-section="${id}"] > .jira-collapsible-header`;
		if (editor.el.querySelector(selector)?.getAttribute('aria-expanded') === 'false') click(editor.el, selector);
		if (id === 'rules') expand('add-rule');
	};
	const bind = () => {
		expand('bindings');
		expand('add-binding');
		change(editor.el, '[data-routing-value]', scalarId('Done'));
		change(editor.el, '[data-routing-field="status-id"]', '4');
		click(editor.el, '[data-action="add-status-binding"]');
	};
	return { saved, draft, editor, owner, selectAccount, expand, bind };
}
describe('shared native routing form', () => {
	it('explains missing status columns and disables adding a rule until they exist', () => {
		const h = fixture();
		h.draft.columnsByProperty[h.draft.jira.fields.status] = [];
		h.selectAccount('a');
		h.expand('rules');
		expect(h.editor.el.textContent).toContain('no-columns');
		expect((h.editor.el.querySelector('[data-action="add-routing-rule"]') as HTMLButtonElement).disabled).toBe(
			true,
		);
		h.owner.unload();
	});
	it('retains a column shortcut through the explicit account selection step', () => {
		const h = fixture();
		h.editor.focusColumn('done');
		h.selectAccount('a');
		expect((h.editor.el.querySelector('[data-routing-column]') as HTMLSelectElement).value).toBe('done');
		h.owner.unload();
	});
	it('uses explicit account scope and edits only the session draft', () => {
		const h = fixture();
		expect(h.editor.el.querySelector('[data-action="add-status-binding"]')).toBeNull();
		h.selectAccount('a');
		h.bind();
		expect(h.draft.jira.statusBindings).toEqual([{ connectionId: 'a', localValue: 'Done', statusId: '4' }]);
		h.expand('rules');
		change(h.editor.el, '[data-routing-column]', 'done');
		change(h.editor.el, '[data-routing-field="destination-id"]', '4');
		click(h.editor.el, '[data-action="add-routing-rule"]');
		expect(h.draft.jira.routing).toEqual([{ connectionId: 'a', columnId: 'done', statusId: '4' }]);
		expect(h.saved.jira.statusBindings).toEqual([]);
		expect(h.saved.jira.routing).toEqual([]);
		expect(h.editor.valid).toBe(true);
		h.owner.unload();
		expect(h.saved.jira.routing).toEqual([]);
	});
	it('rejects a duplicate rule, but permits an exact type alongside the general rule', () => {
		const h = fixture();
		h.selectAccount('a');
		h.bind();
		h.expand('rules');
		change(h.editor.el, '[data-routing-column]', 'done');
		change(h.editor.el, '[data-routing-field="destination-id"]', '4');
		click(h.editor.el, '[data-action="add-routing-rule"]');
		change(h.editor.el, '[data-routing-field="destination-id"]', '4');
		click(h.editor.el, '[data-action="add-routing-rule"]');
		expect(h.draft.jira.routing).toHaveLength(1);
		expect(h.editor.el.textContent).toContain('duplicate-rule');
		change(h.editor.el, '[data-routing-field="issue-type-id"]', 'bug');
		click(h.editor.el, '[data-action="add-routing-rule"]');
		expect(h.draft.jira.routing).toHaveLength(2);
		h.owner.unload();
	});
	it('invalidates routing when a binding is removed and revalidates after column edits', () => {
		const h = fixture();
		h.selectAccount('a');
		h.bind();
		h.draft.jira.routing.push({ connectionId: 'a', columnId: 'done', statusId: '4' });
		h.editor.refresh();
		h.draft.columnsByProperty[h.draft.jira.fields.status][0].representedValues = ['Review'];
		h.editor.refresh();
		expect(h.editor.valid).toBe(false);
		expect(h.editor.el.textContent).toContain('unbound-target');
		h.draft.columnsByProperty[h.draft.jira.fields.status][0].representedValues = ['Done'];
		h.editor.refresh();
		expect(h.editor.valid).toBe(true);
		h.owner.unload();
	});
	it('does not permit detached old-account controls to add bindings under the new account', () => {
		const h = fixture();
		h.selectAccount('a');
		h.expand('bindings');
		h.expand('add-binding');
		change(h.editor.el, '[data-routing-value]', scalarId('Done'));
		change(h.editor.el, '[data-routing-field="status-id"]', '4');
		const stale = h.editor.el.querySelector<HTMLElement>('[data-action="add-status-binding"]')!;
		h.selectAccount('b');
		stale.click();
		expect(h.draft.jira.statusBindings).toEqual([]);
		h.owner.unload();
	});
	it('searches observed local choices without resetting a selected value', () => {
		const h = fixture();
		h.selectAccount('a');
		h.expand('bindings');
		h.expand('add-binding');
		change(h.editor.el, '[data-routing-value]', scalarId('Done'));
		change(h.editor.el, '[data-routing-search]', 'not-a-status');
		expect((h.editor.el.querySelector('[data-routing-value]') as HTMLSelectElement).value).toBe(scalarId('Done'));
		h.owner.unload();
	});
	it('makes metadata lookup explicit and discards responses after account changes', async () => {
		let resolve!: (value: RoutingMetadataV2) => void;
		const read = vi.fn(
			() =>
				new Promise<RoutingMetadataV2>((done) => {
					resolve = done;
				}),
		);
		const h = fixture(read);
		h.selectAccount('a');
		expect(read).not.toHaveBeenCalled();
		click(h.editor.el, '[data-action="load-routing-metadata"]');
		expect(read).toHaveBeenCalledWith('a.md', 100, 'a');
		h.selectAccount('b');
		resolve({
			connectionId: 'a',
			path: 'a.md',
			issueKey: 'A-1',
			statuses: [{ id: '4', name: 'Done' }],
			transitions: [],
		});
		await Promise.resolve();
		await Promise.resolve();
		expect(h.editor.el.querySelectorAll('datalist option')).toHaveLength(0);
		expect(h.draft.jira.statusBindings).toEqual([]);
		h.owner.unload();
	});
	it('retains only canonical metadata suggestions without changing the draft', async () => {
		const read = vi.fn(async () => ({
			connectionId: 'a',
			path: 'a.md',
			issueKey: 'A-1',
			statuses: [{ id: '4', name: 'Done' }],
			transitions: [{ id: 'finish', name: 'Finish', statusId: '4' }],
			issueType: { id: 'bug', name: 'Bug' },
		}));
		const h = fixture(read);
		h.selectAccount('a');
		const before = JSON.stringify(h.draft);
		click(h.editor.el, '[data-action="load-routing-metadata"]');
		await Promise.resolve();
		await Promise.resolve();
		expect(
			[...h.editor.el.querySelectorAll<HTMLOptionElement>('datalist option')].map((option) => option.value),
		).toEqual(['4', 'finish', 'bug']);
		expect(JSON.stringify(h.draft)).toBe(before);
		h.owner.unload();
	});
	it('discards a late metadata response after the settings owner is unloaded', async () => {
		let resolve!: (value: RoutingMetadataV2) => void;
		const h = fixture(
			() =>
				new Promise((done) => {
					resolve = done;
				}),
		);
		h.selectAccount('a');
		const before = JSON.stringify(h.draft);
		click(h.editor.el, '[data-action="load-routing-metadata"]');
		h.owner.unload();
		resolve({
			connectionId: 'a',
			path: 'a.md',
			issueKey: 'A-1',
			statuses: [{ id: '4', name: 'Done' }],
			transitions: [],
		});
		await Promise.resolve();
		await Promise.resolve();
		expect(JSON.stringify(h.draft)).toBe(before);
		expect(h.editor.el.isConnected).toBe(false);
	});
	it('invalidates previous hints before a refresh that fails, while preserving the draft', async () => {
		const read = vi.fn(
			async (): Promise<RoutingMetadataV2> => ({
				connectionId: 'a',
				path: 'a.md',
				issueKey: 'A-1',
				statuses: [{ id: '4', name: 'Done' }],
				transitions: [],
			}),
		);
		const h = fixture(read);
		h.selectAccount('a');
		click(h.editor.el, '[data-action="load-routing-metadata"]');
		await Promise.resolve();
		await Promise.resolve();
		expect(h.editor.el.querySelectorAll('datalist option')).toHaveLength(1);
		const before = JSON.stringify(h.draft);
		read.mockImplementationOnce(async () => {
			throw new Error('changed account');
		});
		click(h.editor.el, '[data-action="load-routing-metadata"]');
		await Promise.resolve();
		await Promise.resolve();
		expect(h.editor.el.querySelectorAll('datalist option')).toHaveLength(0);
		expect(h.editor.el.textContent).toContain('metadata-failed');
		expect(JSON.stringify(h.draft)).toBe(before);
		h.owner.unload();
	});
});
