import { Component, Notice, Scope, Setting, type App, type ExtraButtonComponent } from 'obsidian';
import { EditorState } from '@codemirror/state';
import { EditorView, drawSelection, keymap, type Panel } from '@codemirror/view';
import { json } from '@codemirror/lang-json';
import { HighlightStyle, foldAll as nativeFoldAll, foldEffect, foldable, foldGutter, foldKeymap, forceParsing, syntaxHighlighting, unfoldAll } from '@codemirror/language';
import { SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, search, searchKeymap, searchPanelOpen, setSearchQuery } from '@codemirror/search';
import { tags } from '@lezer/highlight';
import { useTranslations } from '../../localization/translator';
import { JsonInspectorModal } from './JsonInspectorModal';

const t = useTranslations('settings.inspection').t;
const colors = HighlightStyle.define([
	{ tag: tags.propertyName, class: 'jira-json-key' },
	{ tag: tags.string, class: 'jira-json-string' },
	{ tag: [tags.number, tags.bool, tags.null], class: 'jira-json-literal' },
	{ tag: [tags.punctuation, tags.bracket], class: 'jira-json-punctuation' },
]);

/** One readonly document shared by both sample views; display state never changes source data. */
export class JsonInspector {
	readonly view: EditorView;
	private owner = new Component();
	private root: HTMLElement;
	private destroyed = false;
	private revision = 0;
	private scope?: Scope;
	private scopePushed = false;
	private expanded?: JsonInspectorModal;
	private expandButton?: ExtraButtonComponent;

	constructor(parent: HTMLElement, private app?: App) {
		this.owner.load();
		this.root = parent.createDiv('jira-json-inspector');
		const toolbar = new Setting(this.root).setName(t('title'));
		for (const [action, icon, run] of [
			['find', 'search', () => openSearchPanel(this.view)],
			['fold', 'fold-vertical', () => {
				this.foldAll();
			}],
			['unfold', 'unfold-vertical', () => unfoldAll(this.view)],
			['copy', 'copy', () => this.copy()],
		] as const) {
			toolbar.addExtraButton((button) => {
				button.setIcon(icon);
				this.iconAction(this.owner, button, action, t(action), () => {
					if (!this.destroyed) run();
				});
			});
		}
		if (app) toolbar.addExtraButton((button) => {
			this.expandButton = button;
			button.setIcon('maximize-2');
			this.iconAction(this.owner, button, 'expand', t('expand'), () => this.toggleExpanded());
			this.setExpandAction(false);
		});
		const editor = this.root.createDiv('jira-json-document');
		this.view = new EditorView({ parent: editor, state: this.state('') });
		if (app) {
			this.scope = new Scope(app.scope);
			this.scope.register([], 'Escape', () => {
				if (this.closeSearch()) return false;
				return true;
			});
			this.scope.register(['Mod'], 'f', () => {
				openSearchPanel(this.view);
				return false;
			});
			this.owner.registerDomEvent(this.root, 'focusin', () => this.updateScope());
			this.owner.registerDomEvent(this.root, 'focusout', (event) => {
				if (!event.relatedTarget || !this.root.contains(event.relatedTarget as Node)) this.releaseScope();
			});
			this.owner.register(() => this.releaseScope());
		}
		this.owner.registerDomEvent(parent.ownerDocument.defaultView ?? window, 'keydown', (event) => {
			if (event.defaultPrevented) return;
			if (!this.root.contains(this.root.ownerDocument.activeElement)) return;
			const find = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f';
			if (find || (event.key === 'Escape' && this.closeSearch())) {
				event.preventDefault();
				event.stopPropagation();
				if (find) openSearchPanel(this.view);
			}
		}, { capture: true });
		this.clear();
	}

	private state(doc: string): EditorState {
		return EditorState.create({
			doc,
			extensions: [
				json(),
				syntaxHighlighting(colors),
				foldGutter(),
				search({
					top: true,
					literal: true,
					createPanel: (view) => this.searchPanel(view),
					scrollToMatch: (range) => EditorView.scrollIntoView(range, { y: 'center' }),
				}),
				keymap.of([
					...searchKeymap,
					...foldKeymap.map((binding) => binding.run === nativeFoldAll
						? { ...binding, run: () => { this.foldAll(); return true; } }
						: binding),
				]),
				drawSelection({ cursorBlinkRate: 0 }),
				EditorState.readOnly.of(true),
				EditorView.editable.of(false),
				EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': t('title') }),
			],
		});
	}
	private foldAll(): void {
		if (!forceParsing(this.view, this.view.state.doc.length, 1000)) {
			new Notice(t('parsing'));
			return;
		}
		const effects: ReturnType<typeof foldEffect.of>[] = [];
		const seen = new Set<string>();
		for (let number = 1; number <= this.view.state.doc.lines; number++) {
			const line = this.view.state.doc.line(number);
			const range = foldable(this.view.state, line.from, line.to);
			if (!range) continue;
			const key = `${range.from}:${range.to}`;
			if (seen.has(key)) continue;
			seen.add(key);
			effects.push(foldEffect.of(range));
		}
		this.view.dispatch({ effects });
	}

