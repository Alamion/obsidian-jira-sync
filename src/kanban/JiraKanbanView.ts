import { Component } from 'obsidian';
import type { BasesView, QueryController } from 'obsidian';
import type { BoardConfigV1, CardSnapshot } from '../interfaces/kanban';
import {
	getGrouping,
	getPropertyOrder,
	parseBoardConfig,
	patchBoardConfig,
	resetLegacyGroupOrder,
	scalarId,
	normalizeProperty,
} from './boardConfig';
import type { BoardModel, BoardSnapshot } from './boardModel';
import { buildBoard, snapshotResults } from './boardModel';
import { KanbanCard } from './cardRenderer';
import { KanbanColumnsModal } from '../modals/kanbanColumns';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;
interface ColumnShell {
	component: Component;
	el: HTMLElement;
	body: HTMLElement;
	title: HTMLElement;
	count: HTMLElement;
	toggle: HTMLButtonElement;
	empty: HTMLElement;
}

/** Called by the capability wrapper; importing this module never evaluates a Bases subclass. */
export function createJiraKanbanViewClass(
	Base: typeof BasesView,
	resolveJiraBaseUrl: (card: CardSnapshot) => string | undefined = () => undefined,
): new (controller: QueryController, containerEl: HTMLElement) => BasesView {
	return class JiraKanbanView extends Base {
		type = 'jira-kanban';
		private root = document.createElement('div');
		private warning = document.createElement('div');
		private boardEl = document.createElement('div');
		private columnsButton = document.createElement('button');
		private columns = new Map<string, ColumnShell>();
		private cards = new Map<string, KanbanCard>();
		private latest: { snapshot: BoardSnapshot; config: BoardConfigV1; readOnly: boolean } | null = null;
		private frame: number | null = null;
		private disposed = false;
		private legacyReset = false;

		constructor(controller: QueryController, containerEl: HTMLElement) {
			super(controller);
			this.root.className = 'jira-kanban';
			this.warning.className = 'jira-kanban-warning';
			this.warning.setAttribute('role', 'status');
			this.boardEl.className = 'jira-kanban-board';
			this.columnsButton.textContent = t('columns');
			this.columnsButton.dataset.action = 'columns';
			const toolbar = document.createElement('div');
			toolbar.className = 'jira-kanban-toolbar';
			toolbar.append(this.columnsButton);
			this.root.append(toolbar, this.warning, this.boardEl);
			containerEl.append(this.root);
			this.registerDomEvent(this.columnsButton, 'click', () => {
				new KanbanColumnsModal(this.app, this.config, this.allProperties, () => this.onDataUpdated()).open();
			});
			this.registerEvent(
				this.app.vault.on('rename', (file, oldPath) => {
					const parsed = parseBoardConfig(this.config.get('jiraKanban'));
					if (
						!parsed.readOnly &&
						parsed.config.connectionBindings.some((binding) => binding.path === oldPath)
					) {
						this.saveBindings((board) => {
							for (const binding of board.connectionBindings)
								if (binding.path === oldPath) binding.path = file.path;
						});
					}
				}),
			);
			this.registerEvent(
				this.app.vault.on('delete', (file) => {
					const parsed = parseBoardConfig(this.config.get('jiraKanban'));
					if (
						!parsed.readOnly &&
						parsed.config.connectionBindings.some((binding) => binding.path === file.path)
					) {
						this.saveBindings((board) => {
							board.connectionBindings = board.connectionBindings.filter(
								(binding) => binding.path !== file.path,
							);
						});
					}
				}),
			);
			this.register(() => {
				this.disposed = true;
				if (this.frame !== null) cancelAnimationFrame(this.frame);
				this.frame = null;
				this.latest = null;
				this.cards.clear();
				this.columns.clear();
				this.root.remove();
			});
		}
		private saveBindings(patch: (board: BoardConfigV1) => void): void {
			try {
				patchBoardConfig(this.config, patch);
			} catch {
				this.warning.textContent = t('save-error');
			}
		}
		onDataUpdated(): void {
			if (this.disposed) return;
			try {
				if (resetLegacyGroupOrder(this.config)) {
					this.legacyReset = true;
					this.latest = null;
					this.warning.textContent = t('legacy-group-order');
					return;
				}
				const parsed = parseBoardConfig(this.config.get('jiraKanban'));
				const grouping = getGrouping(this.config, parsed.config);
				const snapshot = snapshotResults(
					this.data,
					parsed.config,
					grouping.property,
					getPropertyOrder(this.config, parsed.config),
				);
				this.latest = { snapshot, config: parsed.config, readOnly: parsed.readOnly };
				// Render Values synchronously; neither this view nor the card retains the native entries.
				for (const entry of this.data.data) {
					const card = snapshot.cards.get(entry.file.path);
					if (!card) continue;
					const context = {
						app: this.app,
						values: new Map(
							card.properties.map(({ property }) => {
								try {
									return [property, entry.getValue(normalizeProperty(property))] as const;
								} catch {
									return [property, null] as const;
								}
							}),
						),
						jiraBaseUrl: resolveJiraBaseUrl(card),
					};
					const rendered = this.cards.get(card.cardId);
					if (rendered) rendered.update(card, context);
					else
						this.cards.set(
							card.cardId,
							this.addChild(new KanbanCard(card, (path) => this.openNote(path), context)),
						);
				}

				this.warning.textContent = parsed.warning
					? t(parsed.warning)
					: this.legacyReset
						? t('legacy-group-order')
						: '';
				this.columnsButton.disabled = parsed.readOnly;
				this.scheduleRender();
			} catch {
				this.warning.textContent = t('save-error');
			}
		}
		private openNote(path: string): void {
			const current = this.latest?.snapshot.cards.get(path);
			if (
				!this.disposed &&
				current &&
				this.cards.has(path) &&
				this.app.vault.getFileByPath(path) === current.file
			)
				void this.app.workspace.openLinkText(path, '', false);
		}
		private scheduleRender(): void {
			if (this.frame !== null) return;
			this.frame = requestAnimationFrame(() => {
				this.frame = null;
				if (this.disposed || !this.latest) return;
				const { snapshot, readOnly } = this.latest;
				let { config } = this.latest;
				try {
					if (
						!readOnly &&
						!Object.prototype.hasOwnProperty.call(config.columnsByProperty, snapshot.property)
					) {
						const values = new Map<string, string | number | boolean>();
						for (const card of snapshot.cards.values())
							if (card.actualGroupValue.kind === 'scalar')
								values.set(scalarId(card.actualGroupValue.value), card.actualGroupValue.value);
						config = patchBoardConfig(this.config, (board) => {
							if (!Object.prototype.hasOwnProperty.call(board.columnsByProperty, snapshot.property))
								board.columnsByProperty[snapshot.property] = [...values.values()].map(
									(value, index) => ({
										id: `column-${index}`,
										value,
										label: String(value),
										collapsed: false,
										wipLimit: null,
									}),
								);
						});
					}
				} catch {
					this.warning.textContent = t('save-error');
				}
				this.root.dataset.groupProperty = snapshot.property;
				this.render(buildBoard(snapshot, config), snapshot.property, readOnly);
			});
		}
		private render(model: BoardModel, property: string, readOnly: boolean): void {
			const liveCards = new Set(model.cards.keys());
			for (const [id, shell] of this.cards)
				if (!liveCards.has(id)) {
					this.removeChild(shell);
					this.cards.delete(id);
				}
			const liveColumns = new Set(model.columns.map((column) => JSON.stringify([property, column.id])));
			for (const [id, shell] of this.columns)
				if (!liveColumns.has(id)) {
					this.removeChild(shell.component);
					this.columns.delete(id);
				}
			for (const column of model.columns) {
				const columnKey = JSON.stringify([property, column.id]);
				let shell = this.columns.get(columnKey);
				if (!shell) {
					const component = this.addChild(new Component());
					const el = document.createElement('section');
					el.className = 'jira-kanban-column';
					el.dataset.columnId = column.id;
					const header = document.createElement('header');
					const title = document.createElement('span');
					title.className = 'jira-kanban-column-title';
					const count = document.createElement('span');
					count.className = 'jira-kanban-count';
					const toggle = document.createElement('button');
					toggle.dataset.action = 'toggle';
					const body = document.createElement('div');
					body.className = 'jira-kanban-column-body';
					const empty = document.createElement('div');
					empty.className = 'jira-kanban-empty';
					empty.textContent = t('empty-column');
					body.append(empty);
					header.append(title, count, toggle);
					el.append(header, body);
					component.registerDomEvent(toggle, 'click', () => {
						try {
							patchBoardConfig(this.config, (board) => {
								const definition = board.columnsByProperty[property]?.find(
									(item) => item.id === column.id,
								);
								if (definition) definition.collapsed = !definition.collapsed;
							});
							this.onDataUpdated();
						} catch {
							this.warning.textContent = t('save-error');
						}
					});
					component.register(() => el.remove());
					shell = { component, el, body, title, count, toggle, empty };
					this.columns.set(columnKey, shell);
				}
				const label =
					column.kind === 'configured'
						? column.label
						: column.kind === 'unlisted'
							? t('unlisted')
							: t('no-value');
				shell.el.dataset.label = label;
				shell.el.dataset.kind = column.kind;
				shell.title.textContent = label;
				shell.count.textContent = String(column.totalCount);
				shell.toggle.textContent = column.collapsed ? t('expand') : t('collapse');
				shell.toggle.hidden = column.kind !== 'configured';
				shell.toggle.disabled = readOnly;
				shell.toggle.setAttribute('aria-expanded', String(!column.collapsed));
				shell.el.classList.toggle('is-collapsed', column.collapsed);
				shell.body.hidden = column.collapsed;
				shell.empty.hidden = column.totalCount !== 0;
				shell.el.style.setProperty('--jira-kanban-accent', column.color ?? 'var(--text-muted)');
				this.boardEl.append(shell.el);
				for (const id of column.cardIds) {
					const rendered = this.cards.get(id);
					if (!rendered) continue;
					shell.body.append(rendered.el);
				}
			}
		}
	};
}
