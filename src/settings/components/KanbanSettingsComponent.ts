import { Component, Notice, Setting } from 'obsidian';
import type { SettingsComponent, SettingsComponentProps } from '../../interfaces/settingsTypes';
import type { CardSnapshot, DisplayValue } from '../../interfaces/kanban';
import { readKanbanDefaults } from '../../kanban/config/settingsState';
import { PresentationDraftV2 } from '../../kanban/config/settingsDraft';
import { CreationSettingsDraftV2 } from '../../kanban/config/creationSettings';
import { CreationSettingsEditor } from '../../kanban/settings/CreationSettingsEditor';
import { SettingsEditor, type SettingsEditorOptions } from '../../kanban/settings/SettingsEditor';
import { cardLayoutStyles } from '../../kanban/cardLayoutStyles';
import { useTranslations } from '../../localization/translator';

const t = useTranslations('kanban').t;
export class KanbanSettingsComponent implements SettingsComponent {
	private owner: Component | null = null;
	constructor(private readonly props: SettingsComponentProps) {}
	hide(): void {
		this.owner?.unload();
		this.owner = null;
	}
	render(container: HTMLElement): void {
		this.hide();
		const { plugin, app } = this.props,
			store = plugin.kanbanDefaultsStore;
		const owner = new Component();
		owner.load();
		this.owner = owner;
		let active = true;
		const root = document.createElement('div');
		root.className = 'jira-kanban-global-settings';
		container.append(root);
		owner.register(() => {
			active = false;
			root.remove();
		});
		const style = document.createElement('style');
		style.textContent = cardLayoutStyles;
		root.append(style);
		new Setting(root).setDesc(t('v2.defaults.global-help'));
		const message = document.createElement('div');
		message.setAttribute('role', 'status');
		message.className = 'jira-kanban-layout-message';
		const refresh = new Setting(root).addButton((button) => {
			button.setButtonText(t('refresh'));
			button.buttonEl.dataset.action = 'refresh-global-defaults';
			button.onClick(async () => {
				button.setDisabled(true);
				try {
					const result = await store.refresh();
					if (!active) return;
					if (result?.kind === 'unconfirmed') {
						message.textContent = t('v2.defaults.unconfirmed');
						button.setDisabled(false);
					} else this.render(container);
				} catch {
					if (active) {
						message.textContent = t('v2.defaults.unconfirmed');
						button.setDisabled(false);
					}
				}
			});
		});
		refresh.settingEl.hidden = !store.unconfirmed;
		refresh.settingEl.style.display = store.unconfirmed ? '' : 'none';
		const state = readKanbanDefaults(
			plugin.settings.kanbanDefaults,
			Object.prototype.hasOwnProperty.call(plugin.settings, 'kanbanDefaults'),
		);
		if (state.kind !== 'ready' || store.unconfirmed) {
			message.textContent = t(store.unconfirmed ? 'v2.defaults.unconfirmed' : 'v2.defaults.unavailable');
			root.append(message);
			return;
		}
		const value = structuredClone(state.value);
		const { properties, sample } = this.createPreview();
		new Setting(root).setDesc(
			sample ? t('v2.defaults.sample', { path: sample.filePath }) : t('v2.layout.no-sample'),
		);
		const controls = document.createElement('fieldset');
		controls.className = 'jira-kanban-defaults-controls';
		root.append(controls);
		let saves: Promise<unknown> = Promise.resolve();
		const persist = (edit: (next: typeof value) => void): Promise<boolean> => {
			const operation = saves.then(async () => {
				try {
					const expected = store.capture();
					const current = readKanbanDefaults(
						plugin.settings.kanbanDefaults,
						Object.prototype.hasOwnProperty.call(plugin.settings, 'kanbanDefaults'),
					);
					if (current.kind !== 'ready') throw new Error('defaults-unavailable');
					const next = structuredClone(current.value);
					edit(next);
					const result = await store.save(expected, next);
					if (result.kind === 'confirmed') return true;
					new Notice(
						t(
							`v2.defaults.${result.kind === 'unconfirmed' ? 'unconfirmed' : result.kind === 'not-applied' ? 'not-applied' : 'conflict'}`,
						),
					);
				} catch {
					new Notice(t('v2.defaults.conflict'));
				}
				if (active && store.unconfirmed) {
					message.textContent = t('v2.defaults.unconfirmed');
					refresh.settingEl.hidden = false;
					refresh.settingEl.style.display = '';
					controls.disabled = true;
				}
				return false;
			});
			saves = operation;
			return operation;
		};
		const editor = owner.addChild(
			new SettingsEditor(app, {
				draft: new PresentationDraftV2(value, 'global'),
				properties,
				sample,
				onChange: (key) => {
					const selected = structuredClone(value.presentation[key]);
					void persist((next) => {
						if (selected === undefined) delete next.presentation[key];
						else Object.assign(next.presentation, { [key]: selected });
					});
				},
				commitLayout: (layout) => {
					const expectedLayout = JSON.stringify(value.presentation.cardLayout);
					return persist((next) => {
						if (JSON.stringify(next.presentation.cardLayout) !== expectedLayout)
							throw new Error('layout-draft-conflict');
						if (layout === undefined) delete next.presentation.cardLayout;
						else next.presentation.cardLayout = structuredClone(layout);
					});
				},
			}),
		);
		editor.render(controls);
		const creationEditor = owner.addChild(
			new CreationSettingsEditor(
				new CreationSettingsDraftV2(
					value,
					'global',
					undefined,
					plugin.settings.global.issuesFolder,
					plugin.settings.global.templatePath,
				),
				app,
				(key) => {
					const selected = value.creation?.[key];
					void persist((next) => {
						const creation = { ...next.creation };
						if (selected === undefined) delete creation[key];
						else creation[key] = selected;
						if (Object.keys(creation).length) next.creation = creation;
						else delete next.creation;
					});
				},
			),
		);
		creationEditor.render(controls);
		root.append(message);
	}
	private createPreview(): Pick<SettingsEditorOptions, 'properties' | 'sample'> {
		const { app } = this.props;
		const activeFile = app.workspace.getActiveFile(),
			file = activeFile?.extension === 'md' ? activeFile : app.vault.getMarkdownFiles()[0];
		const frontmatter = file ? (app.metadataCache.getFileCache(file)?.frontmatter ?? {}) : {};
		const display = (value: unknown): DisplayValue =>
			typeof value === 'string' ||
			typeof value === 'boolean' ||
			(typeof value === 'number' && Number.isFinite(value))
				? value
				: Array.isArray(value)
					? (value.filter((item) => ['string', 'boolean', 'number'].includes(typeof item)) as DisplayValue[])
					: null;
		const cachedProperties = Object.entries(frontmatter)
			.filter(([key]) => key !== 'position')
			.map(([key, value]) => ({ property: `note.${key}`, value: display(value) }));
		const properties = [
			...new Set([
				'note.summary',
				'note.status',
				'note.assignee',
				'note.priority',
				'note.labels',
				'file.name',
				'file.path',
				...cachedProperties.map((item) => item.property),
			]),
		];
		const sample: CardSnapshot | undefined = file
			? {
					cardId: 'global-preview',
					file,
					filePath: file.path,
					fileCtime: file.stat.ctime,
					issueKey: '',
					issueRef: null,
					summary: file.basename,
					actualGroupValue: { kind: 'no-value' },
					status: null,
					properties: [
						...cachedProperties,
						{ property: 'file.name', value: file.name },
						{ property: 'file.path', value: file.path },
					],
					displayedChildren: [],
					pending: null,
				}
			: undefined;
		return { properties, sample };
	}
}
