import { Component, ListValue, NullValue, StringValue } from 'obsidian';
import type { App, Value } from 'obsidian';
import type { CardSnapshot, DisplayValue } from '../interfaces/kanban';
import { isSuppressedDragClick } from './boardDrag';
import { moveReason } from './moveMessages';
import { displayText, groupLabel } from './boardModel';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;
const controls = 'a,button,input,select,textarea,[role="button"],[contenteditable="true"]';

/** Values are consumed synchronously and are never stored by a card. */
export interface CardRenderContext {
	app: Pick<App, 'workspace' | 'renderContext'>;
	values: ReadonlyMap<string, Value | null>;
	jiraBaseUrl?: string;
	moveTo?: (path: string) => void;
	refreshPending?: () => void;
	canMove?: boolean;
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
	private moveState: Component | null = null;
	constructor(card: CardSnapshot, openNote: (path: string) => void, context?: CardRenderContext) {
		super();
		this.card = card;
		this.el.className = 'jira-kanban-card';
		this.el.tabIndex = 0;
		this.registerDomEvent(this.el, 'click', (event) => {
			event.stopPropagation();
			if (isSuppressedDragClick(this.el)) {
				event.preventDefault();
				return;
			}
			if ((event.target as Element).closest(controls + ',.jira-kanban-drag-handle')) return;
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
				const target = event.target as Element;
				if (type !== 'dragstart' && target.closest('.jira-kanban-drag-handle')) return;
				event.stopPropagation();
				if (type === 'dragstart' && (event.target as Element).closest(controls)) event.preventDefault();
			});
		}
		this.register(() => this.el.remove());
		this.update(card, context);
	}

	setMoveState(card: CardSnapshot, refresh?: () => void, busy = false): void {
		this.card = card;
		this.renderMoveState(card, refresh);
		const move = this.el.querySelector<HTMLButtonElement>('[data-action="move-to"]');
		if (move) {
			move.disabled = !!card.pending || !!card.readOnlyReason || busy;
			move.setAttribute('aria-disabled', String(move.disabled));
		}
		const handle = this.el.querySelector<HTMLElement>('.jira-kanban-drag-handle');
		if (handle) {
			handle.hidden = !!card.pending || !!card.readOnlyReason || busy;
			handle.tabIndex = handle.hidden ? -1 : 0;
		}
	}
	private renderMoveState(card: CardSnapshot, refresh?: () => void): void {
		if (this.moveState) this.removeChild(this.moveState);
		this.moveState = null;
		this.el.classList.toggle('is-pending', !!card.pending);
		if (!card.pending && !card.outdatedStatus) return;
		const owner = this.addChild(new Component());
		this.moveState = owner;
		const state = document.createElement('div');
		state.className = 'jira-kanban-move-state';
		state.setAttribute('role', 'status');
		if (card.pending) {
			const badge = document.createElement('strong');
			badge.className = 'jira-kanban-pending-badge';
			badge.textContent = '⏳ ' + t('pending-sync');
			const reason = document.createElement('div');
			reason.className = 'jira-kanban-pending-reason';
			reason.textContent =
				moveReason(card.pending.reason) +
				' ' +
				(card.pending.lastProblem ? moveReason(card.pending.lastProblem) : '');
			const button = document.createElement('button');
			button.dataset.action = 'refresh-pending';
			button.textContent = t('refresh');
			owner.registerDomEvent(button, 'click', (event) => {
				event.stopPropagation();
				refresh?.();
			});
			state.append(badge, reason, button);
		}
		if (card.outdatedStatus) {
			const warning = document.createElement('div');
			warning.className = 'jira-kanban-outdated-status';
			warning.textContent = '⚠ ' + t('local-status-outdated');
			state.append(warning);
		}
		this.el.append(state);
		owner.register(() => state.remove());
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
		reason.textContent = !card.issueKey
			? t('missing-key')
			: card.readOnlyReason
				? moveReason(card.readOnlyReason)
				: context?.canMove
					? ''
					: t('read-only');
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
		move.title = reason.textContent || t('move-to');
		move.disabled = !context?.canMove || !!card.pending;
		move.setAttribute('aria-disabled', String(move.disabled));
		owner.registerDomEvent(move, 'click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			if (!move.disabled) context?.moveTo?.(card.filePath);
		});
		this.el.append(properties, reason, move);
		if (context?.canMove && !card.pending) {
			const handle = document.createElement('span');
			handle.className = 'jira-kanban-drag-handle';
			handle.tabIndex = 0;
			handle.setAttribute('role', 'img');
			handle.setAttribute('aria-label', t('drag-handle'));
			handle.textContent = '⠿';
			this.el.prepend(handle);
		}
		this.renderMoveState(card, context?.refreshPending);
		// Handle inner links before the card's body listener.
		const workspace = context?.app.workspace;
		const sourcePath = card.filePath;
		owner.registerDomEvent(
			this.el,
			'click',
			(event) => {
				if (isSuppressedDragClick(this.el)) {
					event.preventDefault();
					event.stopImmediatePropagation();
					return;
				}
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
