import { Component, ListValue, NullValue, StringValue } from 'obsidian';
import type { App, Value } from 'obsidian';
import type { CardSnapshot, DisplayValue } from '../interfaces/kanban';
import { displayText, groupLabel } from './boardModel';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;
const controls = 'a,button,input,select,textarea,[role="button"],[contenteditable="true"]';

/** Values are consumed synchronously and are never stored by a card. */
export interface CardRenderContext {
	app: Pick<App, 'workspace' | 'renderContext'>;
	values: ReadonlyMap<string, Value | null>;
	jiraBaseUrl?: string;
}

export function safeWebUrl(raw: string): string | null {
	if (
		!/^https?:\/\//i.test(raw) ||
		/\s/.test(raw) ||
		Array.from(raw).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
	)
		return null;
	try {
		const url = new URL(raw);
		return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
	} catch {
		return null;
	}
}
function hasDisplay(value: DisplayValue): boolean {
	return Array.isArray(value)
		? value.some(hasDisplay)
		: value !== null && (typeof value !== 'string' || value.trim().length > 0);
}
function externalAnchor(label: string, href: string): HTMLAnchorElement {
	const anchor = document.createElement('a');
	anchor.className = 'external-link';
	anchor.textContent = label;
	anchor.href = href;
	anchor.target = '_blank';
	anchor.rel = 'noopener noreferrer';
	anchor.title = href;
	anchor.setAttribute('aria-label', t('open-web-link', { value: label }));
	anchor.draggable = false;
	return anchor;
}

/** Parse links before native rendering; lists retain native leaf rendering without unsafe HTML/URLs. */
function renderValue(el: HTMLElement, value: Value, context: CardRenderContext): void {
	if (value instanceof NullValue) return;
	if (value instanceof ListValue) {
		const list = document.createElement('ul');
		for (let index = 0; index < value.length(); index++) {
			const item = value.get(index);
			if (!item || item instanceof NullValue || !item.toString().trim()) continue;
			const li = document.createElement('li');
			li.title = item.toString();
			renderValue(li, item, context);
			if (li.hasChildNodes()) list.append(li);
		}
		if (list.hasChildNodes()) el.append(list);
		return;
	}
	const raw = value.toString();
	const text = raw.trim();
	if (!text) return;
	const url = safeWebUrl(text);
	if (url) {
		el.append(externalAnchor(text, url));
		return;
	}
	const markdown = /^\[([^\]]+)\]\(([\s\S]+)\)$/.exec(text);
	if (markdown) {
		const href = safeWebUrl(markdown[2].trim());
		if (href) el.append(externalAnchor(markdown[1], href));
		else el.textContent = raw;
		return;
	}
	// String subclasses can render HTML or URL Values; untrusted protocols/markup stay text.
	if (/<|\]\(|^[\w+.-]+\s*:/.test(text)) {
		el.textContent = raw;
		return;
	}
	try {
		const native = document.createElement('span');
		value.renderTo(native, context.app.renderContext);
		// Host Values attach unowned listeners. Copy their display DOM and own link activation below.
		el.append(...Array.from(native.childNodes, (node) => node.cloneNode(true)));
		for (const link of Array.from(el.querySelectorAll('.internal-link'))) {
			const anchor = document.createElement('a');
			anchor.className = 'internal-link';
			anchor.dataset.href = link.getAttribute('data-href') ?? link.getAttribute('href') ?? '';
			anchor.href = '#';
			anchor.textContent = link.textContent;
			anchor.title = anchor.dataset.href;
			anchor.draggable = false;
			link.replaceWith(anchor);
		}
		for (const link of Array.from(el.querySelectorAll('a:not(.internal-link)'))) {
			const href = safeWebUrl(link.getAttribute('href') ?? '');
			if (!href) link.replaceWith(document.createTextNode(link.textContent ?? ''));
			else link.replaceWith(externalAnchor(link.textContent ?? href, href));
		}
	} catch {
		el.textContent = raw;
	}
	const wiki = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(text);
	if (wiki && value instanceof StringValue) {
		const anchor = document.createElement('a');
		anchor.className = 'internal-link';
		anchor.dataset.href = wiki[1];
		anchor.href = '#';
		anchor.textContent = wiki[2] ?? wiki[1];
		anchor.title = wiki[1];
		anchor.setAttribute('aria-label', t('open-note-link', { value: anchor.textContent }));
		anchor.draggable = false;
		el.replaceChildren(anchor);
	}
}

