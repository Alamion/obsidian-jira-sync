import { Component, Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';
import type { BoardDiagnosticModel, DiagnosticNote } from './boardDiagnostics';
import { diagnosticMessage } from './diagnosticMessages';
import { useTranslations } from '../localization/translator';
import { inspectorLayout } from './inspectorLayout';
import { inspectorNoteInfo, inspectorNoteRow, type InspectorNoteInfo } from './inspectorNoteRow';

const t = useTranslations('kanban').t;
export interface BoardDiagnosticsContext {
	path?: string;
	read(): BoardDiagnosticModel;
	open(note: DiagnosticNote): Promise<boolean>;
	describe?(path: string): InspectorNoteInfo;
	settings?: () => void;
	refresh?: () => Promise<void>;
	refreshStatuses?: (notes: readonly DiagnosticNote[]) => void;
	closed(): void;
}

export class BoardDiagnosticsModal extends Modal {
	private owner: Component | null = null;
	private rowsOwner: Component | null = null;
	private alive = false;
	private refreshing = false;
	private query = '';
	private exactPath: string | undefined;
	private selected = '';
	private page = 0;
	private readonly pageSize = 8;
	private select: HTMLSelectElement | null = null;
	private filteredNotes: DiagnosticNote[] = [];
	private statusButton: HTMLButtonElement | null = null;
	private readonly summary = document.createElement('p');
	private readonly rows = document.createElement('div');
	private readonly pages = document.createElement('div');
	private readonly message = document.createElement('div');
	constructor(
		app: App,
		private readonly context: BoardDiagnosticsContext,
	) {
		super(app);
		this.query = context.path ?? '';
		this.exactPath = context.path;
	}
	onOpen(): void {
		this.alive = true;
		this.owner = new Component();
		this.owner.load();
		this.setTitle(t('v2.diagnostics.title'));
		this.contentEl.classList.add('jira-kanban-diagnostics');
		const { controls, list, footer } = inspectorLayout(this);
		controls.append(this.summary);
		this.summary.title = t('v2.diagnostics.scope');
		new Setting(controls).setName(t('v2.diagnostics.filter')).addDropdown((dropdown) => {
			this.select = dropdown.selectEl;
			dropdown.selectEl.setAttribute('aria-label', t('v2.diagnostics.filter'));
			dropdown.onChange((value) => {
				if (this.alive) {
					this.selected = value;
					this.page = 0;
					this.renderRows();
				}
			});
		});
		new Setting(controls).setName(t('v2.diagnostics.search')).addSearch((search) => {
			search.setValue(this.query);
			search.inputEl.setAttribute('aria-label', t('v2.diagnostics.search'));
			search.inputEl.dataset.diagnosticSearch = '';
			search.onChange((value) => {
				if (this.alive) {
					this.query = value;
					this.exactPath = undefined;
					this.page = 0;
					this.renderRows();
				}
			});
		});
		this.rows.className = 'jira-kanban-diagnostic-notes';
		this.pages.className = 'jira-kanban-diagnostic-pages';
		this.message.className = 'jira-kanban-layout-message';
		this.message.setAttribute('role', 'status');
		list.append(this.rows);
		footer.append(this.pages, this.message);
		const actions = new Setting(footer);
		if (this.context.refreshStatuses)
			actions.addButton((button) => {
				this.statusButton = button.buttonEl;
				button.setButtonText(t('v2.status-refresh.filtered'));
				button.buttonEl.dataset.action = 'refresh-filtered-statuses';
				button.onClick(() => {
					if (!this.alive || !this.filteredNotes.length) return;
					const notes = [...this.filteredNotes];
					this.close();
					this.context.refreshStatuses?.(notes);
				});
			});
		if (this.context.settings)
			actions.addButton((button) => {
				button.setButtonText(t('v2.settings'));
				button.setTooltip(t('v2.diagnostics.binding-help'));
				button.buttonEl.dataset.action = 'diagnostics-settings';
				button.onClick(() => {
					if (this.alive) {
						this.close();
						this.context.settings?.();
					}
				});
			});
		if (this.context.refresh)
			actions.addButton((button) => {
				button.setButtonText(t('refresh'));
				button.setTooltip(t('v2.diagnostics.refresh-help'));
				button.buttonEl.dataset.action = 'refresh-diagnostics';
				button.onClick(async () => {
					if (!this.alive || this.refreshing) return;
					this.refreshing = true;
					button.setDisabled(true);
					try {
						await this.context.refresh?.();
						if (this.alive) {
							this.message.textContent = '';
							this.update();
						}
					} catch {
						if (this.alive) this.message.textContent = t('v2.diagnostics.refresh-failed');
					} finally {
						this.refreshing = false;
						if (this.alive) button.setDisabled(false);
					}
				});
			});
		this.update();
	}
	update(): void {
		if (!this.alive || !this.select) return;
		const model = this.context.read();
		this.select.replaceChildren();
		const all = document.createElement('option');
		all.value = '';
		all.textContent = t('v2.diagnostics.all');
		this.select.append(all);
		for (const group of model.groups) {
			const option = document.createElement('option');
			option.value = group.id;
			option.textContent =
				diagnosticMessage(group) +
				' · ' +
				t('v2.diagnostics.group-count', { count: group.noteCount, hidden: group.hiddenCount });
			this.select.append(option);
		}
		if (!model.groups.some((group) => group.id === this.selected)) this.selected = '';
		this.select.value = this.selected;
		this.summary.textContent = t('v2.diagnostics.summary', {
			count: model.notes.length,
			groups: model.groups.length,
			hidden: model.notes.filter((note) => !note.onBoard).length,
		});
		this.renderRows();
	}
	private renderRows(): void {
		if (!this.alive || !this.owner) return;
		if (this.rowsOwner) this.owner.removeChild(this.rowsOwner);
		const owner = this.owner.addChild(new Component());
		this.rowsOwner = owner;
		this.rows.replaceChildren();
		this.pages.replaceChildren();
		const scope = document.createElement('p');
		scope.className = 'setting-item-description';
		scope.textContent = t('v2.diagnostics.scope');
		this.rows.append(scope);
		const model = this.context.read(),
			query = this.query.trim().toLowerCase();
		const groups = model.groups.filter((group) => !this.selected || group.id === this.selected);
		for (const group of groups.filter((group) => group.board)) {
			const row = new Setting(this.rows)
				.setName(diagnosticMessage(group))
				.setDesc(t('v2.diagnostics.configuration-help'));
			row.settingEl.dataset.boardDiagnostic = group.code;
		}
		const notes = model.notes.filter(
			(note) =>
				(!this.exactPath || note.path === this.exactPath) &&
				(!this.selected || note.causes.some((cause) => cause.id === this.selected)) &&
				(!query ||
					[
						note.path,
						note.issueKey,
						this.context.describe?.(note.path).title,
						this.context.describe?.(note.path).status,
						...note.causes.map(diagnosticMessage),
					]
						.join('\n')
						.toLowerCase()
						.includes(query)),
		);
		const pageCount = Math.max(1, Math.ceil(notes.length / this.pageSize));
		this.filteredNotes = notes;
		if (this.statusButton) this.statusButton.disabled = !notes.length;
		this.page = Math.min(this.page, pageCount - 1);
		for (const note of notes.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize)) {
			const causes = note.causes.filter((cause) => !this.selected || cause.id === this.selected);
			const info = this.context.describe?.(note.path) ?? {
				...inspectorNoteInfo(note.path),
				issueKey: note.issueKey,
			};
			const row = inspectorNoteRow(
				this.rows,
				owner,
				info,
				[
					note.onBoard ? t('v2.diagnostics.on-board') : t('v2.diagnostics.hidden'),
					...causes.map(diagnosticMessage),
					...new Set(
						causes
							.filter((cause) => cause.issueKey && cause.connectionId)
							.map((cause) =>
								t('v2.diagnostics.captured', {
									key: cause.issueKey!,
									connection: cause.connectionId!,
								}),
							),
					),
				].filter(Boolean),
				() => {
					void this.context.open(note).then(
						(opened) => {
							if (!this.alive) return;
							if (opened) this.close();
							else this.message.textContent = t('v2.diagnostics.stale');
						},
						() => {
							if (this.alive) this.message.textContent = t('v2.diagnostics.stale');
						},
					);
				},
			);
			row.dataset.diagnosticPath = note.path;
			row.dataset.action = 'open-diagnostic-note';
		}
		if (!notes.length) {
			const empty = document.createElement('p');
			empty.textContent = t('v2.diagnostics.empty');
			this.rows.append(empty);
		}
		const label = document.createElement('span');
		label.textContent = t('v2.diagnostics.page', { page: this.page + 1, pages: pageCount, count: notes.length });
		this.pages.append(label);
		for (const [label, step] of [
			['v2.diagnostics.previous', -1],
			['v2.diagnostics.next', 1],
		] as const) {
			const button = document.createElement('button');
			button.textContent = t(label);
			button.disabled = this.page + step < 0 || this.page + step >= pageCount;
			owner.registerDomEvent(button, 'click', () => {
				this.page += step;
				this.renderRows();
			});
			this.pages.append(button);
		}
	}
	onClose(): void {
		this.alive = false;
		this.owner?.unload();
		this.owner = null;
		this.rowsOwner = null;
		this.contentEl.replaceChildren();
		this.context.closed();
	}
}