	private searchPanel(view: EditorView): Panel {
		const owner = this.owner.addChild(new Component());
		const dom = view.dom.ownerDocument.createElement('div');
		dom.className = 'jira-json-search';
		const row = new Setting(dom);
		let input: HTMLInputElement;
		const status = dom.createEl('p', { cls: 'setting-item-description' });
		status.setAttribute('role', 'status');
		status.dataset.json = 'search-status';
		const showStatus = (state: 'empty' | 'ready' | 'matches' | 'no-match'): void => {
			status.dataset.state = state;
			status.setText(t(state === 'empty' ? 'empty_search' : state === 'ready' ? 'ready_search' : state === 'matches' ? 'matches' : 'no_matches'));
		};
		const navigate = (previous = false): void => {
			if (!getSearchQuery(view.state).valid) { showStatus('empty'); return; }
			const focused = input === input.ownerDocument.activeElement;
			const { selectionStart, selectionEnd, selectionDirection } = input;
			showStatus((previous ? findPrevious : findNext)(view) ? 'matches' : 'no-match');
			if (focused && selectionStart !== null && selectionEnd !== null)
				input.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
		};
		const query = (value: string): void => {
			view.dispatch({
				effects: setSearchQuery.of(new SearchQuery({ search: value, literal: true })),
				selection: { anchor: 0 },
			});
			navigate();
		};
		row.addText((text) => {
			input = text.inputEl;
			text.setPlaceholder(t('find_placeholder')).setValue(getSearchQuery(view.state).search).onChange(query);
			input.setAttribute('main-field', 'true');
			input.setAttribute('aria-label', t('find'));
			input.dataset.json = 'query';
		});
		for (const [action, label, icon, run] of [
			['previous', 'previous', 'chevron-left', () => navigate(true)],
			['next', 'next', 'chevron-right', () => navigate()],
			['clear', 'clear', 'eraser', () => { input.value = ''; query(''); input.focus(); }],
			['close-search', 'close_search', 'x', () => { closeSearchPanel(view); view.focus(); }],
		] as const) {
			row.addExtraButton((button) => {
				button.setIcon(icon);
				this.iconAction(owner, button, action, t(label), () => {
					input.focus();
					run();
				});
			});
		}
		let lastQuery: SearchQuery | undefined;
		const update = (): void => {
			const current = getSearchQuery(view.state);
			if (current === lastQuery) return;
			lastQuery = current;
			if (input.value !== current.search) input.value = current.search;
			showStatus(current.search ? 'ready' : 'empty');
		};
		owner.registerDomEvent(dom, 'keydown', (event) => {
			if (event.key === 'Enter' && event.target === input) {
				event.preventDefault();
				event.stopPropagation();
				navigate(event.shiftKey);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				closeSearchPanel(view);
				view.focus();
			}
		});
		update();
		return {
			dom,
			top: true,
			update,
			mount: () => { input.focus(); input.select(); this.updateScope(); },
			destroy: () => { this.releaseScope(); this.owner.removeChild(owner); },
		};
	}
	private updateScope(): void {
		if (this.app && this.scope && !this.scopePushed && searchPanelOpen(this.view.state)) {
			this.app.keymap.pushScope(this.scope);
			this.scopePushed = true;
		}
	}
	private iconAction(owner: Component, button: ExtraButtonComponent, action: string, label: string, run: () => void): void {
		button.setTooltip(label).onClick(run);
		const element = button.extraSettingsEl;
		element.dataset.json = action;
		element.tabIndex = 0;
		element.setAttribute('role', 'button');
		element.setAttribute('aria-label', label);
		owner.registerDomEvent(element, 'mousedown', (event) => event.preventDefault());
		owner.registerDomEvent(element, 'keydown', (event) => {
			if (event.key !== 'Enter' && event.key !== ' ') return;
			event.preventDefault();
			event.stopImmediatePropagation();
			run();
		});
	}
	private releaseScope(): void {
		if (this.app && this.scope && this.scopePushed) {
			this.app.keymap.popScope(this.scope);
			this.scopePushed = false;
		}
	}

	private toggleExpanded(): void {
		if (this.destroyed || !this.app) return;
		if (this.expanded) { this.expanded.close(); return; }
		this.releaseScope();
		this.expanded = new JsonInspectorModal(this.app, this.root, () => {
			this.expanded = undefined;
			this.releaseScope();
			this.setExpandAction(false);
			if (!this.destroyed) {
				this.view.requestMeasure();
				this.expandButton?.extraSettingsEl.focus();
				this.updateScope();
			}
		});
		this.setExpandAction(true);
		this.expanded.open();
		this.view.requestMeasure();
		this.view.focus();
		this.updateScope();
	}

	private setExpandAction(expanded: boolean): void {
		this.expandButton?.setIcon(expanded ? 'minimize-2' : 'maximize-2').setTooltip(t(expanded ? 'restore' : 'expand'));
		this.expandButton?.extraSettingsEl.setAttribute('aria-label', t(expanded ? 'restore' : 'expand'));
		this.expandButton?.extraSettingsEl.setAttribute('aria-expanded', String(expanded));
	}

	setValue(value: unknown): void {
		if (this.destroyed) return;
		const doc = JSON.stringify(value, null, 2) ?? '';
		this.revision++;
		this.view.setState(this.state(doc));
		this.root.hidden = !doc;
	}
	clear(): void {
		if (this.destroyed) return;
		this.expanded?.close();
		this.revision++;
		this.view.setState(this.state(''));
		this.root.hidden = true;
	}
	private copy(): void {
		const revision = this.revision;
		const text = this.view.state.doc.toString();
		const clipboard = this.root.ownerDocument.defaultView?.navigator.clipboard;
		const notify = (key: string): void => {
			if (!this.destroyed && revision === this.revision) new Notice(t(key));
		};
		if (!clipboard) { notify('copy_failed'); return; }
		void clipboard.writeText(text).then(() => notify('copied'), () => notify('copy_failed'));
	}
	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		this.expanded?.close();
		this.view.destroy();
		this.owner.unload();
		this.root.remove();
	}
	closeSearch(): boolean {
		if (this.destroyed) return false;
		return closeSearchPanel(this.view);
	}
}
