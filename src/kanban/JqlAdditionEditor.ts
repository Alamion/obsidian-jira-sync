import { Component, Setting } from 'obsidian';
import type JiraPlugin from '../main';
import { useTranslations } from '../localization/translator';
import { JQLPreview } from '../settings/components/JQLPreview';
import { captureRequestContext, resolveContextConnection } from '../tools/kanbanConnection';
import { importConnections, preferredImportConnection } from './creation/importPreferences';
import { captureJqlAddition, type JqlAdditionSource } from '../sync/jqlAddition';
import { jqlAdditionPolicy, type JqlAdditionRow, type JqlAdditionDraft } from '../sync/jqlAdditionConfig';

const t = useTranslations('kanban').t;

export class JqlAdditionEditor extends Component {
	readonly el = document.createElement('div');
	private enabled = false;
	private rows: JqlAdditionRow[] = [];
	private previews: JQLPreview[] = [];
	private alive = false;
	private readonly body = document.createElement('div');
	private readonly error = document.createElement('p');
	constructor(
		private readonly plugin: JiraPlugin,
		initial?: JqlAdditionDraft,
		private readonly changed?: (draft: JqlAdditionDraft) => void,
	) {
		super();
		this.enabled = initial?.enabled ?? false;
		this.rows = initial ? (JSON.parse(JSON.stringify(initial.rows)) as JqlAdditionRow[]) : [];
	}
	get value(): JqlAdditionDraft {
		return JSON.parse(JSON.stringify({ enabled: this.enabled, rows: this.rows })) as JqlAdditionDraft;
	}
	private defaultRow(): JqlAdditionRow {
		const connectionId = preferredImportConnection(this.plugin);
		try {
			return {
				connectionId,
				jql: '',
				context: captureRequestContext(this.plugin.settings.connections, connectionId),
			};
		} catch {
			return { connectionId, jql: '' };
		}
	}
	onload(): void {
		this.alive = true;
		this.el.className = 'jira-kanban-jql-addition';
		new Setting(this.el).setName(t('v2.jql-addition.enable')).addToggle((toggle) => {
			toggle.toggleEl.dataset.jqlAdditionEnabled = '';
			toggle.toggleEl.setAttribute('aria-label', t('v2.jql-addition.enable'));
			toggle.toggleEl.querySelector('input')?.setAttribute('aria-label', t('v2.jql-addition.enable'));
			toggle.setValue(this.enabled).onChange((value) => {
				this.enabled = value;
				this.body.hidden = !value;
				this.error.textContent = '';
				this.changed?.(this.value);
			});
		});
		this.body.hidden = !this.enabled;
		this.el.append(this.body, this.error);
		this.error.setAttribute('role', 'alert');
		if (!this.rows.length) this.rows.push(this.defaultRow());
		this.renderRows();
	}
	onunload(): void {
		this.alive = false;
		this.previews.forEach((preview) => preview.clear());
		this.el.remove();
	}
	capture(): JqlAdditionSource[] | null {
		if (!this.enabled) return [];
		try {
			const values = captureJqlAddition(this.plugin, this.value);
			this.error.textContent = '';
			return values;
		} catch {
			this.error.textContent = t('v2.jql-addition.invalid');
			return null;
		}
	}
	private renderRows(): void {
		this.previews.forEach((preview) => preview.clear());
		this.previews = [];
		this.body.replaceChildren();
		this.body.createEl('p', { text: t('v2.jql-addition.help', { limit: jqlAdditionPolicy.maxMatches }) });
		for (const row of this.rows) {
			const container = this.body.createDiv();
			container.dataset.jqlAdditionRow = '';
			const invalidate = (): void => {
				preview.clear();
				this.error.textContent = '';
				this.changed?.(this.value);
			};
			new Setting(container).setName(t('v2.creation.connection')).addDropdown((dropdown) => {
				dropdown.selectEl.dataset.jqlAdditionConnection = '';
				dropdown.selectEl.setAttribute('aria-label', t('v2.creation.connection'));
				dropdown.addOption('', t('v2.creation.choose'));
				for (const option of importConnections(this.plugin)) dropdown.addOption(option.id, option.name);
				if (
					row.connectionId &&
					!importConnections(this.plugin).some((option) => option.id === row.connectionId)
				)
					dropdown.addOption(row.connectionId, t('v2.jql-addition.unavailable'));
				dropdown.setValue(row.connectionId).onChange((value) => {
					row.connectionId = value;
					try {
						row.context = captureRequestContext(this.plugin.settings.connections, value);
					} catch {
						delete row.context;
					}
					this.changed?.(this.value);
					this.renderRows();
				});
			});
			const presets =
				this.plugin.settings.connections.find((c) => c.connectionId === row.connectionId)?.jqlPresets ?? [];
			let input: HTMLTextAreaElement;
			new Setting(container).setName(t('v2.jql-addition.preset')).addDropdown((dropdown) => {
				dropdown.selectEl.dataset.jqlAdditionPreset = '';
				dropdown.selectEl.setAttribute('aria-label', t('v2.jql-addition.preset'));
				dropdown.addOption('', '—');
				for (const [index, preset] of presets.entries()) dropdown.addOption(String(index), preset.name);
				dropdown.onChange((value) => {
					if (value === '') return;
					row.jql = presets[Number(value)].query;
					input.value = row.jql;
					invalidate();
				});
			});
			new Setting(container).setName('JQL').addTextArea((text) => {
				input = text.inputEl;
				input.dataset.jqlAdditionQuery = '';
				input.setAttribute('aria-label', 'JQL');
				text.setValue(row.jql).onChange((value) => {
					row.jql = value;
					invalidate();
				});
			});
			const actions = new Setting(container);
			actions.addButton((button) =>
				button.setButtonText(t('v2.jql-addition.check')).onClick(() => {
					try {
						if (!row.context) throw new Error('connection-unavailable');
						resolveContextConnection(this.plugin.settings.connections, row.context);
						const context = captureRequestContext(this.plugin.settings.connections, row.connectionId),
							query = row.jql;
						void preview.loadPreview(query, {
							context,
							current: () =>
								this.alive &&
								row.jql === query &&
								row.connectionId === context.connectionId &&
								this.rows.includes(row),
						});
					} catch {
						this.error.textContent = t('v2.jql-addition.invalid');
					}
				}),
			);
			actions.controlEl.querySelector('button')!.dataset.jqlAdditionCheck = '';
			if (this.rows.length > 1)
				actions.addExtraButton((button) =>
					button
						.setIcon('x')
						.setTooltip(t('v2.jql-addition.remove'))
						.onClick(() => {
							this.rows = this.rows.filter((item) => item !== row);
							this.changed?.(this.value);
							this.renderRows();
						}),
				);
			const preview = new JQLPreview(this.plugin, container.createDiv(), 5);
			this.previews.push(preview);
			preview.clear();
		}
		new Setting(this.body).addButton((button) => {
			button.buttonEl.dataset.jqlAdditionAdd = '';
			return button
				.setButtonText(t('v2.jql-addition.add'))
				.setDisabled(this.rows.length >= jqlAdditionPolicy.maxSources)
				.onClick(() => {
					this.rows.push(this.defaultRow());
					this.changed?.(this.value);
					this.renderRows();
				});
		});
	}
}
