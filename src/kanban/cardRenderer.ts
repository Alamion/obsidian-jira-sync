import { Component, DateValue, ListValue, NullValue, StringValue, Notice, setIcon } from 'obsidian';
import type { App, Value } from 'obsidian';
import type { CardLayoutV2, CardSnapshot, DisplayValue } from '../interfaces/kanban';
import { isSuppressedDragClick } from './boardDrag';
import { moveReason } from './moveMessages';
import type { LocalMoveState } from './moves/localMoveService';
import { localMoveWarning } from './localMoveFeedback';
import { displayText, groupLabel, snapshotValue } from './boardModel';
import { projectCardLayout } from './cardLayout';
import { useTranslations } from '../localization/translator';
import { cardDiagnostics } from './boardDiagnostics';
import { diagnosticMessage } from './diagnosticMessages';
import { fieldKind, fieldSearchQuery, isTagProperty, presentDate, type FieldSearch } from './fieldPresentation';
import type { TimekeepCardProvider } from './integrations/timekeep';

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
	noteFirst?: boolean;
	layout?: CardLayoutV2;
	openNoteMenu?: (path: string, ctime: number, trigger: HTMLElement) => void;
	inspectDiagnostics?: (path: string, ctime: number) => void;
	searchField?: (search: FieldSearch, scope: 'board' | 'vault') => void;
	timekeep?: TimekeepCardProvider;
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

function renderPrimitive(el: HTMLElement, value: DisplayValue, context: CardRenderContext): void {
	if (Array.isArray(value)) {
		const list = document.createElement('ul');
		for (const item of value) {
			if (!hasDisplay(item)) continue;
			const leaf = document.createElement('li');
			renderPrimitive(leaf, item, context);
			list.append(leaf);
		}
		el.append(list);
	} else if (typeof value === 'string') renderValue(el, new StringValue(value), context);
	else el.textContent = displayText(value);
}

/** A file-keyed Component; event closures refer only to its current primitive snapshot. */
export class KanbanCard extends Component {
	private localStateOwner: Component | null = null;
	readonly el = document.createElement('article');
	readonly childrenEl = document.createElement('div');
	private readonly relationsEl = document.createElement('div');
	private moveButton: HTMLButtonElement | null = null;
	private dragHandle: HTMLElement | null = null;
	private noteFirst = false;
	private card: CardSnapshot;
	private content: Component | null = null;
	private moveState: Component | null = null;
	private inspectDiagnostics: CardRenderContext['inspectDiagnostics'];
	private diagnosticHost: HTMLElement | null = null;
	private dateFields: Array<(now: Date) => void> = [];
	get hasDateFields(): boolean {
		return this.dateFields.length > 0;
	}
	refreshDateFields(now = new Date()): void {
		for (const refresh of this.dateFields) refresh(now);
	}
	constructor(
		card: CardSnapshot,
		private readonly openNote: (path: string) => void,
		context?: CardRenderContext,
	) {
		super();
		this.card = card;
		this.el.className = 'jira-kanban-card';
		this.childrenEl.className = 'jira-kanban-children';
		this.relationsEl.className = 'jira-kanban-relations';
		this.el.tabIndex = 0;
		this.registerDomEvent(this.el, 'click', (event) => {
			if (!this.ownsEvent(event)) return;
			event.stopPropagation();
			if (isSuppressedDragClick(this.el)) {
				event.preventDefault();
				return;
			}
			if ((event.target as Element).closest(controls + ',.jira-kanban-drag-handle')) return;
			if (this.noteFirst) return;
			openNote(this.card.filePath);
		});
		this.registerDomEvent(this.el, 'keydown', (event) => {
			if (!this.ownsEvent(event)) return;
			event.stopPropagation();
			if (!this.noteFirst && event.target === this.el && (event.key === 'Enter' || event.key === ' ')) {
				event.preventDefault();
				openNote(this.card.filePath);
			}
		});
		for (const type of ['pointerdown', 'mousedown', 'touchstart', 'dragstart'] as const) {
			this.registerDomEvent(this.el, type, (event) => {
				if (!this.ownsEvent(event)) return;
				const target = event.target as Element;
				if (this.noteFirst && type !== 'dragstart' && !target.closest(controls)) return;
				if (type !== 'dragstart' && target.closest('.jira-kanban-drag-handle')) return;
				event.stopPropagation();
				if (type === 'dragstart' && (event.target as Element).closest(controls)) event.preventDefault();
			});
		}
		this.register(() => this.el.remove());
		this.update(card, context);
	}
	private ownsEvent(event: Event): boolean {
		return event.target instanceof Element && event.target.closest('.jira-kanban-card') === this.el;
	}