/** A file-keyed Component; event closures refer only to its current primitive snapshot. */
export class KanbanCard extends Component {
	readonly el = document.createElement('article');
	private card: CardSnapshot;
	private content: Component | null = null;
	constructor(card: CardSnapshot, openNote: (path: string) => void, context?: CardRenderContext) {
		super();
		this.card = card;
		this.el.className = 'jira-kanban-card';
		this.el.tabIndex = 0;
		this.registerDomEvent(this.el, 'click', (event) => {
			event.stopPropagation();
			if ((event.target as Element).closest(controls)) return;
			openNote(this.card.filePath);
		});
		this.registerDomEvent(this.el, 'keydown', (event) => {
			event.stopPropagation();
			if (event.target === this.el && (event.key === 'Enter' || event.key === ' ')) {
				event.preventDefault();
				openNote(this.card.filePath);
			}
		});
		for (const type of ['pointerdown', 'mousedown', 'touchstart', 'dragstart'] as const) {
			this.registerDomEvent(this.el, type, (event) => {
				event.stopPropagation();
				if (type === 'dragstart' && (event.target as Element).closest(controls)) event.preventDefault();
			});
		}
		this.register(() => this.el.remove());
		this.update(card, context);
	}

	/** Consume fresh Values before a Bases result generation can be replaced. */
	update(card: CardSnapshot, context?: CardRenderContext): void {
		this.card = card;
		if (this.content) this.removeChild(this.content);
		const owner = this.addChild(new Component());
		this.content = owner;
		this.el.dataset.path = card.filePath;
		this.el.dataset.key = card.issueKey;
		this.el.replaceChildren();
		const base = context?.jiraBaseUrl ? safeWebUrl(context.jiraBaseUrl) : null;
		const key =
			card.issueKey && base
				? externalAnchor(
						card.issueKey,
						`${base.split(/[?#]/)[0].replace(/\/$/, '')}/browse/${encodeURIComponent(card.issueKey)}`,
					)
				: document.createElement('span');
		key.classList.add('jira-kanban-key');
		key.textContent = card.issueKey || t('missing-key');
		const summary = document.createElement('div');
		summary.className = 'jira-kanban-summary';
		summary.textContent = card.summary;
		summary.title = card.summary;
		const badge = document.createElement('span');
		badge.className = 'jira-kanban-value';
		badge.textContent = groupLabel(card.actualGroupValue) || t('no-value');
		const reason = document.createElement('div');
		reason.className = 'jira-kanban-readonly';
		reason.textContent = card.issueKey ? card.readOnlyReason || t('read-only') : t('missing-key');
		this.el.append(key, summary, badge);
		const properties = document.createElement('dl');
		properties.className = 'jira-kanban-fields';
		properties.setAttribute('aria-label', t('card-fields'));
		for (const property of card.properties) {
			if (!hasDisplay(property.value)) continue;
			const row = document.createElement('div');
			row.className = 'jira-kanban-field';
			row.dataset.property = property.property;
			const label = document.createElement('dt');
			label.textContent = property.property.replace(/^(note|file|formula)\./, '');
			const valueEl = document.createElement('dd');
			valueEl.title = displayText(property.value);
			const value = context?.values.get(property.property);
			if (context && value) renderValue(valueEl, value, context);
			else valueEl.textContent = displayText(property.value);
			row.append(label, valueEl);
			properties.append(row);
		}
		const move = document.createElement('button');
		move.type = 'button';
		move.dataset.action = 'move-to';
		move.textContent = t('move-to');
		move.title = t('move-unavailable');
		move.setAttribute('aria-disabled', 'true');
		owner.registerDomEvent(move, 'click', (event) => {
			event.preventDefault();
			event.stopPropagation();
		});
		this.el.append(properties, reason, move);
		// Handle inner links before the card's body listener.
		const workspace = context?.app.workspace;
		const sourcePath = card.filePath;
		owner.registerDomEvent(
			this.el,
			'click',
			(event) => {
				const anchor = (event.target as Element).closest('a');
				if (!anchor || !this.el.contains(anchor)) return;
				event.preventDefault();
				event.stopPropagation();
				if (anchor.classList.contains('internal-link')) {
					const target = anchor.getAttribute('data-href') ?? anchor.getAttribute('href');
					if (target && workspace)
						void workspace.openLinkText(target, sourcePath, event.ctrlKey || event.metaKey);
				} else {
					const href = safeWebUrl(anchor.getAttribute('href') ?? '');
					if (href) window.open(href, '_blank', 'noopener,noreferrer');
				}
			},
			true,
		);
	}
}
