import { Component, Modal, Notice, Setting } from 'obsidian';
import type { App, TFile, DropdownComponent } from 'obsidian';
import type { Scalar } from '../../interfaces/kanban';
import { inspectorLayout } from '../inspectorLayout';
import { useTranslations } from '../../localization/translator';
import { moveReason } from '../moveMessages';
import { creationSourceProblem } from './localCard';
import { JiraCardForm, type JiraCardContext } from './JiraCardForm';
import type { BoardIssueImportResult } from './boardIssueImport';

const t = useTranslations('kanban').t;
export interface LocalCardContext {
	jira?(): JiraCardContext | undefined;
	issueImport?: {
		connections: readonly { id: string; name: string }[];
		connectionId: string;
		submit(connectionId: string, key: string, name: string, active: () => boolean): Promise<BoardIssueImportResult>;
	};
	column: string;
	folder: string;
	sourceRevision?: string;
	templatePath: string;
	values: readonly Scalar[];
	create(name: string, folder: string, value: Scalar | undefined): Promise<{ file: TFile; placed: boolean }>;
	open(file: TFile): Promise<void>;
}
export class LocalCardModal extends Modal {
	private owner: Component | null = null;
	private alive = false;
	private saving = false;
	private generation = 0;
	private modeSelect: DropdownComponent | undefined;
	private setBusy(value: boolean): void {
		this.saving = value;
		this.modeSelect?.setDisabled(value);
	}
	constructor(
		app: App,
		private readonly context: LocalCardContext,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		const generation = ++this.generation;
		this.setBusy(false);
		const owner = (this.owner = new Component());
		owner.load();
		this.setTitle(t('v2.creation.add-title'));
		this.modalEl.classList.add('jira-kanban-create-modal', 'is-compact');
		const layout = inspectorLayout(this);
		type Panel = { controls: HTMLElement; list: HTMLElement; footer: HTMLElement };
		const panels = new Map<string, Panel>();
		const panel = (id: string): Panel => {
			const value = {
				controls: layout.controls.createDiv(),
				list: layout.list.createDiv(),
				footer: layout.footer.createDiv(),
			};
			panels.set(id, value);
			return value;
		};
		let jiraForm: JiraCardForm | undefined;
		new Setting(layout.controls).setName(t('v2.creation.mode')).addDropdown((dropdown) => {
			this.modeSelect = dropdown;
			dropdown.selectEl.dataset.creationMode = '';
			for (const mode of ['local', 'jira-create', 'jira-import'])
				dropdown.addOption(mode, t(`v2.creation.mode-${mode}`));
			dropdown.onChange((mode) => {
				if (this.saving) return;
				if (mode === 'jira-create' && !jiraForm) {
					const context = this.context.jira?.();
					const target = panels.get(mode)!;
					if (context) {
						jiraForm = owner.addChild(
							new JiraCardForm(
								this.app,
								{ ...context, busy: (value) => this.setBusy(value) },
								{ ...target, modalEl: this.modalEl, close: () => this.close() },
							),
						);
					} else new Setting(target.list).setDesc(t('v2.creation.mode-unavailable'));
				}
				for (const [id, value] of panels)
					for (const element of Object.values(value)) element.hidden = id !== mode;
				this.modalEl.classList.toggle('is-compact', mode !== 'jira-create');
				this.modalEl.classList.toggle('jira-kanban-jira-create-modal', mode === 'jira-create');
			});
		});
		// Native children are retained while switching modes, preserving each draft.
		const { controls, list, footer } = panel('local');
		panel('jira-create');
		const imported = panel('jira-import');
		this.renderImport(imported);
		for (const [id, value] of panels) for (const element of Object.values(value)) element.hidden = id !== 'local';
		new Setting(controls).setDesc(t('v2.creation.destination', { column: this.context.column }));
		const form = document.createElement('fieldset');
		form.className = 'jira-kanban-creation-form';
		list.append(form);
		let name = '';
		const value = this.context.values[0];
		new Setting(form).setName(t('v2.creation.name')).addText((text) => {
			text.inputEl.dataset.creationName = '';
			text.inputEl.setAttribute('aria-label', t('v2.creation.name'));
			text.onChange((next) => {
				name = next;
			});
		});
		const message = document.createElement('p');
		message.setAttribute('role', 'status');
		footer.append(message);
		const problem =
			this.context.sourceRevision === undefined
				? null
				: creationSourceProblem(this.context.sourceRevision, this.context.folder);
		if (problem) message.textContent = moveReason(problem);
		new Setting(controls).setDesc(
			t('v2.creation.folder-effective', {
				folder: this.context.folder || '/',
			}),
		);
		const buttons = new Setting(footer);
		buttons.addButton((button) => button.setButtonText(t('v2.cancel')).onClick(() => this.close()));
		buttons.addButton((button) => {
			button.setButtonText(t('v2.creation.create-local')).setCta();
			button.setDisabled(!!problem);
			button.buttonEl.dataset.action = 'create-local-card';
			button.onClick(async () => {
				if (this.saving) return;
				if (!name.trim()) {
					message.textContent = t('v2.creation.required');
					return;
				}
				this.setBusy(true);
				button.setDisabled(true);
				form.disabled = true;
				try {
					const result = await this.context.create(name, this.context.folder, value);
					if (!this.alive || this.generation !== generation) return;
					const feedback = t(result.placed ? 'v2.creation.created' : 'v2.creation.created-unplaced', {
						path: result.file.path,
					});
					if (result.placed) {
						new Notice(feedback);
						message.textContent = '';
					} else message.textContent = feedback;
					button.buttonEl.hidden = true;
					buttons.addButton((open) =>
						open.setButtonText(t('v2.creation.open-note')).onClick(async () => {
							await this.context.open(result.file);
							if (this.alive && this.generation === generation) this.close();
						}),
					);
				} catch (error) {
					if (this.alive && this.generation === generation) {
						new Notice(moveReason(error instanceof Error ? error.message : 'creation-failed'));
						button.setDisabled(false);
						form.disabled = false;
						this.setBusy(false);
					}
				}
			});
		});
	}
	private renderImport({
		controls,
		list,
		footer,
	}: {
		controls: HTMLElement;
		list: HTMLElement;
		footer: HTMLElement;
	}): void {
		const context = this.context.issueImport;
		const generation = this.generation;
		const active = (): boolean => this.alive && this.generation === generation;
		new Setting(controls).setDesc(t('v2.creation.folder-effective', { folder: this.context.folder || '/' }));
		if (!context) {
			new Setting(list).setDesc(t('v2.creation.mode-unavailable'));
			new Setting(footer).addButton((button) => button.setButtonText(t('v2.cancel')).onClick(() => this.close()));
			return;
		}
		const form = list.createEl('fieldset', { cls: 'jira-kanban-creation-form' });
		let connection = context.connectionId,
			key = '',
			name = '';
		new Setting(form).setName(t('v2.creation.connection')).addDropdown((dropdown) => {
			for (const option of context.connections) dropdown.addOption(option.id, option.name);
			dropdown.selectEl.dataset.importConnection = '';
			dropdown.setValue(connection).onChange((value) => {
				connection = value;
			});
		});
		new Setting(form).setName(t('v2.creation.import-key')).addText((text) => {
			text.inputEl.dataset.importKey = '';
			text.setPlaceholder('PROJ-123').onChange((value) => {
				key = value;
			});
		});
		new Setting(form).setName(t('v2.creation.name')).addText((text) => {
			text.inputEl.dataset.importName = '';
			text.setPlaceholder(t('v2.creation.import-name-default')).onChange((value) => {
				name = value;
			});
		});
		const message = footer.createEl('p', { attr: { role: 'status' } });
		if (!connection) message.textContent = t('v2.creation.import-no-connection');
		const actions = new Setting(footer);
		actions.addButton((button) => button.setButtonText(t('v2.cancel')).onClick(() => this.close()));
		actions.addButton((button) => {
			button.setButtonText(t('v2.creation.import-action')).setCta().setDisabled(!connection);
			button.buttonEl.dataset.action = 'import-jira-card';
			button.onClick(async () => {
				if (this.saving) return;
				if (!key.trim()) {
					message.textContent = t('v2.creation.import-key-required');
					return;
				}
				this.setBusy(true);
				button.setDisabled(true);
				form.disabled = true;
				try {
					const result = await context.submit(connection, key, name, active);
					if (!active()) return;
					if (result.kind === 'blocked') {
						new Notice(this.importProblem(result.reason, result.mappingField));
						this.setBusy(false);
						button.setDisabled(false);
						form.disabled = false;
						return;
					}
					if (result.kind === 'note-created-unbound')
						message.textContent =
							t('v2.creation.import-partial', { path: result.file.path }) +
							' ' +
							this.importProblem(result.reason, result.mappingField);
					else
						new Notice(
							t(
								result.kind === 'existing'
									? 'v2.creation.import-existing'
									: result.visible === false
										? 'v2.creation.import-not-visible'
										: 'v2.creation.imported',
								{
									path: result.file.path,
								},
							),
						);
					button.buttonEl.hidden = true;
					actions.addButton((open) =>
						open.setButtonText(t('v2.creation.open-note')).onClick(async () => {
							await this.context.open(result.file);
							if (this.alive && this.generation === generation) this.close();
						}),
					);
				} catch {
					if (active()) {
						new Notice(t('v2.creation.import-failed'));
						this.setBusy(false);
						button.setDisabled(false);
						form.disabled = false;
					}
				}
			});
		});
	}
	private importProblem(reason: string, mappingField?: string): string {
		if (reason === 'import-note-changed') return t('v2.creation.import-note-changed');
		if (reason === 'mapping-failed' && mappingField)
			return t('v2.creation.import-mapping-failed', { field: mappingField });
		if (reason === 'import-preferences-unavailable') return t('v2.creation.import-preferences-unavailable');
		if (['issue-note-scope-ambiguous', 'issue-note-already-exists', 'issue-note-scope-mismatch'].includes(reason))
			return t('v2.creation.import-ambiguous');
		const known = moveReason(reason);
		return known === moveReason('kanban-operation-failed') ? t('v2.creation.import-failed') : known;
	}
	onClose(): void {
		this.alive = false;
		this.generation++;
		this.owner?.unload();
		this.owner = null;
		this.contentEl.empty();
	}
}
