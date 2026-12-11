import { Modal, Setting } from 'obsidian';
import type JiraPlugin from '../../main';
import { inspectorLayout } from '../../kanban/inspectorLayout';
import { ConfirmModal } from '../../modals/ConfirmModal';
import { useTranslations } from '../../localization/translator';
import { builtinCatalog, copyBuiltinMapping, type BuiltinMappingDraft } from './builtinCatalog';
import { mappingSettingsSnapshot, readMappingRecords } from './mappingRecords';

const t = useTranslations('settings.authoring').t;

export class BuiltinCatalogModal extends Modal {
	private confirmation?: ConfirmModal;
	private closed = false;
	constructor(
		private plugin: JiraPlugin,
		private copy: (draft: BuiltinMappingDraft) => void,
		private closedCallback: () => void,
	) {
		super(plugin.app);
	}
	onOpen(): void {
		this.setTitle(t('catalog_title'));
		this.modalEl.addClass('jira-mapping-catalog', 'jira-sync-settings', 'is-compact');
		const { list, footer } = inspectorLayout(this, { wide: true });
		list.createEl('p', { text: t('catalog_hint'), cls: 'setting-item-description' });
		let selected = builtinCatalog[0];
		let targetName = selected?.fieldName ?? '';
		const picker = new Setting(list).setName(t('catalog_mapping'));
		const name = new Setting(list).setName(t('field_name')).setDesc(t('catalog_name_hint'));
		let nameInput: HTMLInputElement;
		name.addText((text) => {
			nameInput = text.inputEl;
			text.setValue(targetName).onChange((value) => {
				targetName = value;
			});
			text.inputEl.dataset.mapping = 'catalog-name';
			text.inputEl.setAttribute('aria-label', t('field_name'));
		});
		const tag = list.createEl('p', { cls: 'setting-item-description' });
		const sources = list.createDiv('mapping-catalog-sources');
		const render = (): void => {
			sources.empty();
			if (!selected) return;
			tag.setText(`${t('jira_field_tag')}: ${selected.jiraFieldName || selected.fieldName}`);
			for (const direction of ['fromJira', 'toJira'] as const) {
				const panel = sources.createDiv();
				panel.createEl('h3', { text: t(direction === 'fromJira' ? 'from_jira' : 'to_jira') });
				const pre = panel.createEl('pre', { cls: 'value-display' });
				pre.createEl('code', { text: selected[direction] });
				pre.tabIndex = 0;
				pre.setAttribute('aria-label', t(direction === 'fromJira' ? 'from_jira' : 'to_jira'));
				pre.dataset.catalogSource = direction;
			}
		};
		picker.addDropdown((dropdown) => {
			for (const entry of builtinCatalog) dropdown.addOption(entry.fieldName, entry.fieldName);
			dropdown.setValue(targetName).onChange((value) => {
				selected = builtinCatalog.find((entry) => entry.fieldName === value)!;
				targetName = selected.fieldName;
				nameInput.value = targetName;
				render();
			});
			dropdown.selectEl.dataset.mapping = 'catalog-select';
			dropdown.selectEl.setAttribute('aria-label', t('catalog_mapping'));
		});
		render();
		const actions = new Setting(footer);
		actions.addButton((button) => {
			button.setButtonText(t('catalog_copy')).setCta().setDisabled(!selected).onClick(() => {
				if (this.closed || this.confirmation || !selected) return;
				const draft = copyBuiltinMapping(
					selected,
					targetName,
					readMappingRecords(this.plugin),
					mappingSettingsSnapshot(this.plugin.settings.fieldMapping),
				);
				const open = (): void => {
					if (this.closed) return;
					this.close();
					this.copy(draft);
				};
				if (draft.originalName === null) open();
				else {
					this.confirmation = new ConfirmModal(
						this.app,
						t('catalog_replace_question', { name: targetName }),
						open,
						() => {
							this.confirmation = undefined;
						},
						{
							title: t('catalog_replace'),
							confirm: t('catalog_replace'),
							cancel: t('cancel'),
							onDismiss: () => {
								this.confirmation = undefined;
							},
						},
					);
					this.confirmation.open();
				}
			});
			button.buttonEl.dataset.mapping = 'catalog-copy';
		});
		actions.addButton((button) => {
			button.setButtonText(t('close')).onClick(() => this.close());
			button.buttonEl.dataset.mapping = 'catalog-close';
		});
	}
	onClose(): void {
		this.closed = true;
		this.confirmation?.close();
		this.contentEl.empty();
		this.closedCallback();
	}
}
