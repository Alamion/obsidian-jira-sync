import { Notice, Setting } from 'obsidian';
import type { SettingsComponent, SettingsComponentProps } from '../../interfaces/settingsTypes';
import { useTranslations } from '../../localization/translator';
import { ConfirmModal } from '../../modals/ConfirmModal';
import { obsidianJiraFieldMappings } from '../../default/obsidianJiraFieldsMapping';
import { MappingSampleController } from '../mappings/sampleController';
import { MappingAuthoringModal } from '../mappings/MappingAuthoringModal';
import { BuiltinCatalogModal } from '../mappings/BuiltinCatalogModal';
import type { BuiltinMappingDraft } from '../mappings/builtinCatalog';
import {
	readMappingRecords,
	mappingSettingsSnapshot,
	saveMappingRecord,
	type MappingRecord,
} from '../mappings/mappingRecords';

const t = useTranslations('settings.authoring').t;

export class FieldMappingsComponent implements SettingsComponent {
	private modal?: MappingAuthoringModal;
	private confirmation?: ConfirmModal;
	private catalog?: BuiltinCatalogModal;
	private samples: MappingSampleController;
	private root?: HTMLElement;
	private disposed = false;
	constructor(
		private props: SettingsComponentProps,
		samples?: MappingSampleController,
	) {
		this.samples = samples ?? new MappingSampleController(props.plugin);
		props.plugin.register(() => {
			this.disposed = true;
			this.modal?.dispose();
			this.confirmation?.close();
			this.catalog?.close();
			if (!samples) this.samples.dispose();
		});
	}
	render(container: HTMLElement): void {
		this.root?.remove();
		const root = container.createDiv('jira-field-mappings');
		this.root = root;
		new Setting(root)
			.setName(t('inventory_title'))
			.setDesc(t('inventory_hint'))
			.addButton((button) => {
				button.setButtonText(t('add')).onClick(() => this.open(container));
				button.buttonEl.dataset.mapping = 'open';
			})
			.addButton((button) => {
				button.setButtonText(t('catalog_title')).onClick(() => {
					if (this.catalog || this.disposed) return;
					this.catalog = new BuiltinCatalogModal(
						this.props.plugin,
						(draft) => this.open(container, undefined, draft),
						() => {
							this.catalog = undefined;
						},
					);
					this.catalog.open();
				});
				button.buttonEl.dataset.mapping = 'catalog';
			});
		const list = root.createDiv('jira-mapping-record-list');
		list.tabIndex = 0;
		list.setAttribute('role', 'region');
		list.setAttribute('aria-label', t('inventory_title'));
		const rows = readMappingRecords(this.props.plugin);
		if (!rows.length) list.createEl('p', { text: t('inventory_empty'), cls: 'setting-item-description' });
		for (const row of rows) {
			const setting = new Setting(list).setName(`${row.fieldName} ↔ ${row.jiraFieldName || row.fieldName}`);
			for (const [label, source] of [
				[t('from_jira'), row.fromJira],
				[t('to_jira'), row.toJira],
			]) {
				const line = setting.descEl.createDiv('jira-mapping-record-direction');
				line.createSpan({ text: label, cls: 'jira-mapping-record-label' });
				const excerpt = source.replace(/\s+/g, ' ').trim();
				line.createEl('code', { text: excerpt.length > 160 ? `${excerpt.slice(0, 160)}…` : excerpt });
			}
			setting.settingEl.dataset.mappingRecord = row.fieldName;
			setting
				.addButton((button) => {
					button
						.setIcon('pencil')
						.setTooltip(t('edit'))
						.onClick(() => this.open(container, row));
					button.buttonEl.className = 'clickable-icon';
					button.buttonEl.dataset.mapping = 'edit';
				})
				.addButton((button) => {
					button
						.setIcon('trash')
						.setTooltip(t('remove'))
						.onClick(() => {
							if (this.confirmation) return;
							const expected = mappingSettingsSnapshot(this.props.plugin.settings.fieldMapping);
							this.confirmation = new ConfirmModal(
								this.props.app,
								t(
									Object.prototype.hasOwnProperty.call(obsidianJiraFieldMappings, row.fieldName)
										? 'remove_builtin_question'
										: 'remove_question',
									{ name: row.fieldName },
								),
								() => {
									this.confirmation = undefined;
									void saveMappingRecord(this.props.plugin, expected, row.fieldName, null, () => {
										if (this.disposed) throw new Error('mapping-session-closed');
									}).then(
										() => {
											if (!this.disposed) {
												new Notice(t('removed'));
												this.render(container);
											}
										},
										() => {
											if (!this.disposed) new Notice(t('save_failed'));
										},
									);
								},
								() => {
									this.confirmation = undefined;
								},
								{
									title: t('remove'),
									confirm: t('remove'),
									cancel: t('cancel'),
									onDismiss: () => {
										this.confirmation = undefined;
									},
								},
							);
							this.confirmation.open();
						});
					button.buttonEl.className = 'clickable-icon';
					button.buttonEl.dataset.mapping = 'remove';
				});
		}
	}
	private open(container: HTMLElement, row?: MappingRecord, seed?: BuiltinMappingDraft): void {
		if (this.modal || this.disposed) return;
		this.modal = new MappingAuthoringModal(
			this.props.plugin,
			this.samples,
			() => {
				this.modal = undefined;
				if (!this.disposed) this.render(container);
			},
			row,
			seed,
		);
		this.modal.open();
	}
	hide(): void {}
}
