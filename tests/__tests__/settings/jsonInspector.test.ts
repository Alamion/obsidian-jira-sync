import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ButtonComponent, Scope, Setting, type App } from 'obsidian';
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { foldEffect, foldedRanges } from '@codemirror/language';
import { SearchQuery, findNext, getSearchQuery, openSearchPanel, setSearchQuery } from '@codemirror/search';
import { JsonInspector } from '../../../src/settings/inspection/JsonInspector';
import { JsonInspectorModal } from '../../../src/settings/inspection/JsonInspectorModal';

const inspectors: JsonInspector[] = [];
beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(Setting.prototype, 'addButton').mockImplementation(function (callback) {
		callback(new ButtonComponent(this.controlEl));
		return this;
	});
	vi.spyOn(Setting.prototype, 'addText').mockImplementation(function (callback) {
		const inputEl = document.createElement('input');
		this.controlEl.append(inputEl);
		const text = {
			inputEl,
			setValue(value: string) { inputEl.value = value; return text; },
			setPlaceholder(value: string) { inputEl.placeholder = value; return text; },
			onChange(fn: (value: string) => void) { inputEl.addEventListener('input', () => fn(inputEl.value)); return text; },
		};
		callback(text as never);
		return this;
	});
	for (const [key, fn] of Object.entries({
		createEl(this: HTMLElement, tag: string, options: { cls?: string; text?: string } = {}) {
			const child = document.createElement(tag);
			child.className = options.cls ?? '';
			child.textContent = options.text ?? '';
			this.append(child);
			return child;
		},
		createDiv(this: HTMLElement, cls: string) { return this.createEl('div', { cls }); },
		setText(this: HTMLElement, text: string) { this.textContent = text; },
		empty(this: HTMLElement) { this.replaceChildren(); },
	})) {
		const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key);
		Object.defineProperty(HTMLElement.prototype, key, { value: fn, configurable: true });
		cleanup.push(() => {
			if (original) Object.defineProperty(HTMLElement.prototype, key, original);
			else Reflect.deleteProperty(HTMLElement.prototype, key);
		});
	}
});
const cleanup: Array<() => void> = [];
afterEach(() => {
	inspectors.splice(0).forEach((inspector) => inspector.destroy());
	cleanup.splice(0).reverse().forEach((fn) => fn());
	document.body.replaceChildren();
	vi.restoreAllMocks();
	vi.useRealTimers();
});
function fixture(value: unknown) {
	const inspector = new JsonInspector(document.body);
	inspectors.push(inspector);
	inspector.setValue(value);
	return inspector;
}
describe('shared readonly JSON document', () => {
	it('uses keyboard-accessible labelled icon actions for Find and full copy', () => {
		fixture({ value: 1 });
		for (const [action, label] of [['find', 'Find'], ['copy', 'Copy full JSON']]) {
			const button = document.querySelector<HTMLElement>(`[data-json="${action}"]`)!;
			expect(button.textContent).toBe('');
			expect(button.getAttribute('aria-label')).toBe(label);
			expect(button.tabIndex).toBe(0);
			expect(button.getAttribute('role')).toBe('button');
		}
		document.querySelector<HTMLElement>('[data-json="find"]')!.dispatchEvent(
			new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }),
		);
		expect(document.querySelector('[data-json="query"]')).not.toBeNull();
	});

	it('rehosts one view without losing search/folds and closes its owned expansion on clear/destroy', () => {
		vi.spyOn(JsonInspectorModal.prototype, 'open').mockImplementation(function () {
			Object.assign(this, { modalEl: document.createElement('div'), setTitle: vi.fn() });
			this.modalEl.append(this.contentEl);
			document.body.append(this.modalEl);
			this.onOpen();
		});
		vi.spyOn(JsonInspectorModal.prototype, 'close').mockImplementation(function () {
			this.onClose();
			this.modalEl.remove();
		});
		const app = { scope: new Scope(), keymap: { pushScope: vi.fn(), popScope: vi.fn() } } as unknown as App;
		const inspector = new JsonInspector(document.body, app);
		inspectors.push(inspector);
		inspector.setValue({ nested: { value: 'needle' } });
		openSearchPanel(inspector.view);
		inspector.view.dispatch({ effects: [
			foldEffect.of({ from: 1, to: inspector.view.state.doc.length - 1 }),
			setSearchQuery.of(new SearchQuery({ search: 'needle', literal: true })),
		] });
		const view = inspector.view, state = view.state;
		const expand = document.querySelector<HTMLElement>('[data-json="expand"]')!;
		expand.click();
		expect(document.querySelector('.jira-json-expanded .cm-editor')).toBe(view.dom);
		expect(document.querySelectorAll('.cm-editor')).toHaveLength(1);
		expect(view.state).toBe(state);
		expect(expand.getAttribute('aria-expanded')).toBe('true');
		expand.click();
		expect(document.querySelector('.jira-json-expanded')).toBeNull();
		expect(view.state).toBe(state);
		expect(getSearchQuery(view.state).search).toBe('needle');
		expect(foldedRanges(view.state).size).toBe(1);
		expect(document.activeElement).toBe(expand);
		expand.click();
		inspector.clear();
		expect(document.querySelector('.jira-json-expanded')).toBeNull();
		inspector.setValue({ fresh: true });
		expand.click();
		inspector.destroy();
		expect(document.querySelector('.jira-json-expanded')).toBeNull();
		expect(document.querySelector('.cm-editor')).toBeNull();
	});

	it('treats metacharacters and Unicode as literal text through the native cursor', () => {
		const text = EditorState.create({ doc: 'prefix .* [a](b)+? $^ {x} \\\\ end\nРусский текст' }).doc;
		for (const value of ['.*', '[a](b)+?', '$^', '{x}', '\\\\', 'Русский текст', 'end\nРусский']) {
			const cursor = new SearchQuery({ search: value, literal: true }).getCursor(text);
			const match = cursor.next();
			expect(match.done, value).toBe(false);
			expect(text.sliceString(match.value.from, match.value.to)).toBe(value);
		}
	});
	it('never interprets selected source text as a regex when opening Find', () => {
		const text = 'literal (a+)+$ suffix';
		const inspector = fixture(text);
		const from = inspector.view.state.doc.toString().indexOf('(a+)+$');
		inspector.view.dispatch({ selection: { anchor: from, head: from + 6 } });
		inspector.view.contentDOM.focus();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true }));
		const query = getSearchQuery(inspector.view.state);
		expect(query.regexp).toBe(false);
		const match = query.getCursor(inspector.view.state.doc).next();
		expect(match.done).toBe(false);
		expect(inspector.view.state.sliceDoc(match.value.from, match.value.to)).toBe('(a+)+$');
	});
	it('pushes a native search scope only during local focus and releases it on close/destroy', () => {
		const keymap = { pushScope: vi.fn(), popScope: vi.fn() };
		const app = { scope: new Scope(), keymap } as unknown as App;
		const inspector = new JsonInspector(document.body, app);
		inspectors.push(inspector);
		inspector.setValue({ key: 'value' });
		openSearchPanel(inspector.view);
		expect(keymap.pushScope).toHaveBeenCalledOnce();
		inspector.closeSearch();
		expect(keymap.popScope).toHaveBeenCalledOnce();
		openSearchPanel(inspector.view);
		expect(keymap.pushScope).toHaveBeenCalledTimes(2);
		inspector.destroy();
		expect(keymap.popScope).toHaveBeenCalledTimes(2);
	});
	it('captures Find/Escape before host handlers only while focus belongs to this inspector', () => {
		const inspector = fixture({ key: 'value' });
		const outside = document.createElement('input');
		document.body.append(outside);
		outside.focus();
		const findOutside = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true, bubbles: true });
		window.dispatchEvent(findOutside);
		expect(findOutside.defaultPrevented).toBe(false);
		expect(document.querySelector('[data-json="query"]')).toBeNull();
		inspector.view.contentDOM.focus();
		const findInside = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true, bubbles: true });
		window.dispatchEvent(findInside);
		expect(findInside.defaultPrevented).toBe(true);
		document.querySelector<HTMLInputElement>('[data-json="query"]')!.focus();
		const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
		window.dispatchEvent(escape);
		expect(escape.defaultPrevented).toBe(true);
		expect(document.querySelector('[data-json="query"]')).toBeNull();
		expect(document.querySelector('.cm-editor')).not.toBeNull();
	});
	it('retains the complete canonical document and native readonly facets', () => {
		const value = { nested: { flag: false, zero: 0, missing: null }, text: '<img src=x>' };
		const inspector = fixture(value);
		expect(inspector.view.state.doc.toString()).toBe(JSON.stringify(value, null, 2));
		expect(inspector.view.state.facet(EditorState.readOnly)).toBe(true);
		expect(inspector.view.state.facet(EditorView.editable)).toBe(false);
		expect(document.querySelector('img')).toBeNull();
	});
	it('finds literal text in a complete 1 MiB document without regex evaluation', () => {
		const payload = { key_needle: 'needle', body: 'x'.repeat(1024 * 1024), tail: { value: 'needle .* [x]' } };
		const inspector = fixture(payload);
		openSearchPanel(inspector.view);
		inspector.view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: '.*', literal: true })) });
		expect(findNext(inspector.view)).toBe(true);
		const selection = inspector.view.state.selection.main;
		expect(inspector.view.state.sliceDoc(selection.from, selection.to)).toBe('.*');
		inspector.view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'absent', literal: true })) });
		expect(findNext(inspector.view)).toBe(false);
	});
	it('search navigation reveals folded matches and never changes the underlying document', () => {
		const inspector = fixture({ nested: { value: 'needle' } });
		const original = inspector.view.state.doc.toString();
		openSearchPanel(inspector.view);
		inspector.view.dispatch({ effects: foldEffect.of({ from: 1, to: original.length - 1 }) });
		expect(foldedRanges(inspector.view.state).size).toBe(1);
		inspector.view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'needle', literal: true })) });
		expect(findNext(inspector.view)).toBe(true);
		expect(foldedRanges(inspector.view.state).size).toBe(0);
		expect(inspector.view.state.doc.toString()).toBe(original);
	});
	it('folds nested branches so finding one branch does not expand unrelated data', () => {
		const inspector = fixture({ sibling: { rows: [{ id: 1 }] }, deep: { child: { value: 'needle' } } });
		const original = inspector.view.state.doc.toString();
		expect(runScopeHandlers(inspector.view, new KeyboardEvent('keydown', {
			key: '[', code: 'BracketLeft', ctrlKey: true, altKey: true,
		}), 'editor')).toBe(true);
		expect(foldedRanges(inspector.view.state).size).toBeGreaterThan(3);
		openSearchPanel(inspector.view);
		inspector.view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: 'needle', literal: true })) });
		expect(findNext(inspector.view)).toBe(true);
		expect(foldedRanges(inspector.view.state).size).toBeGreaterThan(0);
		expect(inspector.view.state.doc.toString()).toBe(original);
	});
	it('makes native navigation icons focusable and keyboard-activatable', () => {
		const inspector = fixture({ needle_key: 'needle', tail: 'needle' });
		openSearchPanel(inspector.view);
		const input = document.querySelector<HTMLInputElement>('[data-json="query"]')!;
		input.value = 'needle';
		input.dispatchEvent(new Event('input'));
		const before = inspector.view.state.selection.main.from;
		const next = document.querySelector<HTMLElement>('[data-json="next"]')!;
		expect(next.tabIndex).toBe(0);
		expect(next.getAttribute('role')).toBe('button');
		next.focus();
		next.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		expect(inspector.view.state.selection.main.from).toBeGreaterThan(before);
	});
	it('preserves the Find caret and selection while typing and navigating matches', () => {
		fixture({ summary: 'Mobile sample', second: 'Mobile sample' });
		document.querySelector<HTMLElement>('[data-json="find"]')!.click();
		const input = document.querySelector<HTMLInputElement>('[data-json="query"]')!;
		input.focus();
		for (const character of 'Mobile') {
			input.setRangeText(character, input.selectionStart!, input.selectionEnd!, 'end');
			const caret = input.selectionStart;
			input.dispatchEvent(new Event('input'));
			expect(input.selectionStart).toBe(caret);
			expect(input.selectionEnd).toBe(caret);
			expect(document.activeElement).toBe(input);
		}
		expect(input.value).toBe('Mobile');
		input.setSelectionRange(1, 4, 'backward');
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect([input.selectionStart, input.selectionEnd, input.selectionDirection]).toEqual([1, 4, 'backward']);
		input.setRangeText('issing', 1, 6, 'end');
		input.dispatchEvent(new Event('input'));
		expect(input.value).toBe('Missing');
		expect(input.selectionStart).toBe(7);
		expect(input.selectionEnd).toBe(7);
		expect(document.querySelector('[data-json="search-status"]')?.getAttribute('data-state')).toBe('no-match');
	});
	it('copies all data independently of folds/search and leaves its input unchanged', async () => {
		const writeText = vi.fn(async () => {});
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
		cleanup.push(() => Reflect.deleteProperty(navigator, 'clipboard'));
		const value = { nested: { value: 'needle' } };
		const inspector = fixture(value);
		openSearchPanel(inspector.view);
		inspector.view.dispatch({ effects: foldEffect.of({ from: 1, to: inspector.view.state.doc.length - 1 }) });
		document.querySelector<HTMLButtonElement>('[data-json="copy"]')!.click();
		await Promise.resolve();
		expect(writeText).toHaveBeenCalledExactlyOnceWith(JSON.stringify(value, null, 2));
		expect(value).toEqual({ nested: { value: 'needle' } });
	});
	it('resets folds/search on a new sample and tears down the owned editor idempotently', () => {
		const inspector = fixture({ before: true });
		openSearchPanel(inspector.view);
		inspector.setValue({ after: true });
		expect(document.querySelector('[data-json="query"]')).toBeNull();
		expect(inspector.view.state.doc.toString()).toBe(JSON.stringify({ after: true }, null, 2));
		inspector.clear();
		expect(document.querySelector<HTMLElement>('.jira-json-inspector')!.hidden).toBe(true);
		inspector.destroy();
		inspector.destroy();
		expect(document.querySelector('.cm-editor')).toBeNull();
	});
});
