import { Component, Modal, Notice, Setting } from 'obsidian';
import type { App, TFile } from 'obsidian';
import type { Scalar } from '../../interfaces/kanban';
import { inspectorLayout } from '../inspectorLayout';
import { useTranslations } from '../../localization/translator';
import { moveReason } from '../moveMessages';
import { creationSourceProblem } from './localCard';

const t = useTranslations('kanban').t;
export interface LocalCardContext {
	jira?(): void;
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
	constructor(
		app: App,
		private readonly context: LocalCardContext,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		const owner = (this.owner = new Component());
		owner.load();
		this.setTitle(t('v2.creation.local-title'));
		this.modalEl.classList.add('jira-kanban-create-modal', 'is-compact');
		const { controls, list, footer } = inspectorLayout(this);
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
		if (this.context.jira)
			buttons.addButton((button) => {
				button.buttonEl.dataset.action = 'open-jira-creation';
				button.setButtonText(t('v2.creation.jira-instead')).onClick(() => {
					this.close();
					this.context.jira?.();
				});
			});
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
				this.saving = true;
				button.setDisabled(true);
				form.disabled = true;
				try {
					const result = await this.context.create(name, this.context.folder, value);
					if (!this.alive) return;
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
							if (this.alive) this.close();
						}),
					);
				} catch (error) {
					if (this.alive) {
						new Notice(moveReason(error instanceof Error ? error.message : 'creation-failed'));
						button.setDisabled(false);
						form.disabled = false;
						this.saving = false;
					}
				}
			});
		});
	}
	onClose(): void {
		this.alive = false;
		this.owner?.unload();
		this.owner = null;
		this.contentEl.empty();
	}
}
