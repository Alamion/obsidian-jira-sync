import { Component, Notice, Setting } from 'obsidian';
import type { App } from 'obsidian';
import type { CardSnapshot, KanbanPresentationV2 } from '../../interfaces/kanban';
import { PresentationDraftV2 } from '../config/settingsDraft';
import { CollapsibleSection } from '../../settings/CollapsibleSection';
import { CardLayoutEditor } from './CardLayoutEditor';
import { addWidthControl } from './widthControl';
import { useTranslations } from '../../localization/translator';
import type { NativeFieldKind } from '../fieldPresentation';

const t = useTranslations('kanban').t;
export interface SettingsEditorOptions {
	draft: PresentationDraftV2;
	properties: readonly string[];
	sample?: CardSnapshot;
	propertyKinds?: ReadonlyMap<string, NativeFieldKind>;
	renderViewAppearance?(container: HTMLElement, active: () => boolean): void;
	onChange?(key: keyof KanbanPresentationV2): void;
	commitLayout?(value: KanbanPresentationV2['cardLayout'] | undefined): Promise<boolean>;
}
/** The global and view forms share controls and a single sparse presentation owner. */
export class SettingsEditor extends Component {
	private widthValid = true;
	get valid(): boolean {
		return this.widthValid;
	}
	constructor(
		private readonly app: App,
		private readonly options: SettingsEditorOptions,
	) {
		super();
	}
	render(container: HTMLElement): void {
		for (const [id, title, render] of [
			['presentation', t('v2.defaults.appearance'), (parent: HTMLElement) => this.renderAppearance(parent)],
			['card-layout', t('v2.layout.title'), (parent: HTMLElement) => this.renderLayout(parent)],
		] as const) {
			const section = new CollapsibleSection(null, container, { render }, title, false, undefined, this, true);
			section.getContainer().dataset.section = id;
		}
	}
	private source(key: keyof KanbanPresentationV2): string {
		return t(`v2.defaults.source-${this.options.draft.source(key)}`);
	}
	private reset(row: Setting, key: keyof KanbanPresentationV2, action: () => void): () => void {
		let update = (): void => {};
		row.addExtraButton((button) => {
			button
				.setIcon('rotate-ccw')
				.setTooltip(t('v2.appearance.reset'))
				.setDisabled(!this.options.draft.overridden(key));
			button.extraSettingsEl.dataset.presentationReset = key;
			button.extraSettingsEl.setAttribute(
				'aria-label',
				t('v2.defaults.reset-field', { field: row.nameEl.textContent ?? '' }),
			);
			button.onClick(() => {
				this.options.draft.reset(key);
				this.options.onChange?.(key);
				action();
			});
			update = () => {
				button.setDisabled(!this.options.draft.overridden(key));
			};
		});
		return update;
	}
	private renderAppearance(container: HTMLElement): void {
		const owner = this.addChild(new Component());
		let active = true;
		owner.register(() => {
			active = false;
		});
		const draft = this.options.draft;
		const rerender = (): void => {
			this.removeChild(owner);
			container.replaceChildren();
			this.renderAppearance(container);
		};
		if (draft.scope === 'view') new Setting(container).setDesc(t('v2.defaults.view-help'));
		if (draft.scope === 'view') this.options.renderViewAppearance?.(container, () => active);
		const message = document.createElement('div');
		message.className = 'jira-kanban-layout-message';
		message.setAttribute('role', 'status');
		const width = new Setting(container).setName(t('v2.defaults.width')).setDesc(this.source('columnWidth'));
		width.settingEl.dataset.presentation = 'columnWidth';
		const input = addWidthControl(
			width,
			draft.effective().columnWidth,
			t('v2.defaults.width'),
			(value) => {
				if (active) {
					draft.set('columnWidth', value);
					this.options.onChange?.('columnWidth');
					width.setDesc(this.source('columnWidth'));
					updateWidthReset();
				}
			},
			(invalid) => {
				if (active) {
					this.widthValid = !invalid;
					message.textContent = invalid ? t('v2.appearance.invalid-width') : '';
				}
			},
		);
		input.dataset.presentationWidth = '';
		this.widthValid = true;
		const updateWidthReset = this.reset(width, 'columnWidth', rerender);
		const subtasks = new Setting(container).setName(t('v2.defaults.subtasks')).setDesc(this.source('subtaskMode'));
		subtasks.settingEl.dataset.presentation = 'subtaskMode';
		subtasks.addDropdown((dropdown) => {
			dropdown
				.addOption('nested', t('v2.defaults.nested'))
				.addOption('flat', t('v2.defaults.flat'))
				.setValue(draft.effective().subtaskMode);
			dropdown.selectEl.dataset.presentationSubtasks = '';
			dropdown.selectEl.setAttribute('aria-label', t('v2.defaults.subtasks'));
			dropdown.onChange((value) => {
				if (active) {
					draft.set('subtaskMode', value as 'nested' | 'flat');
					this.options.onChange?.('subtaskMode');
					rerender();
				}
			});
		});
		this.reset(subtasks, 'subtaskMode', rerender);
		const colors = new Setting(container)
			.setName(t('v2.defaults.fallback-colors'))
			.setDesc(this.source('fallbackColors') + ' · ' + t('v2.defaults.atomic-colors'));
		const updateColorsReset = this.reset(colors, 'fallbackColors', rerender);
		for (const key of ['unlisted', 'noValue'] as const) {
			const value = draft.effective().fallbackColors[key],
				row = new Setting(container).setName(t(key === 'unlisted' ? 'unlisted' : 'no-value'));
			row.settingEl.dataset.fallbackColor = key;
			row.addToggle((toggle) => {
				toggle.setValue(value !== undefined);
				toggle.toggleEl.setAttribute(
					'aria-label',
					t('v2.defaults.use-color', { column: t(key === 'unlisted' ? 'unlisted' : 'no-value') }),
				);
				toggle.onChange((enabled) => {
					if (!active) return;
					const next = { ...draft.effective().fallbackColors };
					if (enabled) next[key] = value ?? '#8b95a5';
					else delete next[key];
					draft.set('fallbackColors', next);
					this.options.onChange?.('fallbackColors');
					rerender();
				});
			});
			row.addColorPicker((picker) => {
				picker.setValue(value ?? '#8b95a5').setDisabled(value === undefined);
				const input = row.controlEl.querySelector('input[type="color"]');
				input?.setAttribute(
					'aria-label',
					t('v2.defaults.color-for', { column: t(key === 'unlisted' ? 'unlisted' : 'no-value') }),
				);
				picker.onChange((color) => {
					if (active) {
						draft.set('fallbackColors', { ...draft.effective().fallbackColors, [key]: color });
						this.options.onChange?.('fallbackColors');
						colors.setDesc(this.source('fallbackColors') + ' · ' + t('v2.defaults.atomic-colors'));
						updateColorsReset();
					}
				});
			});
		}
		container.append(message);
	}
	private renderLayout(container: HTMLElement): void {
		const lifetime = this.addChild(new Component());
		const parentDraft = this.options.draft;
		const owner: { presentation: Partial<KanbanPresentationV2> } = {
			presentation: parentDraft.overridden('cardLayout')
				? { cardLayout: structuredClone(parentDraft.effective().cardLayout) }
				: {},
		};
		const draft = this.options.commitLayout ? new PresentationDraftV2(owner, 'global') : parentDraft;
		const description = (): string =>
			t(`v2.defaults.source-${draft.source('cardLayout')}`) +
			(draft.scope === 'global' && !draft.overridden('cardLayout') ? ' · ' + t('v2.defaults.native-layout') : '');
		const source = new Setting(container).setDesc(description());
		source.settingEl.dataset.presentation = 'cardLayout';
		container.append(
			lifetime.addChild(
				new CardLayoutEditor(this.app, {
					value: draft.effective().cardLayout,
					properties: this.options.properties,
					sample: this.options.sample,
					propertyKinds: this.options.propertyKinds,
					showHeading: false,
					onChange: (value) => {
						draft.set('cardLayout', value);
						if (!this.options.commitLayout) this.options.onChange?.('cardLayout');
						source.setDesc(description());
					},
					onReset: () => {
						draft.reset('cardLayout');
						if (!this.options.commitLayout) this.options.onChange?.('cardLayout');
						source.setDesc(description());
						return draft.effective().cardLayout;
					},
				}),
			).el,
		);
		if (this.options.commitLayout) {
			let saving = false;
			const controls = new Setting(container);
			controls.settingEl.classList.add('jira-kanban-layout-actions');
			controls.addButton((button) => {
				button.setButtonText(t('v2.apply')).setCta();
				button.buttonEl.dataset.action = 'apply-global-layout';
				button.onClick(async () => {
					if (saving) return;
					saving = true;
					button.setDisabled(true);
					try {
						const value = draft.overridden('cardLayout')
							? structuredClone(draft.effective().cardLayout)
							: undefined;
						if (await this.options.commitLayout!(value)) {
							if (value) parentDraft.set('cardLayout', value);
							else parentDraft.reset('cardLayout');
							new Notice(t('v2.defaults.saved'));
						}
					} finally {
						saving = false;
						button.setDisabled(false);
					}
				});
			});
			controls.addButton((button) => {
				button.setButtonText(t('v2.defaults.discard'));
				button.buttonEl.dataset.action = 'discard-global-layout';
				button.onClick(() => {
					if (saving) return;
					// Rebuild only this draft; autosaved appearance/creation controls are untouched.
					this.removeChild(lifetime);
					container.replaceChildren();
					this.renderLayout(container);
				});
			});
		}
	}
}
