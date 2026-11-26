import {
	BasesAllOptions,
	BasesEntry,
	BasesPropertyId,
	BasesView,
	BasesViewRegistration,
	Notice,
	QueryController,
	TFile,
	Value,
	apiVersion,
	parsePropertyId,
} from 'obsidian';
import JiraPlugin from '../main';

export const KANBAN_SPIKE_VIEW_TYPE = 'jira-kanban-spike';
const SPIKE_BUILD = 'v5';

const UNCATEGORIZED = '∅';
const DEFAULT_COLUMNS = ['To Do', 'In Progress', 'Review', 'Done'];
const DEFAULT_CARD_PROPERTIES: BasesPropertyId[] = [
	'note.status',
	'note.assignee',
	'note.issuetype',
	'note.priority',
	'note.link_field',
];
const COLORS = ['#9e9e9e', '#f5c542', '#42a5f5', '#66bb6a', '#ef5350', '#ab47bc'];

type Group = {
	key: string;
	entries: BasesEntry[];
};

type StyleMap = Partial<CSSStyleDeclaration>;

function applyStyles(el: HTMLElement, styles: StyleMap): void {
	Object.assign(el.style, styles);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Minimal spike view:
 * - native Bases grouping via data.groupedData
 * - card properties and links via Value.renderTo
 * - HTML5 drag/drop writing a note property
 * - per-column colors + explicit empty columns stored with config.set
 * - nested subtasks by parent_key
 */
class KanbanSpikeView extends BasesView {
	type = KANBAN_SPIKE_VIEW_TYPE;

	private static activeView: KanbanSpikeView | null = null;
	private static constructedBuild: string | null = null;

	private rootEl: HTMLElement;
	private logLines: string[] = [];
	private overrides = new Map<string, string | null>();
	private colors: Record<string, string> = {};
	private seeded = false;

	constructor(controller: QueryController, containerEl: HTMLElement) {
		super(controller);
		KanbanSpikeView.activeView = this;
		if (KanbanSpikeView.constructedBuild !== SPIKE_BUILD) {
			KanbanSpikeView.constructedBuild = SPIKE_BUILD;
			new Notice(`[kanban-spike] constructed ${SPIKE_BUILD}`);
			console.log('[kanban-spike] constructed', SPIKE_BUILD);
		}
		this.rootEl = containerEl.createDiv({ cls: 'jira-kanban-spike' });
		applyStyles(this.rootEl, {
			height: '100%',
			overflow: 'auto',
			padding: '8px',
			boxSizing: 'border-box',
		});
	}

	onDataUpdated(): void {
		try {
			this.overrides.clear();
			this.render();
		} catch (error) {
			this.log(`render error: ${(error as Error).message}`);
			console.error('[kanban-spike] render error', error);
		}
	}

	private render(): void {
		this.rootEl.empty();
		this.seedConfigOnce();
		this.colors = this.readColors();

		const entries = this.data?.data ?? [];
		const groups = this.resolveGroups(entries);
		const columns = this.resolveColumns(groups);

		this.renderHeader(entries, groups, columns);
		this.renderBoard(groups, columns);
		this.renderLog();
	}

	private renderHeader(entries: BasesEntry[], groups: Group[], columns: string[]): void {
		const header = this.rootEl.createDiv();
		applyStyles(header, {
			display: 'flex',
			flexWrap: 'wrap',
			gap: '8px',
			alignItems: 'center',
			marginBottom: '8px',
			padding: '6px 8px',
			borderRadius: '6px',
			background: 'var(--background-secondary)',
		});

		const title = header.createEl('strong', { text: 'Kanban Bases spike' });
		applyStyles(title, { fontSize: '14px' });

		const info = header.createSpan({
			text: `build ${SPIKE_BUILD} · API ${apiVersion} · entries ${entries.length} · groups ${groups.length} · columns ${columns.length}`,
		});
		applyStyles(info, { fontSize: '12px', opacity: '0.75' });

		const probe = header.createSpan({
			text: `config.spikeProbe = ${String(this.config.get('spikeProbe') ?? 'not set')}`,
		});
		applyStyles(probe, { fontSize: '12px', opacity: '0.75' });

		const probeBtn = header.createEl('button', { text: 'Test config.set' });
		probeBtn.addEventListener('click', () => {
			const value = new Date().toISOString();
			this.config.set('spikeProbe', value);
			this.log(`config.set spikeProbe = ${value}`);
			this.render();
		});

		const resetBtn = header.createEl('button', { text: 'Reset columns' });
		resetBtn.addEventListener('click', () => {
			this.config.set('spikeColumns', DEFAULT_COLUMNS);
			this.config.set('spikeColors', null);
			this.log('config.set spikeColumns = default, spikeColors = null');
			this.render();
		});
	}

	private renderBoard(groups: Group[], columns: string[]): void {
		const board = this.rootEl.createDiv();
		applyStyles(board, {
			display: 'flex',
			gap: '10px',
			alignItems: 'flex-start',
			minHeight: '240px',
			paddingBottom: '12px',
		});

		const entriesByColumn = new Map<string, BasesEntry[]>();
		columns.forEach((column) => entriesByColumn.set(column, []));
		groups.forEach((group) => {
			const target = entriesByColumn.get(group.key);
			if (target) target.push(...group.entries);
			else entriesByColumn.set(group.key, [...group.entries]);
		});

		const { nestedPaths, childrenByParent } = this.buildSubtaskIndex();

		columns.forEach((column) => {
			const columnEntries = (entriesByColumn.get(column) ?? []).filter(
				(entry) => !nestedPaths.has(entry.file.path),
			);
			this.renderColumn(board, column, columnEntries, childrenByParent);
		});
	}

	private renderColumn(
		board: HTMLElement,
		column: string,
		entries: BasesEntry[],
		childrenByParent: Map<string, BasesEntry[]>,
	): void {
		const color = this.colors[column];
		const columnEl = board.createDiv();
		columnEl.dataset.column = column;
		applyStyles(columnEl, {
			flex: '0 0 230px',
			minWidth: '230px',
			background: color
				? `color-mix(in srgb, ${color} 12%, var(--background-secondary))`
				: 'var(--background-secondary)',
			borderTop: color ? `3px solid ${color}` : '3px solid transparent',
			borderRadius: '8px',
			padding: '8px',
			display: 'flex',
			flexDirection: 'column',
			gap: '8px',
		});

		const header = columnEl.createDiv();
		applyStyles(header, {
			display: 'flex',
			alignItems: 'center',
			gap: '6px',
			cursor: 'pointer',
			userSelect: 'none',
			color: color ?? 'inherit',
		});

		const dot = header.createSpan();
		applyStyles(dot, {
			width: '10px',
			height: '10px',
			borderRadius: '50%',
			background: color ?? '#9e9e9e',
			boxShadow: color ? `0 0 0 2px color-mix(in srgb, ${color} 35%, transparent)` : 'none',
			flex: '0 0 auto',
		});

		const name = header.createSpan({ text: column });
		applyStyles(name, { fontWeight: '600', flex: '1 1 auto' });

		const count = header.createSpan({ text: String(entries.length) });
		applyStyles(count, { opacity: '0.6', fontSize: '12px' });

		header.addEventListener('click', () => this.cycleColor(column));

		const body = columnEl.createDiv();
		body.dataset.dropColumn = column;
		applyStyles(body, {
			display: 'flex',
			flexDirection: 'column',
			gap: '6px',
			minHeight: '80px',
			padding: '4px',
			borderRadius: '6px',
			background: 'var(--background-primary)',
		});

		body.addEventListener('dragover', (event) => {
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
			applyStyles(body, { outline: '2px dashed var(--interactive-accent)' });
		});
		body.addEventListener('dragleave', () => {
			applyStyles(body, { outline: 'none' });
		});
		body.addEventListener('drop', (event) => {
			applyStyles(body, { outline: 'none' });
			void this.handleDrop(event, column);
		});

		if (entries.length === 0) {
			const empty = body.createDiv({ text: '— empty —' });
			applyStyles(empty, { opacity: '0.45', fontSize: '12px', textAlign: 'center' });
		}

		entries.forEach((entry) => this.renderCard(body, entry, column, childrenByParent));
	}

	private renderCard(
		parentEl: HTMLElement,
		entry: BasesEntry,
		column: string,
		childrenByParent: Map<string, BasesEntry[]>,
		compact = false,
	): void {
		const card = parentEl.createDiv();
		applyStyles(card, {
			padding: compact ? '5px 6px' : '7px 8px',
			borderRadius: '6px',
			background: 'var(--background-secondary-alt, var(--background-secondary))',
			border: '1px solid var(--background-modifier-border)',
			cursor: 'grab',
			fontSize: compact ? '12px' : '13px',
		});
		card.draggable = true;
		card.dataset.path = entry.file.path;
		card.dataset.key = this.readText(entry, 'note.key');

		card.addEventListener('dragstart', (event) => {
			// Nested subtask cards must not also start the parent card drag.
			event.stopPropagation();
			if (!event.dataTransfer) return;
			event.dataTransfer.setData('text/plain', entry.file.path);
			event.dataTransfer.effectAllowed = 'move';
			applyStyles(card, { opacity: '0.5' });
		});
		card.addEventListener('dragend', () => {
			applyStyles(card, { opacity: '1' });
		});
		card.addEventListener('click', (event) => {
			// A click inside a nested subtask must not open the parent note.
			event.stopPropagation();
			if ((event.target as HTMLElement).closest('a')) return;
			void this.app.workspace.openLinkText(entry.file.path, '', false);
		});

		const titleRow = card.createDiv();
		applyStyles(titleRow, {
			display: 'flex',
			alignItems: 'baseline',
			gap: '6px',
			marginBottom: '4px',
		});

		const key = this.readText(entry, 'note.key');
		if (key) {
			const badge = titleRow.createSpan({ text: key });
			applyStyles(badge, {
				fontSize: '11px',
				fontWeight: '600',
				padding: '1px 5px',
				borderRadius: '4px',
				background: 'var(--background-modifier-border)',
				flex: '0 0 auto',
			});
		}

		const title = titleRow.createSpan({ text: this.cardTitle(entry) });
		applyStyles(title, { fontWeight: '600', flex: '1 1 auto' });

		const properties = this.cardProperties();
		properties.forEach((propId) => {
			const valueWrap = card.createDiv();
			applyStyles(valueWrap, {
				display: 'flex',
				gap: '4px',
				alignItems: 'baseline',
				marginTop: '1px',
			});
			const label = valueWrap.createSpan({ text: `${this.config.getDisplayName(propId)}:` });
			applyStyles(label, { opacity: '0.6', fontSize: '11px', flex: '0 0 auto' });
			const valueEl = valueWrap.createSpan();
			applyStyles(valueEl, { minWidth: '0', overflowWrap: 'anywhere' });
			this.renderValue(valueEl, entry, propId);
		});

		const parentKey = this.readText(entry, 'note.parent_key');
		if (parentKey && !childrenByParent.has(parentKey)) {
			const missing = card.createDiv({ text: `parent: ${parentKey} (not in base)` });
			applyStyles(missing, { opacity: '0.6', fontSize: '11px', marginTop: '3px' });
		}

		const nest = this.config.get('spikeNestSubtasks') !== false;
		if (nest && key) {
			const children = childrenByParent.get(key) ?? [];
			if (children.length > 0) {
				const childBox = card.createDiv();
				applyStyles(childBox, {
					marginTop: '6px',
					paddingTop: '5px',
					borderTop: '1px dashed var(--background-modifier-border)',
					display: 'flex',
					flexDirection: 'column',
					gap: '4px',
				});
				const childLabel = childBox.createDiv({ text: `subtasks (${children.length})` });
				applyStyles(childLabel, { opacity: '0.6', fontSize: '11px' });
				children.forEach((child) => {
					this.renderCard(childBox, child, column, childrenByParent, true);
				});
			}
		}
	}

	private renderValue(container: HTMLElement, entry: BasesEntry, propertyId: BasesPropertyId): void {
		let value: Value | null;
		try {
			value = entry.getValue(propertyId);
		} catch (error) {
			container.setText(`error: ${(error as Error).message}`);
			return;
		}

		if (!value) {
			container.setText('—');
			return;
		}

		const raw = value.toString().trim();
		if (!raw || raw === 'null' || raw === 'undefined') {
			container.setText('—');
			return;
		}

		// Markdown links are just text for Bases; render them explicitly.
		const markdownLink = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
		if (markdownLink) {
			const link = container.createEl('a', { text: markdownLink[1], href: markdownLink[2] });
			link.target = '_blank';
			link.rel = 'noopener';
			return;
		}

		// Test native rendering first (wikilinks, tags, dates, lists).
		const before = container.innerHTML;
		try {
			value.renderTo(container, this.app.renderContext);
		} catch (error) {
			this.log(`renderTo failed for ${propertyId}: ${(error as Error).message}`);
		}

		// Native renderer may leave a plain URL as text; add a real anchor.
		if (container.innerHTML === before && /^https?:\/\//i.test(raw)) {
			container.empty();
			const link = container.createEl('a', { text: raw, href: raw });
			link.target = '_blank';
			link.rel = 'noopener';
		}
	}

	private cardTitle(entry: BasesEntry): string {
		const titleProp = this.config.getAsPropertyId('cardTitleProperty') ?? 'note.summary';
		const title = this.readText(entry, titleProp);
		return title || entry.file.basename;
	}

	private cardProperties(): BasesPropertyId[] {
		let order: BasesPropertyId[] = [];
		try {
			order = this.config.getOrder() ?? [];
		} catch (error) {
			this.log(`getOrder failed: ${(error as Error).message}`);
		}
		const filtered = order.filter((propId) => propId !== 'note.summary' && propId !== 'note.key');
		return filtered.length > 0 ? filtered : DEFAULT_CARD_PROPERTIES;
	}

	private resolveGroups(entries: BasesEntry[]): Group[] {
		const groupByProperty = this.config.getAsPropertyId('groupByProperty');
		if (groupByProperty) {
			this.log(`manual grouping by ${groupByProperty}`);
			return this.groupManually(entries, groupByProperty);
		}

		try {
			const grouped = this.data.groupedData;
			if (grouped.length > 1 || (grouped.length === 1 && grouped[0].hasKey())) {
				this.log(`native grouping: ${grouped.length} group(s)`);
				return grouped.map((group) => ({
					key: group.hasKey() ? group.key?.toString().trim() || UNCATEGORIZED : UNCATEGORIZED,
					entries: group.entries,
				}));
			}
		} catch (error) {
			this.log(`groupedData failed: ${(error as Error).message}`);
		}

		this.log('fallback grouping by note.status');
		return this.groupManually(entries, 'note.status');
	}

	private groupManually(entries: BasesEntry[], propertyId: BasesPropertyId): Group[] {
		const groups = new Map<string, BasesEntry[]>();
		entries.forEach((entry) => {
			const value = this.effectiveValue(entry, propertyId);
			const key = value?.trim() || UNCATEGORIZED;
			const bucket = groups.get(key) ?? [];
			bucket.push(entry);
			groups.set(key, bucket);
		});
		return Array.from(groups.entries()).map(([key, groupEntries]) => ({ key, entries: groupEntries }));
	}

	private effectiveValue(entry: BasesEntry, propertyId: BasesPropertyId): string | null {
		if (this.overrides.has(entry.file.path)) {
			return this.overrides.get(entry.file.path) ?? null;
		}
		return this.readText(entry, propertyId) || null;
	}

	private resolveColumns(groups: Group[]): string[] {
		const configured = this.readColumns();
		const observed = groups.map((group) => group.key);
		const result: string[] = [];
		[...configured, ...observed].forEach((value) => {
			if (!result.includes(value)) result.push(value);
		});
		return result;
	}

	private readColumns(): string[] {
		const value = this.config.get('spikeColumns');
		if (Array.isArray(value)) {
			return value
				.map(String)
				.map((item) => item.trim())
				.filter(Boolean);
		}
		if (typeof value === 'string') {
			return value
				.split(/[\n,]/)
				.map((item) => item.trim())
				.filter(Boolean);
		}
		return [];
	}

	private readColors(): Record<string, string> {
		const value = this.config.get('spikeColors');
		if (isRecord(value)) return value as Record<string, string>;
		if (typeof value === 'string') {
			try {
				const parsed: unknown = JSON.parse(value);
				if (isRecord(parsed)) return parsed as Record<string, string>;
			} catch {
				// ignore
			}
		}
		return {};
	}

	private cycleColor(column: string): void {
		const current = this.colors[column];
		const index = current ? COLORS.indexOf(current) : -1;
		const next = COLORS[(index + 1) % COLORS.length];
		this.colors = { ...this.colors, [column]: next };
		this.config.set('spikeColors', JSON.stringify(this.colors));
		this.log(`config.set spikeColors: ${column} -> ${next}`);
		this.render();
	}

	private buildSubtaskIndex(): {
		nestedPaths: Set<string>;
		childrenByParent: Map<string, BasesEntry[]>;
	} {
		const entries = this.data?.data ?? [];
		const keyToEntry = new Map<string, BasesEntry>();
		entries.forEach((entry) => {
			const key = this.readText(entry, 'note.key');
			if (key) keyToEntry.set(key, entry);
		});

		const childrenByParent = new Map<string, BasesEntry[]>();
		const nestedPaths = new Set<string>();
		entries.forEach((entry) => {
			const parentKey = this.readText(entry, 'note.parent_key');
			if (!parentKey || !keyToEntry.has(parentKey)) return;
			const bucket = childrenByParent.get(parentKey) ?? [];
			bucket.push(entry);
			childrenByParent.set(parentKey, bucket);
			nestedPaths.add(entry.file.path);
		});

		if (nestedPaths.size > 0) this.log(`nested ${nestedPaths.size} subtask(s)`);
		return { nestedPaths, childrenByParent };
	}

	private readText(entry: BasesEntry, propertyId: BasesPropertyId): string {
		try {
			const text = entry.getValue(propertyId)?.toString().trim() ?? '';
			return text === 'null' || text === 'undefined' ? '' : text;
		} catch {
			return '';
		}
	}

	private async handleDrop(event: DragEvent, targetColumn: string): Promise<void> {
		event.preventDefault();
		const path = event.dataTransfer?.getData('text/plain') ?? '';
		if (!path) {
			this.log('drop: no path in dataTransfer');
			return;
		}

		const entry = (this.data?.data ?? []).find((item) => item.file.path === path);
		if (!entry) {
			this.log(`drop: entry not found ${path}`);
			return;
		}

		await this.moveEntry(entry, targetColumn);
	}

	private async moveEntry(entry: BasesEntry, targetColumn: string): Promise<void> {
		const file = this.app.vault.getFileByPath(entry.file.path);
		if (!(file instanceof TFile)) {
			this.log(`drop: file not found ${entry.file.path}`);
			return;
		}

		const groupByProperty = this.config.getAsPropertyId('groupByProperty') ?? 'note.status';
		const parsed = parsePropertyId(groupByProperty);
		if (parsed.type !== 'note') {
			new Notice(`[spike] cannot write ${groupByProperty}: only note properties`);
			this.log(`drop rejected: ${groupByProperty} is not a note property`);
			return;
		}

		const newValue = targetColumn === UNCATEGORIZED ? null : targetColumn;
		try {
			await this.app.fileManager.processFrontMatter(file, (frontmatter) => {
				if (newValue === null) delete frontmatter[parsed.name];
				else frontmatter[parsed.name] = newValue;
			});
			this.overrides.set(entry.file.path, newValue);
			const message = `[spike] ${file.basename}: ${parsed.name} = ${newValue ?? '(empty)'}`;
			this.log(message);
			new Notice(message);
			this.render();
		} catch (error) {
			const message = `[spike] drop failed: ${(error as Error).message}`;
			this.log(message);
			new Notice(message);
		}
	}

	static async simulateMove(): Promise<void> {
		const view = KanbanSpikeView.activeView;
		if (!view) {
			new Notice('[spike] no active Kanban spike view');
			return;
		}
		const entries = view.data?.data ?? [];
		const entry = entries.find((item) => view.readText(item, 'note.status') !== 'Done') ?? entries[0];
		if (!entry) {
			new Notice('[spike] no entries to move');
			return;
		}
		new Notice(`[spike] simulate drop ${entry.file.basename} -> Done`);
		await view.moveEntry(entry, 'Done');
	}

	static async moveByKey(key: string, targetColumn: string, includeChildren = false): Promise<void> {
		const view = KanbanSpikeView.activeView;
		if (!view) {
			new Notice('[spike] no active Kanban spike view');
			return;
		}
		const entries = view.data?.data ?? [];
		const entry = entries.find((item) => view.readText(item, 'note.key') === key);
		if (!entry) {
			new Notice(`[spike] issue ${key} not found in the view`);
			return;
		}
		const children = includeChildren
			? entries.filter((item) => view.readText(item, 'note.parent_key') === key)
			: [];
		new Notice(`[spike] move ${key} -> ${targetColumn}${includeChildren ? ` (+${children.length} child)` : ''}`);
		await view.moveEntry(entry, targetColumn);
		for (const child of children) {
			await view.moveEntry(child, targetColumn);
		}
	}

	static cycleAllColors(): void {
		const view = KanbanSpikeView.activeView;
		if (!view) {
			new Notice('[spike] no active Kanban spike view');
			return;
		}
		const columns = view.resolveColumns(view.resolveGroups(view.data?.data ?? []));
		view.colors = {};
		columns.forEach((column, index) => {
			view.colors[column] = COLORS[index % COLORS.length];
		});
		view.config.set('spikeColors', JSON.stringify(view.colors));
		view.log(`config.set spikeColors for ${columns.length} columns`);
		new Notice(`[spike] colors applied to ${columns.length} columns`);
		view.render();
	}

	private seedConfigOnce(): void {
		if (this.seeded) return;
		this.seeded = true;
		window.setTimeout(() => {
			if (!this.config.get('spikeColumns')) {
				this.config.set('spikeColumns', DEFAULT_COLUMNS);
				this.log('config.set spikeColumns = default');
			}
			if (!this.config.get('spikeProbe')) {
				const value = new Date().toISOString();
				this.config.set('spikeProbe', value);
				this.log(`config.set spikeProbe = ${value}`);
			}
			this.render();
		}, 0);
	}

	private renderLog(): void {
		const details = this.rootEl.createEl('details');
		applyStyles(details, { marginTop: '4px', fontSize: '11px', opacity: '0.85' });
		details.createEl('summary', { text: `spike log (${this.logLines.length})` });
		if (this.logLines.length === 0) {
			details.createDiv({ text: 'no messages yet' });
			return;
		}
		this.logLines.forEach((line) => details.createDiv({ text: line }));
	}

	private log(message: string): void {
		const line = `${new Date().toLocaleTimeString()} ${message}`;
		this.logLines.unshift(line);
		this.logLines = this.logLines.slice(0, 12);
		console.log('[kanban-spike]', message);
	}

	static getViewOptions(): BasesAllOptions[] {
		return [
			{
				type: 'property',
				key: 'groupByProperty',
				displayName: 'Group by (override)',
				filter: (propertyId) => !propertyId.startsWith('file.'),
			},
			{
				type: 'property',
				key: 'cardTitleProperty',
				displayName: 'Card title property',
				default: 'note.summary',
				filter: (propertyId) => !propertyId.startsWith('file.'),
			},
			{
				type: 'multitext',
				key: 'spikeColumns',
				displayName: 'Columns (one per line)',
				default: DEFAULT_COLUMNS,
			},
			{
				type: 'toggle',
				key: 'spikeNestSubtasks',
				displayName: 'Nest subtasks by parent_key',
				default: true,
			},
		];
	}
}

export function registerKanbanSpike(plugin: JiraPlugin): void {
	const anyPlugin = plugin as unknown as {
		registerBasesView?: (id: string, registration: BasesViewRegistration) => boolean;
	};
	if (typeof anyPlugin.registerBasesView !== 'function') {
		console.warn('[kanban-spike] registerBasesView is not available');
		return;
	}

	const registration: BasesViewRegistration = {
		name: 'Kanban (spike)',
		icon: 'columns',
		factory: (controller, containerEl) => new KanbanSpikeView(controller, containerEl),
		options: () => KanbanSpikeView.getViewOptions(),
	};

	anyPlugin.registerBasesView(KANBAN_SPIKE_VIEW_TYPE, registration);
	plugin.addCommand({
		id: 'open-kanban-spike',
		name: 'Open Kanban spike base',
		callback: () => {
			void plugin.app.workspace.openLinkText('spike-kanban.base', '', false);
		},
	});
	plugin.addCommand({
		id: 'kanban-spike-simulate-move',
		name: 'Kanban spike: simulate dropping a card to Done',
		callback: () => {
			void KanbanSpikeView.simulateMove();
		},
	});
	plugin.addCommand({
		id: 'kanban-spike-cycle-colors',
		name: 'Kanban spike: cycle column colors',
		callback: () => {
			KanbanSpikeView.cycleAllColors();
		},
	});
	plugin.addCommand({
		id: 'kanban-spike-move-child',
		name: 'Kanban spike: move child SPIKE-5 to Done',
		callback: () => {
			void KanbanSpikeView.moveByKey('SPIKE-5', 'Done');
		},
	});
	plugin.addCommand({
		id: 'kanban-spike-move-parent',
		name: 'Kanban spike: move parent SPIKE-1 to Review',
		callback: () => {
			void KanbanSpikeView.moveByKey('SPIKE-1', 'Review');
		},
	});
	plugin.addCommand({
		id: 'kanban-spike-move-parent-with-children',
		name: 'Kanban spike: move parent SPIKE-1 + children to In Progress',
		callback: () => {
			void KanbanSpikeView.moveByKey('SPIKE-1', 'In Progress', true);
		},
	});
	new Notice('[kanban-spike] view registered');
	console.log('[kanban-spike] registered', KANBAN_SPIKE_VIEW_TYPE);
}
