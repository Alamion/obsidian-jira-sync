import { Component, Modal } from 'obsidian';
import type { App, BasesPropertyId, BasesViewConfig } from 'obsidian';
import type { BoardConfigV1, Scalar } from '../interfaces/kanban';
import { getGrouping, parseBoardConfig, patchBoardConfig, setGrouping } from '../kanban/boardConfig';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;

/** Field-specific column edits always patch the latest saved JSON. */
export class KanbanColumnsModal extends Modal {
	private owner = new Component();
	private error = document.createElement('div');
	constructor(
		app: App,
		private config: BasesViewConfig,
		private properties: BasesPropertyId[],
		private changed: () => void,
	) {
		super(app);
	}
	onOpen(): void {
		this.render();
	}
	onClose(): void {
		this.owner.unload();
		this.contentEl.replaceChildren();
	}
	private button(parent: HTMLElement, text: string, action: string, callback: () => void): HTMLButtonElement {
		const button = document.createElement('button');
		button.textContent = text;
		button.dataset.action = action;
		this.owner.registerDomEvent(button, 'click', callback);
		parent.append(button);
		return button;
	}
	private input(parent: HTMLElement, text: string, name: string, value: string): HTMLInputElement {
		const label = document.createElement('label');
		label.textContent = text;
		const input = document.createElement('input');
		input.name = name;
		input.value = value;
		label.append(input);
		parent.append(label);
		return input;
	}
	private patch(patch: (board: BoardConfigV1) => void): void {
		try {
			patchBoardConfig(this.config, patch);
			this.changed();
			this.render();
		} catch {
			this.error.textContent = t('column-error');
		}
	}
	private render(): void {
		this.owner.unload();
		this.owner = new Component();
		this.owner.load();
		this.contentEl.replaceChildren();
		this.contentEl.classList.add('jira-kanban-columns');
		const title = document.createElement('h2');
		title.textContent = t('columns');
		this.contentEl.append(title);
		this.error = document.createElement('div');
		this.error.className = 'jira-kanban-warning';
		this.error.setAttribute('role', 'alert');
		this.contentEl.append(this.error);
		const parsed = parseBoardConfig(this.config.get('jiraKanban'));
		if (parsed.readOnly) {
			this.error.textContent = t(parsed.warning!);
			return;
		}
		const property = getGrouping(this.config, parsed.config).property;
		const grouping = this.input(this.contentEl, t('group-property'), 'group-property', property);
		const list = document.createElement('datalist');
		list.id = `jira-kanban-properties-${Math.random().toString(36).slice(2)}`;
		for (const id of this.properties) {
			const option = document.createElement('option');
			option.value = id;
			list.append(option);
		}
		grouping.setAttribute('list', list.id);
		this.contentEl.append(list);
		this.button(this.contentEl, t('apply-group'), 'apply-group', () => {
			try {
				if (parseBoardConfig(this.config.get('jiraKanban')).readOnly) throw new Error();
				setGrouping(this.config, grouping.value, parsed.config);
				this.changed();
				this.render();
			} catch {
				this.error.textContent = t('column-error');
			}
		});
		const columns = parsed.config.columnsByProperty[property] ?? [];
		for (const column of columns) {
			const row = document.createElement('div');
			row.className = 'jira-kanban-column-editor';
			row.dataset.columnId = column.id;
			this.contentEl.append(row);
			const value = this.input(row, t('column-value'), 'column-value', String(column.value));
			const type = document.createElement('select');
			type.setAttribute('aria-label', t('value-type'));
			for (const kind of ['string', 'number', 'boolean']) {
				const option = document.createElement('option');
				option.value = kind;
				option.textContent = t(`types.${kind}`);
				type.append(option);
			}
			type.value = typeof column.value;
			row.append(type);
			const label = this.input(row, t('column-label'), 'column-label', column.label);
			const save = (): void =>
				this.patch((board) => {
					const current = board.columnsByProperty[property]?.find((item) => item.id === column.id);
					if (current) {
						current.value = this.typedValue(value.value, type.value);
						current.label = label.value;
					}
				});
			this.button(row, t('save'), 'save', save);
			for (const [action, delta] of [
				['up', -1],
				['down', 1],
			] as const)
				this.button(row, t(action), action, () =>
					this.patch((board) => {
						const definitions = board.columnsByProperty[property] ?? [];
						const index = definitions.findIndex((item) => item.id === column.id);
						if (index >= 0 && index + delta >= 0 && index + delta < definitions.length)
							[definitions[index], definitions[index + delta]] = [
								definitions[index + delta],
								definitions[index],
							];
					}),
				);
			this.button(row, column.collapsed ? t('expand') : t('collapse'), 'collapse', () =>
				this.patch((board) => {
					const current = board.columnsByProperty[property]?.find((item) => item.id === column.id);
					if (current) current.collapsed = !current.collapsed;
				}),
			);
			this.button(row, t('remove'), 'remove', () =>
				this.patch((board) => {
					board.columnsByProperty[property] = (board.columnsByProperty[property] ?? []).filter(
						(item) => item.id !== column.id,
					);
				}),
			);
		}
		const add = document.createElement('div');
		add.className = 'jira-kanban-column-editor';
		this.contentEl.append(add);
		const value = this.input(add, t('column-value'), 'new-value', '');
		const label = this.input(add, t('column-label'), 'new-label', '');
		this.button(add, t('add-column'), 'add', () =>
			this.patch((board) => {
				const definitions = board.columnsByProperty[property] ?? [];
				let index = 0;
				while (definitions.some((item) => item.id === `column-${index}`)) index++;
				board.columnsByProperty[property] = [
					...definitions,
					{
						id: `column-${index}`,
						value: value.value,
						label: label.value || value.value,
						collapsed: false,
						wipLimit: null,
					},
				];
			}),
		);
		const fallback = document.createElement('p');
		fallback.textContent = t('fallback-explanation');
		this.contentEl.append(fallback);
		this.button(this.contentEl, t('close'), 'close', () => this.close());
	}
	private typedValue(text: string, type: string): Scalar {
		if (type === 'number') {
			if (!text.trim() || !Number.isFinite(Number(text))) throw new Error();
			return Number(text);
		}
		if (type === 'boolean') {
			if (text !== 'true' && text !== 'false') throw new Error();
			return text === 'true';
		}
		return text;
	}
}
