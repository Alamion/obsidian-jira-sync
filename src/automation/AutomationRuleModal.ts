import { Component, Modal, Notice, Setting, TFolder } from 'obsidian';
import type { ButtonComponent, TAbstractFile } from 'obsidian';
import type JiraPlugin from '../main';
import { FolderSuggest } from '../settings/components/FolderSuggest';
import { ScheduleEditor } from './scheduleEditor';
import { validAutomationFolder, type AutomationRule } from './automationStore';
import { useTranslations } from '../localization/translator';
import { inspectorLayout } from '../kanban/inspectorLayout';
import { JqlAdditionEditor } from '../kanban/JqlAdditionEditor';

const t = useTranslations('kanban').t;
export class AutomationRuleModal extends Modal {
	private owner: Component | null = null;
	private alive = false;
	private saving = false;
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly rule: AutomationRule | undefined,
		private readonly applied: () => void,
	) {
		super(plugin.app);
	}
	onOpen(): void {
		this.alive = true;
		this.modalEl.classList.add('jira-automation-modal');
		this.setTitle(t(this.rule ? 'automation.edit-title' : 'automation.new-title'));
		const layout = inspectorLayout(this);
		const owner = new Component();
		owner.load();
		this.owner = owner;
		const intro = document.createElement('p');
		intro.textContent = t('automation.draft-help');
		layout.list.append(intro);
		const controls = document.createElement('fieldset');
		controls.className = 'jira-automation-controls';
		layout.list.append(controls);
		let folder = this.rule?.folder ?? '',
			chosen = !!this.rule,
			touched = false,
			apply: ButtonComponent | undefined;
		let schedule: ScheduleEditor | undefined;
		let jqlEditor: JqlAdditionEditor | undefined;
		const folderError = document.createElement('p');
		folderError.className = 'jira-automation-error';
		folderError.setAttribute('role', 'alert');
		folderError.dataset.automationFolderError = '';
		const folderValid = (): boolean => {
			const target = folder === '' ? this.app.vault.getRoot() : this.app.vault.getAbstractFileByPath(folder);
			return chosen && validAutomationFolder(folder, this.app.vault.configDir) && target instanceof TFolder;
		};
		const validate = (): void => {
			const valid = folderValid();
			folderError.textContent = touched && !valid ? t('automation.folder-missing') : '';
			apply?.setDisabled(
				this.saving || !valid || !schedule?.valid || !!(jqlEditor?.value.enabled && !jqlEditor.capture()),
			);
		};
		new Setting(controls)
			.setName(t('automation.folder'))
			.setDesc(t('automation.folder-help'))
			.addSearch((search) => {
				const change = (value: string): void => {
					if (!this.alive) return;
					folder = value;
					chosen = true;
					touched = true;
					validate();
					search.inputEl.setAttribute('aria-invalid', String(!folderValid()));
				};
				search.setValue(folder).setPlaceholder(t('automation.folder-placeholder')).onChange(change);
				search.inputEl.dataset.automationFolder = '';
				search.inputEl.setAttribute('aria-label', t('automation.folder'));
				const suggest = new FolderSuggest(this.app, search.inputEl, change);
				owner.register(() => suggest.close());
				const folderChanged = (file: TAbstractFile): void => {
					if (file instanceof TFolder) {
						suggest.reload();
						validate();
					}
				};
				owner.registerEvent(this.app.vault.on('create', folderChanged));
				owner.registerEvent(this.app.vault.on('delete', folderChanged));
				owner.registerEvent(this.app.vault.on('rename', folderChanged));
			});
		controls.append(folderError);
		jqlEditor = owner.addChild(new JqlAdditionEditor(this.plugin, this.rule?.jqlAddition, validate));
		controls.append(jqlEditor.el);
		schedule = owner.addChild(new ScheduleEditor(this.rule?.cron ?? '0 9 * * *', validate));
		controls.append(schedule.el);
		let catchUp = this.rule?.catchUpOnResume ?? false;
		new Setting(controls)
			.setName(t('automation.catch-up'))
			.setDesc(t('automation.catch-up-help'))
			.addToggle((toggle) => {
				toggle.setValue(catchUp);
				toggle.toggleEl.dataset.automationCatchUp = '';
				toggle.toggleEl.setAttribute('aria-label', t('automation.catch-up'));
				toggle.toggleEl.querySelector('input')?.setAttribute('aria-label', t('automation.catch-up'));
				toggle.onChange((value) => {
					catchUp = value;
				});
			});
		new Setting(layout.footer)
			.addButton((button) => {
				button.setButtonText(t('v2.cancel'));
				button.buttonEl.dataset.action = 'automation-cancel';
				button.onClick(() => this.close());
			})
			.addButton((button) => {
				apply = button;
				button.setButtonText(t('v2.apply')).setCta();
				button.buttonEl.dataset.action = 'automation-apply';
				button.onClick(async () => {
					if (this.saving || !this.alive || !folderValid() || !schedule?.valid || !jqlEditor?.capture())
						return;
					this.saving = true;
					controls.disabled = true;
					validate();
					const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
					try {
						const additions = jqlEditor.value;
						const changes = {
							folder,
							cron: schedule.value,
							catchUpOnResume: catchUp,
							...(this.rule?.jqlAddition || additions.enabled || additions.rows.some((row) => row.jql)
								? { jqlAddition: additions }
								: {}),
						};
						if (this.rule)
							await this.plugin.automation.store.edit(
								this.rule.id,
								this.rule.revision,
								changes,
								Date.now(),
								timezone,
							);
						else
							await this.plugin.automation.store.add(
								Date.now(),
								{ ...changes, enabled: false },
								timezone,
							);
						if (this.alive) {
							this.close();
							new Notice(t('automation.saved'));
							this.applied();
						}
					} catch {
						if (this.alive) new Notice(t('automation.save-failed'));
					} finally {
						this.saving = false;
						if (this.alive) {
							controls.disabled = false;
							validate();
						}
					}
				});
			});
		validate();
	}
	onClose(): void {
		this.alive = false;
		this.owner?.unload();
		this.owner = null;
		this.contentEl.replaceChildren();
	}
}
