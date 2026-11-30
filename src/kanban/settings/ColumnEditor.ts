import { Component, Setting } from 'obsidian';
import type { BoardConfigV2, Scalar, KanbanPresentationV2 } from '../../interfaces/kanban';
import { scalarId } from '../boardConfig';
import { CollapsibleSection } from '../../settings/CollapsibleSection';
import { useTranslations } from '../../localization/translator';
import { dragGrip, reorderById, sortableEditor } from './editorDrag';
import { ColumnAppearanceEditor } from './ColumnAppearanceEditor';
import { resolveConfiguredColumnPresentation } from '../config/columnPresentation';
import { resolveBoardSettings } from '../config/resolveSettings';
import { setColumnOverride, resetColumnOverride } from '../config/boardDraft';

const t = useTranslations('kanban').t;
export class ColumnEditor extends Component {
	readonly el = document.createElement('div');
	private controls: Component | null = null;
	private sequence = 0;
	private activeColumn: string | null = null;
	private valueDrafts = new Map<string, { value: string; type: string }>();
	private readonly appearances = new Set<ColumnAppearanceEditor>();
	refreshAppearance(): void {
		this.appearances.forEach((editor) => editor.refresh());
	}
	constructor(
		private readonly draft: BoardConfigV2,
		private readonly property: string,
		private readonly values: Scalar[],
		private readonly onChange?: () => void,
		private readonly presentation?: KanbanPresentationV2 | (() => KanbanPresentationV2),
		private readonly editRouting?: (columnId: string) => void,
	) {
		super();
		this.el.className = 'jira-kanban-column-editor-v2';
		this.register(() => this.el.remove());
		this.render();
	}
	private render(): void {
		const opened = new Set(
			Array.from(this.el.querySelectorAll<HTMLElement>('[data-column-id]'))
				.filter((el) => !el.classList.contains('collapsed'))
				.map((el) => el.dataset.columnId),
		);
		if (this.controls) this.removeChild(this.controls);
		const owner = this.addChild(new Component());
		this.controls = owner;
		let active = true;
		owner.register(() => {
			active = false;
		});
		this.el.replaceChildren();
		const columns = (this.draft.columnsByProperty[this.property] ??= []);
		const list = document.createElement('div');
		this.el.append(list);
		sortableEditor(owner, list, '[data-column-id]', '[data-column-grip]', (id, before) => {
			reorderById(columns, id, before, (column) => column.id);
			this.render();
		});
		for (const column of columns) {
			const section = new CollapsibleSection(
				null,
				list,
				{
					render: (container) => {
						let lastLabel = column.label;
						new Setting(container).setName(t('v2.column-name')).addText((text) => {
							text.setValue(column.label);
							text.inputEl.setAttribute('aria-label', t('v2.column-name'));
							text.onChange((value) => {
								if (active) column.label = value;
							});
							const rename = (): void => {
								if (active) {
									section.setTitle(column.label.trim() || t('v2.new-column'));
									appearance.refresh();
									if (lastLabel !== column.label) {
										lastLabel = column.label;
										this.onChange?.();
									}
								}
							};
							owner.registerDomEvent(text.inputEl, 'blur', rename);
							owner.registerDomEvent(text.inputEl, 'keydown', (event) => {
								if (event.key === 'Enter') {
									event.preventDefault();
									text.inputEl.blur();
									rename();
								}
							});
						});
						const appearance = owner.addChild(
							new ColumnAppearanceEditor({
								label: () => column.label.trim() || t('v2.new-column'),
								effective: () =>
									resolveConfiguredColumnPresentation(
										this.draft,
										typeof this.presentation === 'function'
											? this.presentation()
											: (this.presentation ?? resolveBoardSettings(this.draft).presentation),
										this.property,
										column.id,
									),
								overrides: () => this.draft.columnPresentation[this.property]?.[column.id] ?? {},
								set: (value) => {
									this.draft.columnPresentation = setColumnOverride(
										this.draft,
										this.property,
										column.id,
										value,
									).columnPresentation;
								},
								reset: (key) => {
									this.draft.columnPresentation = resetColumnOverride(
										this.draft,
										this.property,
										column.id,
										key,
									).columnPresentation;
								},
							}),
						);
						container.append(appearance.el);
						this.appearances.add(appearance);
						owner.register(() => this.appearances.delete(appearance));
						new Setting(container).setName(t('v2.represented-values')).setDesc(t('v2.columns.values-help'));
						const valueList = document.createElement('div');
						valueList.className = 'jira-kanban-column-values';
						container.append(valueList);
						sortableEditor(owner, valueList, '[data-value-id]', '[data-value-grip]', (id, before) => {
							reorderById(column.representedValues, id, before, scalarId);
							this.render();
						});
						for (const value of column.representedValues) {
							const row = new Setting(valueList)
								.setName(String(value))
								.setDesc(t(`v2.type-${typeof value}`));
							row.settingEl.dataset.valueId = scalarId(value);
							row.settingEl.dataset.sortId = scalarId(value);
							const grip = dragGrip(t('v2.editor.drag-value'));
							grip.dataset.valueGrip = '';
							row.settingEl.prepend(grip);
							row.addExtraButton((button) =>
								button
									.setIcon('trash-2')
									.setTooltip(t('v2.remove'))
									.onClick(() => {
										if (!active) return;
										column.representedValues = column.representedValues.filter(
											(item) => scalarId(item) !== scalarId(value),
										);
										this.render();
									}),
							);
						}
						const used = new Set(columns.flatMap((item) => item.representedValues.map(scalarId)));
						const available = this.values.filter((value) => !used.has(scalarId(value)));
						if (available.length) {
							let chosen = scalarId(available[0]);
							new Setting(container)
								.setName(t('v2.columns.available'))
								.addDropdown((dropdown) => {
									for (const value of available)
										dropdown.addOption(
											scalarId(value),
											`${String(value)} · ${t(`v2.type-${typeof value}`)}`,
										);
									dropdown.setValue(chosen).onChange((value) => {
										chosen = value;
									});
								})
								.addButton((button) =>
									button.setButtonText(t('v2.add-value')).onClick(() => {
										if (!active) return;
										const value = available.find((value) => scalarId(value) === chosen);
										if (value !== undefined) column.representedValues.push(value);
										this.render();
									}),
								);
						}
						const input = this.valueDrafts.get(column.id) ?? { value: '', type: 'string' };
						this.valueDrafts.set(column.id, input);
						const error = document.createElement('div');
						error.setAttribute('role', 'status');
						new Setting(container)
							.setName(t('v2.new-value'))
							.addText((text) => {
								text.setValue(input.value).setPlaceholder(t('v2.new-value'));
								text.inputEl.setAttribute('aria-label', t('v2.new-value'));
								text.onChange((value) => {
									input.value = value;
								});
							})
							.addDropdown((dropdown) => {
								for (const type of ['string', 'number', 'boolean'])
									dropdown.addOption(type, t(`v2.type-${type}`));
								dropdown.setValue(input.type).onChange((value) => {
									input.type = value;
								});
								dropdown.selectEl.setAttribute('aria-label', t('v2.value-type'));
							})
							.addButton((button) =>
								button.setButtonText(t('v2.add-value')).onClick(() => {
									if (!active) return;
									const raw = input.value.trim(),
										value: Scalar =
											input.type === 'number'
												? Number(raw)
												: input.type === 'boolean'
													? raw === 'true'
													: raw;
									if (
										!raw ||
										(input.type === 'number' && !Number.isFinite(value)) ||
										(input.type === 'boolean' && !['true', 'false'].includes(raw)) ||
										columns.some((item) =>
											item.representedValues.some(
												(existing) => scalarId(existing) === scalarId(value),
											),
										)
									) {
										error.textContent = t('v2.invalid-value');
										return;
									}
									column.representedValues.push(value);
									input.value = '';
									this.render();
								}),
							);
						container.append(error);
					},
				},
				column.label.trim() || t('v2.new-column'),
				opened.has(column.id) || this.activeColumn === column.id,
				undefined,
				owner,
				true,
			);
			section.getContainer().dataset.columnId = column.id;
			section.getContainer().dataset.sortId = column.id;
			section.getContainer().classList.add('jira-kanban-child-section');
			const header = section.getHeader(),
				grip = dragGrip(t('v2.editor.drag-column'));
			grip.dataset.columnGrip = '';
			header.prepend(grip);
			const actions = new Setting(document.createElement('div'));
			if (this.property === this.draft.jira.fields.status && this.editRouting)
				actions.addExtraButton((button) => {
					button.setIcon('git-branch').setTooltip(t('v2.routing.column-shortcut'));
					button.extraSettingsEl.dataset.action = 'edit-column-routing';
					button.onClick(() => {
						if (active) this.editRouting?.(column.id);
					});
				});
			actions.addExtraButton((button) => {
				button.setIcon('trash-2').setTooltip(t('v2.remove'));
				button.extraSettingsEl.dataset.action = 'remove-column';
				button.onClick(() => {
					if (!active) return;
					columns.splice(columns.indexOf(column), 1);
					delete this.draft.columnPresentation[this.property]?.[column.id];
					const placement = this.draft.cardPlacement[this.property];
					if (placement) {
						placement.ordinaryColumns = placement.ordinaryColumns.filter(
							(entry) => entry.columnId !== column.id,
						);
						delete placement.manualOrder[column.id];
					}
					if (this.property === this.draft.jira.fields.status)
						this.draft.jira.routing = this.draft.jira.routing.filter((rule) => rule.columnId !== column.id);
					this.valueDrafts.delete(column.id);
					this.render();
				});
			});
			header.insertBefore(actions.controlEl, header.querySelector('.jira-collapse-icon'));
			for (const element of [grip, actions.controlEl]) {
				owner.registerDomEvent(element, 'click', (event) => event.stopPropagation());
				owner.registerDomEvent(element, 'keydown', (event) => {
					if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
				});
			}
		}
		this.activeColumn = null;
		new Setting(this.el).addButton((button) => {
			button.setButtonText(t('v2.add-column'));
			button.buttonEl.dataset.action = 'add-column';
			button.onClick(() => {
				if (!active) return;
				let id: string;
				do {
					id = `column-${++this.sequence}`;
				} while (columns.some((column) => column.id === id));
				const used = new Set(columns.flatMap((column) => column.representedValues.map(scalarId))),
					first = this.values.find((value) => !used.has(scalarId(value)));
				columns.push({
					id,
					label: t('v2.new-column'),
					representedValues: first === undefined ? [] : [first],
					collapsed: false,
				});
				this.activeColumn = id;
				this.render();
			});
		});
		this.onChange?.();
	}
}
