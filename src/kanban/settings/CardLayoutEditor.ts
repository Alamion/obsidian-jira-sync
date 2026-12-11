import { Component, Setting, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import type { CardLayoutBlockV2, CardLayoutV2, CardSnapshot } from '../../interfaces/kanban';
import {
	layoutRows,
	MAX_LAYOUT_EDITOR_ROWS,
	moveLayoutBlock,
	removeLayoutBlock,
	toggleLayoutBlock,
} from '../cardLayout';
import { validatePresentationV2 } from '../config/boardCodec';
import { normalizeProperty } from '../boardConfig';
import { KanbanCard } from '../cardRenderer';
import { useTranslations } from '../../localization/translator';
import { dragGrip, dragImage, reorderById, sortableEditor } from './editorDrag';
import { contrastRatio, cssHex } from '../config/columnPresentation';
import { BooleanValue, DateValue, ListValue, NullValue, NumberValue, StringValue } from 'obsidian';
import type { NativeFieldKind } from '../fieldPresentation';
import type { DisplayValue } from '../../interfaces/kanban';
import type { Value } from 'obsidian';

const t = useTranslations('kanban').t;
let editorSequence = 0;
export interface CardLayoutEditorOptions {
	value: CardLayoutV2;
	properties: readonly string[];
	sample?: CardSnapshot;
	propertyKinds?: ReadonlyMap<string, NativeFieldKind>;
	onChange(value: CardLayoutV2): void;
	onReset?(): CardLayoutV2;
	showHeading?: boolean;
}
export class CardLayoutEditor extends Component {
	readonly el = document.createElement('section');
	private value: CardLayoutV2;
	private controls: Component | null = null;
	private previewCard: KanbanCard | null = null;
	private preview: HTMLElement = document.createElement('div');
	private message = document.createElement('div');
	private dragged: string | null = null;
	private dragCleanup: (() => void) | undefined;
	private readonly placeholder = document.createElement('div');
	private dropBefore: string | null = null;
	private sequence = 0;
	private readonly listId = `jira-layout-properties-${++editorSequence}`;
	constructor(
		private readonly app: App,
		private readonly options: CardLayoutEditorOptions,
	) {
		super();
		this.value = structuredClone(options.value);
		this.el.className = 'jira-kanban-layout-editor';
		this.placeholder.className = 'jira-kanban-editor-placeholder is-field-placeholder';
		this.register(() => {
			this.dragged = null;
			this.dragCleanup?.();
			this.el.remove();
		});
		this.registerDomEvent(this.el, 'dragstart', (event) => {
			const handle = (event.target as Element).closest<HTMLElement>('[data-layout-handle]');
			if (!handle || !event.dataTransfer) return;
			this.dragged = handle.dataset.layoutHandle!;
			const cell = handle.closest<HTMLElement>('[data-layout-cell]')!;
			const imageCleanup = dragImage(event, cell);
			cell.classList.add('jira-kanban-editor-dragging');
			this.dragCleanup = () => {
				imageCleanup();
				cell.classList.remove('jira-kanban-editor-dragging');
			};
			event.dataTransfer.setData('text/plain', `jira-layout:${this.dragged}`);
			event.dataTransfer.effectAllowed = 'move';
		});
		this.registerDomEvent(this.el, 'dragover', (event) => {
			const row = (event.target as Element).closest('[data-layout-target]');
			if (!this.dragged || !row) return;
			event.preventDefault();
			this.clearDrop();
			row.classList.add('is-layout-drop');
			const cell = (event.target as Element).closest<HTMLElement>('[data-layout-cell]');
			this.dropBefore = cell?.dataset.layoutCell ?? null;
			if (cell && cell.dataset.layoutCell !== this.dragged) cell.before(this.placeholder);
			else if (!cell) row.querySelector('.jira-kanban-layout-editor-cells')?.append(this.placeholder);
		});
		this.registerDomEvent(this.el, 'drop', (event) => {
			const target = event.target as Element,
				row = target.closest<HTMLElement>('[data-layout-target]');
			if (!this.dragged || !row || event.dataTransfer?.getData('text/plain') !== `jira-layout:${this.dragged}`)
				return;
			event.preventDefault();
			const id = this.dragged;
			this.dragged = null;
			this.dragCleanup?.();
			this.dragCleanup = undefined;
			this.clearDrop();
			this.move(
				id,
				row.dataset.layoutTarget || null,
				target.closest<HTMLElement>('[data-layout-cell]')?.dataset.layoutCell ?? this.dropBefore,
			);
		});
		this.registerDomEvent(this.el, 'dragend', () => {
			this.dragged = null;
			this.dragCleanup?.();
			this.dragCleanup = undefined;
			this.clearDrop();
		});
		this.registerDomEvent(this.el, 'keydown', (event) => {
			const handle = (event.target as Element).closest<HTMLElement>('[data-layout-handle]');
			if (!handle || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
			event.preventDefault();
			const id = handle.dataset.layoutHandle!,
				rows = layoutRows(this.value),
				index = rows.findIndex((row) => row.blockIds.includes(id)),
				row = rows[index];
			if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
				const target = rows[index + (event.key === 'ArrowUp' ? -1 : 1)];
				if (target) this.move(id, target.id);
			} else {
				const position = row.blockIds.indexOf(id),
					target = position + (event.key === 'ArrowLeft' ? -1 : 1);
				if (target >= 0 && target < row.blockIds.length)
					this.move(
						id,
						row.id,
						event.key === 'ArrowLeft' ? row.blockIds[target] : (row.blockIds[target + 1] ?? null),
					);
			}
			Array.from(this.el.querySelectorAll<HTMLElement>('[data-layout-handle]'))
				.find((handle) => handle.dataset.layoutHandle === id)
				?.focus();
		});
		this.render();
	}
	private clearDrop(): void {
		this.el.querySelectorAll('.is-layout-drop').forEach((el) => el.classList.remove('is-layout-drop'));
		this.placeholder.remove();
	}
	private commit(next: CardLayoutV2, render = true): void {
		validatePresentationV2({ cardLayout: next });
		this.value = structuredClone(next);
		this.options.onChange(structuredClone(next));
		if (render) this.render();
		else this.renderPreview();
	}
	private move(id: string, row: string | null, before: string | null = null): void {
		try {
			this.commit(moveLayoutBlock(this.value, id, row, before));
		} catch {
			this.message.textContent = t('v2.layout.move-error');
		}
	}
	private button(owner: Component, label: string, action: () => void, disabled = false): HTMLButtonElement {
		const button = document.createElement('button');
		button.type = 'button';
		button.textContent = label;
		button.setAttribute('aria-label', label);
		button.disabled = disabled;
		owner.registerDomEvent(button, 'click', action);
		return button;
	}
	private propertyInput(
		owner: Component,
		value: string,
		label: string,
		change: (property: string) => void,
		allowEmpty = false,
	): HTMLInputElement {
		const input = document.createElement('input');
		input.type = 'text';
		input.value = value;
		input.setAttribute('list', this.listId);
		input.setAttribute('aria-label', label);
		input.placeholder = t('v2.layout.property');
		owner.registerDomEvent(input, 'change', () => {
			try {
				const property = input.value.trim();
				if (!property && allowEmpty) {
					change('');
					this.message.textContent = '';
					return;
				}
				if (!property) throw new Error();
				change(normalizeProperty(property));
				this.message.textContent = '';
			} catch {
				this.message.textContent = t('v2.layout.invalid-property');
			}
		});
		owner.registerDomEvent(input, 'keydown', (event) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				input.blur();
				input.dispatchEvent(new Event('change'));
			}
		});
		return input;
	}
	private renderPreview(): void {
		if (this.previewCard) {
			this.removeChild(this.previewCard);
			this.previewCard = null;
		}
		this.preview.replaceChildren();
		const caption = document.createElement('p');
		caption.className = 'jira-kanban-layout-preview-caption';
		caption.textContent = t('v2.layout.preview');
		this.preview.append(caption);
		if (!this.options.sample) {
			const empty = document.createElement('p');
			empty.textContent = t('v2.layout.no-sample');
			this.preview.append(empty);
			return;
		}
		const card = {
			...this.options.sample,
			pending: null,
			outdatedStatus: undefined,
			readOnlyReason: undefined,
			displayedChildren: [],
		};
		this.previewCard = this.addChild(
			new KanbanCard(card, () => undefined, {
				app: this.app,
				values: new Map(
					card.properties.map(({ property, value }): [string, Value] => {
						if (this.options.propertyKinds?.get(property) === 'date' && typeof value === 'string') {
							const date = DateValue.parseFromString(value);
							if (date) return [property, date];
						}
						const native = (value: DisplayValue): Value =>
							Array.isArray(value)
								? new ListValue(value.map(native))
								: typeof value === 'boolean'
									? new BooleanValue(value)
									: typeof value === 'number'
										? new NumberValue(value)
										: value === null
											? NullValue.value
											: new StringValue(value);
						return [property, native(value)];
					}),
				),
				searchField: () => undefined,
				noteFirst: true,
				openNoteMenu: () => undefined,
				layout: this.value,
				canMove: false,
			}),
		);
		this.previewCard.el.tabIndex = -1;
		this.previewCard.el.inert = true;
		this.preview.append(this.previewCard.el);
	}
	private render(): void {
		const openedFields = new Set(
			Array.from(this.el.querySelectorAll<HTMLElement>('[data-layout-cell]'))
				.filter((cell) => cell.querySelector('details')?.open)
				.map((cell) => cell.dataset.layoutCell),
		);
		const focused = this.el.contains(document.activeElement)
			? (document.activeElement as HTMLElement).getAttribute('aria-label')
			: null;
		if (this.controls) this.removeChild(this.controls);
		const owner = this.addChild(new Component());
		let active = true;
		owner.register(() => {
			active = false;
		});
		this.controls = owner;
		this.el.replaceChildren();
		this.message = document.createElement('div');
		this.message.setAttribute('role', 'status');
		this.message.className = 'jira-kanban-layout-message';
		const heading = document.createElement('h3');
		heading.textContent = t('v2.layout.title');
		const hint = document.createElement('p');
		hint.className = 'setting-item-description';
		hint.textContent = t('v2.layout.hint');
		if (this.options.showHeading !== false) this.el.append(heading);
		this.el.append(hint);
		const list = document.createElement('datalist');
		list.id = this.listId;
		for (const property of this.options.properties) {
			const option = document.createElement('option');
			option.value = property;
			list.append(option);
		}
		this.el.append(list);
		const titleContainer = document.createElement('div');
		titleContainer.className = 'jira-kanban-layout-title';
		const titleRow = new Setting(titleContainer).setName(t('v2.layout.title-property'));
		titleRow.settingEl.classList.add('jira-kanban-layout-title-row');
		const title = this.propertyInput(
			owner,
			this.value.titleProperty ?? '',
			t('v2.layout.title-property'),
			(property) => this.commit({ ...this.value, titleProperty: property }, false),
		);
		titleRow.controlEl.append(
			title,
			this.button(owner, t('v2.layout.basename'), () => this.commit({ ...this.value, titleProperty: null })),
		);
		if (this.options.onReset)
			titleRow.controlEl.append(
				this.button(owner, t('v2.layout.inherit'), () => {
					this.value = structuredClone(this.options.onReset!());
					this.render();
				}),
			);
		const split = document.createElement('div');
		split.className = 'jira-kanban-layout-editor-split';
		const builder = document.createElement('div');
		builder.className = 'jira-kanban-layout-builder';
		this.preview = document.createElement('aside');
		this.preview.className = 'jira-kanban-layout-preview';
		this.preview.tabIndex = 0;
		this.preview.setAttribute('aria-label', t('v2.layout.preview'));
		split.append(builder, this.preview);
		this.el.append(split);
		builder.append(titleContainer);
		const rows = layoutRows(this.value);
		const rowList = document.createElement('div');
		rowList.className = 'jira-kanban-layout-rows';
		rowList.tabIndex = 0;
		rowList.setAttribute('role', 'region');
		rowList.setAttribute('aria-label', t('v2.layout.title'));
		builder.append(rowList);
		sortableEditor(owner, rowList, '[data-row-sort]', '[data-row-grip]', (id, before) => {
			const next = structuredClone(this.value);
			next.rows = structuredClone(rows);
			reorderById(next.rows, id, before, (row) => row.id);
			this.commit(next);
		});
		for (const [index, row] of rows.entries()) {
			const section = document.createElement('section');
			section.className = 'jira-kanban-layout-editor-row';
			section.dataset.layoutTarget = row.id;
			section.dataset.rowSort = row.id;
			section.dataset.sortId = row.id;
			const header = document.createElement('header'),
				name = document.createElement('span');
			name.textContent = t('v2.layout.row', { number: index + 1 });
			const rowGrip = dragGrip(t('v2.editor.drag-row'));
			rowGrip.dataset.rowGrip = '';
			header.append(rowGrip, name);
			section.append(header);
			const fields = document.createElement('div');
			fields.className = 'jira-kanban-layout-editor-cells';
			for (const id of row.blockIds) {
				const block = this.value.blocks.find((block) => block.id === id)!;
				const cell = document.createElement('div');
				cell.className = 'jira-kanban-layout-editor-cell';
				cell.dataset.layoutCell = id;
				cell.classList.toggle('is-hidden', block.visible === false);
				const handle = dragGrip(t('v2.layout.drag', { field: block.label ?? block.property ?? id }));
				handle.dataset.layoutHandle = id;
				handle.className = 'jira-kanban-layout-grip';
				handle.setAttribute('aria-label', t('v2.layout.drag', { field: block.label ?? block.property ?? id }));
				const name = document.createElement('span');
				name.className = 'jira-kanban-editor-field-name';
				const fieldName = (): string => {
					const current = this.value.blocks.find((item) => item.id === id)!;
					return (
						current.label?.trim() ||
						current.property?.replace(/^(note|file|formula)\./, '') ||
						current.provider ||
						id
					);
				};
				name.textContent = fieldName();
				const fieldHeader = document.createElement('header');
				fieldHeader.className = 'jira-kanban-editor-field-header';
				const remove = this.button(owner, t('v2.remove'), () => this.commit(removeLayoutBlock(this.value, id)));
				remove.className = 'clickable-icon';
				remove.dataset.action = 'remove-layout-field';
				remove.textContent = '';
				setIcon(remove, 'trash-2');
				fieldHeader.append(handle, name, remove);
				cell.append(fieldHeader);
				const details = document.createElement('details'),
					summary = document.createElement('summary');
				summary.textContent = t('v2.layout.field-settings');
				details.open = openedFields.has(id);
				details.append(summary);
				const visibleLabel = document.createElement('label'),
					visible = document.createElement('input');
				visible.type = 'checkbox';
				visible.checked = block.visible !== false;
				visible.dataset.layoutToggle = id;
				visible.setAttribute('aria-label', t('v2.layout.visible', { field: fieldName() }));
				visibleLabel.append(visible, document.createTextNode(t('v2.editor.enabled')));
				owner.registerDomEvent(visible, 'change', () => {
					this.commit(toggleLayoutBlock(this.value, id, visible.checked), false);
					cell.classList.toggle('is-hidden', !visible.checked);
				});
				details.append(visibleLabel);
				if (block.kind !== 'integration')
					details.append(
						this.propertyInput(
							owner,
							block.property ?? '',
							t('v2.layout.field-property', { field: id }),
							(property) => {
								const next = structuredClone(this.value);
								next.blocks.find((item) => item.id === id)!.property = property;
								if (block.kind === 'auto') this.commit(next);
								else {
									this.commit(next, false);
									name.textContent = fieldName();
								}
							},
						),
					);
				const kind = document.createElement('select');
				kind.setAttribute('aria-label', t('v2.layout.kind', { field: id }));
				for (const value of block.kind === 'integration'
					? ['integration']
					: ['auto', 'text', 'link', 'tags', 'date']) {
					const option = document.createElement('option');
					option.value = value;
					option.textContent = t(`v2.layout.kind-${value}`);
					kind.append(option);
				}
				kind.value = block.kind;
				owner.registerDomEvent(kind, 'change', () => {
					const next = structuredClone(this.value);
					const changed = next.blocks.find((item) => item.id === id)!;
					changed.kind = kind.value as typeof block.kind;
					if (!['auto', 'tags'].includes(changed.kind)) delete changed.tagSearch;
					if (!['auto', 'date'].includes(changed.kind)) delete changed.date;
					this.commit(next);
				});
				details.append(kind);
				const updateBlock = (
					change: (block: (typeof this.value.blocks)[number]) => void,
					rerender = false,
				): void => {
					if (!active) return;
					const next = structuredClone(this.value);
					change(next.blocks.find((item) => item.id === id)!);
					this.commit(next, rerender);
				};
				const select = (
					label: string,
					values: readonly string[],
					selected: string,
					prefix: string,
					change: (value: string) => void,
				): void => {
					const control = document.createElement('select');
					control.setAttribute('aria-label', label);
					for (const value of values) {
						const option = document.createElement('option');
						option.value = value;
						option.textContent = t(prefix + value);
						control.append(option);
					}
					control.value = selected;
					owner.registerDomEvent(control, 'change', () => change(control.value));
					details.append(control);
				};
				const nativeKind = this.options.propertyKinds?.get(block.property ?? '');
				if (block.kind === 'tags' || (block.kind === 'auto' && (!nativeKind || nativeKind === 'tags')))
					select(
						t('v2.layout.tag-behavior'),
						['none', 'board', 'vault'],
						block.tagSearch ?? 'none',
						'v2.layout.tag-',
						(value) =>
							updateBlock((changed) => {
								changed.tagSearch = value as typeof changed.tagSearch;
							}),
					);
				if (block.kind === 'date' || (block.kind === 'auto' && (!nativeKind || nativeKind === 'date'))) {
					select(
						t('v2.layout.date-format'),
						['iso', 'local', 'relative'],
						block.date?.format ?? 'iso',
						'v2.layout.date-',
						(value) =>
							updateBlock((changed) => {
								changed.date = { ...changed.date, format: value as 'iso' | 'local' | 'relative' };
							}),
					);
					const label = document.createElement('label'),
						overdue = document.createElement('input');
					overdue.type = 'checkbox';
					overdue.checked = block.date?.overdue === true;
					overdue.setAttribute('aria-label', t('v2.layout.overdue-highlight'));
					label.append(overdue, document.createTextNode(t('v2.layout.overdue-highlight')));
					owner.registerDomEvent(overdue, 'change', () =>
						updateBlock((changed) => {
							changed.date = { ...changed.date, overdue: overdue.checked };
						}),
					);
					details.append(label);
					new Setting(details)
						.setName(t('v2.layout.overdue-prefix'))
						.setDesc(t('v2.layout.overdue-prefix-description'))
						.addText((text) => {
							text.inputEl.setAttribute('aria-label', t('v2.layout.overdue-prefix'));
							text.setValue(block.date?.overduePrefix ?? t('v2.layout.overdue-prefix-default')).onChange(
								(value) =>
									updateBlock((changed) => {
										changed.date = { ...changed.date, overduePrefix: value };
									}),
							);
						});
					const color = new Setting(details).setName(t('v2.layout.overdue-color'));
					const colorDescription = (value?: string): string => {
						if (!value) return t('v2.appearance.theme');
						const background = cssHex(
							getComputedStyle(document.body).getPropertyValue('--background-primary').trim(),
						);
						const ratio = contrastRatio(value, background);
						return ratio !== null && ratio < 4.5
							? t('v2.layout.overdue-contrast', { color: value })
							: value;
					};
					color.setDesc(colorDescription(block.date?.overdueColor));
					color.addColorPicker((picker) => {
						picker.setValue(
							block.date?.overdueColor ??
								(cssHex(getComputedStyle(document.body).getPropertyValue('--text-error').trim()) ||
									'#cc4444'),
						);
						picker.onChange((value) => {
							updateBlock((changed) => {
								changed.date = { ...changed.date, overdueColor: value };
							});
							color.setDesc(colorDescription(value));
						});
					});
					color.addExtraButton((button) =>
						button
							.setIcon('reset')
							.setTooltip(t('v2.appearance.reset-field', { field: t('v2.layout.overdue-color') }))
							.onClick(() =>
								updateBlock((changed) => {
									if (changed.date) delete changed.date.overdueColor;
								}, true),
							),
					);
					const completion = document.createElement('div');
					completion.className = 'setting-item-description';
					completion.textContent = t('v2.layout.completed-property');
					details.append(
						completion,
						this.propertyInput(
							owner,
							block.date?.completedProperty ?? '',
							t('v2.layout.completed-property'),
							(property) =>
								updateBlock((changed) => {
									changed.date = { ...changed.date };
									if (property) changed.date.completedProperty = property;
									else delete changed.date.completedProperty;
								}),
							true,
						),
					);
				}
				const labelInput = document.createElement('input');
				labelInput.type = 'text';
				labelInput.value = block.label ?? '';
				labelInput.placeholder = t('v2.layout.label');
				labelInput.setAttribute('aria-label', t('v2.layout.field-label', { field: id }));
				owner.registerDomEvent(labelInput, 'input', () => {
					const next = structuredClone(this.value);
					next.blocks.find((item) => item.id === id)!.label = labelInput.value;
					this.commit(next, false);
				});
				owner.registerDomEvent(labelInput, 'blur', () => {
					name.textContent = fieldName();
				});
				owner.registerDomEvent(labelInput, 'keydown', (event) => {
					if (event.key === 'Enter') {
						event.preventDefault();
						labelInput.blur();
						name.textContent = fieldName();
					}
				});
				details.append(labelInput);
				for (const key of ['showLabel', 'empty', 'horizontal'] as const) {
					const label = document.createElement('label'),
						checkbox = document.createElement('input');
					checkbox.type = 'checkbox';
					checkbox.checked =
						key === 'showLabel'
							? block.showLabel
							: key === 'horizontal'
								? block.horizontal === true
								: block.empty === 'indicator';
					label.append(checkbox, document.createTextNode(t(`v2.layout.${key}`)));
					owner.registerDomEvent(checkbox, 'change', () => {
						const next = structuredClone(this.value),
							changed = next.blocks.find((item) => item.id === id)!;
						if (key === 'showLabel') changed.showLabel = checkbox.checked;
						else if (key === 'horizontal') changed.horizontal = checkbox.checked;
						else changed.empty = checkbox.checked ? 'indicator' : 'omit';
						this.commit(next, false);
					});
					details.append(label);
				}
				cell.append(details);
				fields.append(cell);
			}
			section.append(fields);
			rowList.append(section);
		}
		const newRow = document.createElement('div');
		newRow.className = 'jira-kanban-layout-new-row';
		newRow.dataset.layoutTarget = '';
		newRow.textContent = t('v2.layout.new-row');
		builder.append(newRow);
		const add = document.createElement('div');
		add.className = 'jira-kanban-layout-add';
		const property = this.propertyInput(owner, '', t('v2.layout.add-property'), () => undefined);
		property.dataset.action = 'layout-new-property';
		const appendBlock = (block: Omit<CardLayoutBlockV2, 'id'>): void => {
			const next = structuredClone(this.value);
			let id: string;
			do {
				id = `field-${++this.sequence}`;
			} while (next.blocks.some((block) => block.id === id));
			const currentRows = structuredClone(layoutRows(next));
			if (currentRows.length >= MAX_LAYOUT_EDITOR_ROWS) throw new Error();
			let rowId = `row-${this.sequence}`;
			while (currentRows.some((row) => row.id === rowId)) rowId += '-new';
			next.blocks.push({ ...block, id });
			next.rows = [...currentRows, { id: rowId, blockIds: [id] }];
			this.commit(next);
		};
		const addButton = this.button(owner, t('v2.layout.add-field'), () => {
			try {
				const normalized = normalizeProperty(property.value.trim());
				if (!property.value.trim()) throw new Error();
				appendBlock({
					kind: 'text',
					property: normalized,
					showLabel: true,
					visible: true,
					empty: 'omit',
				});
			} catch {
				this.message.textContent = t('v2.layout.add-error');
			}
		});
		addButton.dataset.action = 'add-layout-field';
		add.append(property, addButton);
		const timer = this.button(owner, t('v2.timekeep.add'), () => {
			try {
				appendBlock({
					kind: 'integration',
					provider: 'timekeep',
					showLabel: false,
					visible: true,
					empty: 'indicator',
				});
			} catch {
				this.message.textContent = t('v2.layout.add-error');
			}
		});
		timer.dataset.action = 'add-layout-timekeep';
		add.append(timer);
		builder.append(add);
		this.el.append(this.message);
		this.renderPreview();
		if (focused)
			Array.from(this.el.querySelectorAll<HTMLElement>('[aria-label]'))
				.find((el) => el.getAttribute('aria-label') === focused)
				?.focus();
	}
}
