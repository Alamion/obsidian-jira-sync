import { Component, Setting } from 'obsidian';
import type { App } from 'obsidian';
import { TemplateSuggest } from '../../settings/components/TemplateSuggest';
import { FolderSuggest } from '../../settings/components/FolderSuggest';
import { CollapsibleSection } from '../../settings/CollapsibleSection';
import { useTranslations } from '../../localization/translator';
import type { CreationSettingsDraftV2 } from '../config/creationSettings';

const t = useTranslations('kanban').t;
export class CreationSettingsEditor extends Component {
	private invalid = new Set<string>();
	get valid(): boolean {
		return this.invalid.size === 0;
	}
	constructor(
		private readonly draft: CreationSettingsDraftV2,
		private readonly app?: App,
		private readonly onChange?: (key: 'templatePath' | 'folder') => void,
	) {
		super();
	}
	render(container: HTMLElement): void {
		const section = new CollapsibleSection(
			null,
			container,
			{ render: (parent) => this.controls(parent) },
			t('v2.creation.settings'),
			false,
			undefined,
			this,
			true,
		);
		section.getContainer().dataset.section = 'creation';
	}
	private controls(container: HTMLElement): void {
		new Setting(container).setDesc(t('v2.creation.template-help'));
		for (const key of ['templatePath', 'folder'] as const) {
			const row = new Setting(container).setName(t(`v2.creation.${key}`));
			row.settingEl.classList.add('jira-kanban-creation-setting');
			const updateSource = (): void => {
				const source = this.draft.source(key);
				row.setDesc(t(source === 'built-in' ? 'v2.creation.source-plugin' : `v2.defaults.source-${source}`));
			};
			updateSource();
			const error = document.createElement('p');
			error.className = 'jira-kanban-layout-message';
			let resetState = (): void => {};
			row.addText((text) => {
				text.setValue(this.draft.effective()[key]);
				text.inputEl.dataset.creationSetting = key;
				text.inputEl.setAttribute('aria-label', t(`v2.creation.${key}`));
				const change = (value: string): void => {
					try {
						this.draft.set(key, value);
						this.invalid.delete(key);
						error.textContent = '';
						text.inputEl.removeAttribute('aria-invalid');
						updateSource();
						resetState();
						this.onChange?.(key);
					} catch {
						this.invalid.add(key);
						error.textContent = t('v2.creation.invalid-path');
						text.inputEl.setAttribute('aria-invalid', 'true');
					}
				};
				text.onChange(change);
				if (key === 'templatePath' && this.app) {
					const suggest = new TemplateSuggest(this.app, text.inputEl, null, change);
					this.register(() => suggest.close());
				}
				if (key === 'folder' && this.app) {
					const suggest = new FolderSuggest(this.app, text.inputEl, change);
					this.register(() => suggest.close());
				}
				row.addExtraButton((button) => {
					button.setIcon('rotate-ccw').setTooltip(t('v2.appearance.reset'));
					button.extraSettingsEl.dataset.creationReset = key;
					resetState = () => {
						button.setDisabled(!this.draft.overridden(key));
					};
					resetState();
					button.onClick(() => {
						this.draft.reset(key);
						this.invalid.delete(key);
						error.textContent = '';
						text.setValue(this.draft.effective()[key]);
						text.inputEl.removeAttribute('aria-invalid');
						updateSource();
						resetState();
						this.onChange?.(key);
					});
				});
			});
			container.append(error);
		}
	}
}