	/** Apply the pure model's relations after current-generation Values have been rendered. */
	setRelations(card: CardSnapshot): void {
		this.relationsEl.replaceChildren();
		this.childrenEl.hidden = card.displayedChildren.length === 0;
		if (card.displayedParentPath) {
			const status = document.createElement('span');
			status.className = 'jira-kanban-status';
			status.textContent = t('child-status', { value: displayText(card.status) || t('no-value') });
			this.relationsEl.append(status);
		}
		if (card.parentKey) {
			const parent = document.createElement('div');
			parent.className = 'jira-kanban-parent';
			parent.textContent = t('parent-indicator', { key: card.parentKey });
			if (card.parentWarning) {
				parent.dataset.reason = card.parentWarning;
				parent.textContent += ' · ' + t(`parent-warnings.${card.parentWarning}`);
			}
			this.relationsEl.append(parent);
		}
	}

	setMoveState(card: CardSnapshot, refresh?: () => void, busy = false): void {
		this.card = card;
		this.renderMoveState(card, refresh);
		const move = this.moveButton;
		if (move) {
			move.disabled = !!card.pending || !!card.readOnlyReason || busy;
			move.setAttribute('aria-disabled', String(move.disabled));
		}
		const handle = this.dragHandle;
		if (handle) {
			handle.hidden = !!card.pending || !!card.readOnlyReason;
			handle.tabIndex = handle.hidden || busy ? -1 : 0;
			handle.setAttribute('aria-disabled', String(handle.hidden || busy));
		}
	}
	setLocalDrag(enabled: boolean): void {
		if (!this.noteFirst) return;
		this.el.dataset.canDrag = String(enabled);
	}
	setLocalMoveState(states: readonly LocalMoveState[], refresh: () => void): void {
		if (this.localStateOwner) this.removeChild(this.localStateOwner);
		this.localStateOwner = null;
		this.el.classList.toggle(
			'is-local-unconfirmed',
			states.some((state) => state.kind === 'local-unconfirmed'),
		);
		if (!states.length) return;
		const owner = this.addChild(new Component());
		this.localStateOwner = owner;
		const uncertain = states.filter((state) => state.kind === 'local-unconfirmed');
		if (uncertain.length) {
			const region = localMoveWarning(this.el, owner, {
				metadata: [...new Set(uncertain.map((state) => state.property))].join(' · '),
				detail: t('v2.local-moves.uncertain-help'),
				action: 'refresh-local-move',
				refresh,
			});
			region.dataset.localMoveState = 'unconfirmed';
			region.setAttribute('role', 'status');
			this.el.insertBefore(region, this.childrenEl);
			return;
		}
		const region = document.createElement('div');
		region.className = 'jira-kanban-move-state';
		region.dataset.localMoveState = states.some((state) => state.kind === 'local-unconfirmed')
			? 'unconfirmed'
			: 'writing';
		region.setAttribute('role', 'status');
		for (const state of states) {
			const badge = document.createElement('strong');
			badge.className = 'jira-kanban-pending-badge';
			badge.textContent = t(`v2.local-moves.${state.kind === 'writing' ? 'writing' : 'unconfirmed'}`, {
				property: state.property,
			});
			region.append(badge);
		}
		this.el.insertBefore(region, this.childrenEl);
		owner.register(() => region.remove());
	}
	private renderMoveState(card: CardSnapshot, refresh?: () => void): void {
		if (this.moveState) this.removeChild(this.moveState);
		this.moveState = null;
		this.el.classList.toggle('is-pending', !!card.pending);
		if (this.inspectDiagnostics) {
			const causes = cardDiagnostics(card);
			if (!causes.length) return;
			const owner = this.addChild(new Component());
			this.moveState = owner;
			const button = document.createElement('button');
			button.className = 'clickable-icon jira-kanban-card-diagnostics';
			button.dataset.action = 'card-diagnostics';
			button.dataset.diagnosticKinds = causes.map((cause) => cause.kind).join(' ');
			const description = causes.map(diagnosticMessage).join('\n');
			button.setAttribute('aria-label', t('v2.diagnostics.card', { count: causes.length }) + ': ' + description);
			button.title = description;
			setIcon(button, card.pending ? 'clock-alert' : 'triangle-alert');
			const count = document.createElement('span');
			count.textContent = String(causes.length);
			button.append(count);
			owner.registerDomEvent(button, 'click', (event) => {
				event.stopPropagation();
				this.inspectDiagnostics?.(this.card.filePath, this.card.fileCtime);
			});
			(this.diagnosticHost ?? this.el).insertBefore(
				button,
				this.diagnosticHost?.querySelector(':scope > .jira-kanban-card-actions') ?? null,
			);
			owner.register(() => button.remove());
			return;
		}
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
		this.dateFields = [];
		this.card = card;
		this.noteFirst = !!context?.noteFirst;
		delete this.el.dataset.canDrag;
		this.inspectDiagnostics = context?.inspectDiagnostics;
		this.diagnosticHost = null;
		if (this.content) this.removeChild(this.content);
		const owner = this.addChild(new Component());
		this.content = owner;
		owner.register(() => {
			this.dateFields = [];
		});
		this.el.dataset.path = card.filePath;
		this.el.dataset.key = card.issueKey;
		this.el.replaceChildren(this.childrenEl);
		this.moveButton = null;
		this.dragHandle = null;
		if (context?.noteFirst) {
			const values = new Map(card.properties.map((item) => [item.property as string, item.value]));
			for (const [property, value] of context.values) values.set(property, snapshotValue(value));
			const projection = context.layout ? projectCardLayout(context.layout, values, card.file.basename) : null;
			const title = document.createElement('a');
			title.className = 'jira-kanban-summary internal-link';
			title.href = card.filePath;
			title.dataset.href = card.filePath;
			title.draggable = false;
			title.textContent = projection?.title ?? card.summary;
			title.title = title.textContent;
			const titleWorkspace = context.app.workspace;
			const openTitle = (event: Event): void => {
				event.preventDefault();
				event.stopPropagation();
				if (!isSuppressedDragClick(this.el))
					this.openTitleNote(event as MouseEvent | KeyboardEvent, titleWorkspace);
			};
			owner.registerDomEvent(title, 'keydown', (event) => {
				if (event.key === 'Enter' || event.key === ' ') openTitle(event);
			});
			const fields = document.createElement('dl');
			fields.className = 'jira-kanban-fields';
			fields.setAttribute('aria-label', t('card-fields'));
			const syncVisibility = (): void => {
				for (const row of Array.from(fields.children) as HTMLElement[])
					row.hidden =
						row.children.length > 0 &&
						Array.from(row.children).every((cell) => (cell as HTMLElement).hidden);
				fields.hidden =
					fields.children.length > 0 &&
					Array.from(fields.children).every((row) => (row as HTMLElement).hidden);
			};
			if (projection) {
				fields.classList.add('jira-kanban-layout');
				for (const projectedRow of projection.rows) {
					const row = document.createElement('div');
					row.className = 'jira-kanban-layout-row';
					row.dataset.layoutRow = projectedRow.id;
					for (const cell of projectedRow.cells) {
						const { block } = cell;
						const field = document.createElement('div');
						field.className = `jira-kanban-layout-cell is-${block.kind}`;
						field.dataset.blockId = block.id;
						field.classList.toggle('is-horizontal', block.horizontal === true);
						if (block.property) field.dataset.property = block.property;
						if (block.showLabel) {
							const label = document.createElement('dt');
							label.textContent =
								(block.label?.trim() || undefined) ??
								block.property?.replace(/^(note|file|formula)\./, '') ??
								block.provider ??
								'';
							field.append(label);
						}
						const value = document.createElement('dd');
						const native = block.property ? context.values.get(block.property) : null;
						const kind = fieldKind(block, native);
						if (block.kind === 'integration') {
							if (block.provider === 'timekeep' && context.timekeep)
								context.timekeep.mount(owner, value, card.file, (visible) => {
									field.hidden = !visible;
									syncVisibility();
								});
							else {
								value.textContent = t(
									block.provider === 'timekeep'
										? 'v2.timekeep.preview'
										: 'v2.layout.integration-unavailable',
								);
								value.classList.add('jira-kanban-layout-unavailable');
							}
						} else if (cell.empty) {
							value.textContent = '—';
							value.className = 'jira-kanban-layout-empty';
						} else if (kind === 'tags') {
							for (const item of Array.isArray(cell.value) ? cell.value : [cell.value]) {
								if (!hasDisplay(item)) continue;
								const scope = block.tagSearch ?? 'none';
								const clickable = scope !== 'none' && typeof item === 'string' && !!block.property;
								const chip = document.createElement(clickable ? 'a' : 'span');
								chip.className = clickable ? 'tag jira-kanban-tag-search' : 'jira-kanban-layout-tag';
								chip.textContent =
									clickable && isTagProperty(block.property!)
										? '#' + String(item).replace(/^#/, '')
										: displayText(item);
								if (clickable) {
									const anchor = chip as HTMLAnchorElement;
									const search = { property: block.property!, value: item as string };
									anchor.href = '#' + encodeURIComponent(String(item).replace(/^#/, ''));
									anchor.draggable = false;
									anchor.setAttribute('role', 'button');
									anchor.dataset.fieldSearch = block.property;
									anchor.dataset.searchValue = String(item);
									anchor.dataset.searchScope = scope;
									anchor.setAttribute(
										'aria-label',
										t(`v2.layout.search-${scope}`, {
											property: block.property!,
											value: String(item),
										}),
									);
									const disabled =
										!context.searchField || (scope === 'vault' && !fieldSearchQuery(search));
									anchor.setAttribute('aria-disabled', String(disabled));
									anchor.tabIndex = disabled ? -1 : 0;
									anchor.title = disabled
										? t('v2.layout.search-unavailable')
										: anchor.getAttribute('aria-label')!;
									owner.registerDomEvent(anchor, 'keydown', (event) => {
										if (event.key !== ' ') return;
										event.preventDefault();
										event.stopPropagation();
										anchor.click();
									});
								}
								value.append(chip);
							}
						} else if (kind === 'date') {
							const raw = native instanceof DateValue ? native.dateOnly().toString() : cell.value;
							const complete = block.date?.completedProperty
								? values.get(block.date.completedProperty) === true
								: false;
							const initial = presentDate(raw, block.date, complete);
							if (!initial.iso) {
								value.textContent = displayText(cell.value);
								value.title = t('v2.layout.invalid-date');
							} else {
								const date = document.createElement('time');
								date.dateTime = initial.iso;
								if (block.date?.overdueColor)
									date.style.setProperty('--jira-kanban-overdue-color', block.date.overdueColor);
								const refresh = (now: Date): void => {
									const result = presentDate(
										raw,
										block.date,
										complete,
										now,
										localStorage.getItem('language') ?? undefined,
									);
									const prefix = block.date?.overduePrefix ?? t('v2.layout.overdue-prefix-default');
									date.textContent =
										result.overdue && prefix ? `${prefix} ${result.text}` : result.text;
									date.classList.toggle('is-overdue', result.overdue);
								};
								this.dateFields.push(refresh);
								refresh(new Date());
								value.append(date);
							}
						} else if (typeof cell.value === 'boolean') {
							value.textContent = String(cell.value);
						} else {
							if (native) renderValue(value, native, context);
							else renderPrimitive(value, cell.value, context);
						}
						field.append(value);
						row.append(field);
					}
					fields.append(row);
				}
			} else
				for (const property of card.properties) {
					if (!hasDisplay(property.value)) continue;
					const row = document.createElement('div');
					row.className = 'jira-kanban-field';
					row.dataset.property = property.property;
					const label = document.createElement('dt');
					label.textContent = property.property.replace(/^(note|file|formula)\./, '');
					const value = document.createElement('dd'),
						native = context.values.get(property.property);
					if (native) renderValue(value, native, context);
					else value.textContent = displayText(property.value);
					row.append(label, value);
					fields.append(row);
				}
			syncVisibility();
			const titleSlot = document.createElement('div');
			titleSlot.className = 'jira-kanban-card-title-slot';
			titleSlot.append(title);
			this.el.append(titleSlot, fields, this.relationsEl);
			if (context.openNoteMenu || context.inspectDiagnostics || card.unboundJiraWarning) {
				const header = document.createElement('div');
				header.className = 'jira-kanban-card-heading';
				this.diagnosticHost = header;
				titleSlot.replaceWith(header);
				header.append(titleSlot);
				const actions = document.createElement('div');
				actions.className = 'jira-kanban-card-actions';
				actions.classList.toggle('has-menu', !!context.openNoteMenu);
				if (context.openNoteMenu || card.unboundJiraWarning) header.append(actions);
				if (card.unboundJiraWarning) {
					const warning = document.createElement('button');
					warning.className = 'clickable-icon jira-kanban-unbound-indicator';
					warning.dataset.action = 'unbound-jira-warning';
					const description = t('v2.unbound.description');
					warning.setAttribute('aria-label', description);
					warning.title = description;
					setIcon(warning, 'unlink');
					const explain = (event: Event): void => {
						event.preventDefault();
						event.stopPropagation();
						new Notice(description);
					};
					owner.registerDomEvent(warning, 'click', explain);
					owner.registerDomEvent(warning, 'keydown', (event) => {
						if (event.key === 'Enter' || event.key === ' ') explain(event);
					});
					actions.append(warning);
				}
				const openNoteMenu = context.openNoteMenu;
				if (openNoteMenu) {
					const button = document.createElement('button');
					button.className = 'clickable-icon jira-kanban-card-menu';
					button.dataset.action = 'note-menu';
					button.setAttribute('aria-label', t('v2.note-actions.menu'));
					button.setAttribute('aria-haspopup', 'menu');
					setIcon(button, 'more-horizontal');
					const open = (event: Event): void => {
						event.preventDefault();
						event.stopPropagation();
						openNoteMenu(this.card.filePath, this.card.fileCtime, button);
					};
					owner.registerDomEvent(button, 'click', open);
					owner.registerDomEvent(this.el, 'contextmenu', (event) => {
						if (this.ownsEvent(event) && !(event.target as Element).closest('a,input,textarea'))
							open(event);
					});
					owner.registerDomEvent(this.el, 'keydown', (event) => {
						if (
							this.ownsEvent(event) &&
							event.target === this.el &&
							(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
						)
							open(event);
					});
					actions.prepend(button);
				}
			}
			this.setRelations(card);
			if (card.readOnlyReason && !context.inspectDiagnostics) {
				const warning = document.createElement('div');
				warning.className = 'jira-kanban-readonly';
				warning.textContent = moveReason(card.readOnlyReason);
				this.el.append(warning);
			}
			this.renderMoveState(card, context.refreshPending);
			this.el.append(this.childrenEl);
			this.bindLinks(owner, card, context);
			return;
		}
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
		this.setRelations(card);
		this.el.append(this.relationsEl);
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
		this.moveButton = move;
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
			this.dragHandle = handle;
			handle.className = 'jira-kanban-drag-handle';
			handle.tabIndex = 0;
			handle.setAttribute('role', 'img');
			handle.setAttribute('aria-label', t('drag-handle'));
			handle.textContent = '⠿';
			this.el.prepend(handle);
		}
		this.renderMoveState(card, context?.refreshPending);
		this.el.append(this.childrenEl);
		this.bindLinks(owner, card, context);
	}
	private bindLinks(owner: Component, card: CardSnapshot, context?: CardRenderContext): void {
		// Handle inner links before the card's body listener.
		const workspace = context?.app.workspace;
		const searchField = context?.searchField;
		const sourcePath = card.filePath;
		owner.registerDomEvent(
			this.el,
			'click',
			(event) => {
				if (!this.ownsEvent(event)) return;
				if (isSuppressedDragClick(this.el)) {
					event.preventDefault();
					event.stopImmediatePropagation();
					return;
				}
				const anchor = (event.target as Element).closest('a');
				if (!anchor || !this.el.contains(anchor)) return;
				event.preventDefault();
				event.stopPropagation();
				if (anchor.dataset.fieldSearch) {
					const scope = anchor.dataset.searchScope;
					if (anchor.getAttribute('aria-disabled') !== 'true' && (scope === 'board' || scope === 'vault'))
						searchField?.(
							{ property: anchor.dataset.fieldSearch, value: anchor.dataset.searchValue ?? '' },
							scope,
						);
					return;
				}
				if (this.noteFirst && anchor.classList.contains('jira-kanban-summary')) {
					this.openTitleNote(event, workspace);
					return;
				}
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
	private openTitleNote(
		event: MouseEvent | KeyboardEvent,
		workspace: CardRenderContext['app']['workspace'] | undefined,
	): void {
		if ((event.ctrlKey || event.metaKey) && workspace) void workspace.openLinkText(this.card.filePath, '', 'tab');
		else this.openNote(this.card.filePath);
	}
}
