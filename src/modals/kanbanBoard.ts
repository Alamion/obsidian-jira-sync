import { Component, Modal, normalizePath, parsePropertyId, stringifyYaml } from 'obsidian';
import type JiraPlugin from '../main';
import type { BoardConfigV1 } from '../interfaces/kanban';
import { defaultBoardConfig, normalizeProperty, parseBoardConfig, scalarId } from '../kanban/boardConfig';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;

/** Create only a new Base; source notes and connection settings are read-only. */
export class KanbanBoardModal extends Modal {
	private owner = new Component();
	constructor(private plugin: JiraPlugin) {
		super(plugin.app);
	}
	onOpen(): void {
		this.owner.load();
		this.contentEl.classList.add('jira-kanban-create');
		const title = document.createElement('h2');
		title.textContent = t('create-title');
		this.contentEl.append(title);
		const input = (labelText: string, name: string, value: string): HTMLInputElement => {
			const label = document.createElement('label');
			label.textContent = labelText;
			const el = document.createElement('input');
			el.name = name;
			el.value = value;
			label.append(el);
			this.contentEl.append(label);
			return el;
		};
		const name = input(t('base-name'), 'base-name', t('default-name'));
		const location = input(t('base-folder'), 'base-folder', '');
		const source = input(t('source-folder'), 'source-folder', this.plugin.settings.global.issuesFolder);
		const grouping = input(t('group-property'), 'group-property', 'note.status');
		const defaults = defaultBoardConfig();
		const roles = new Map<keyof BoardConfigV1['fields'], HTMLInputElement>();
		for (const role of Object.keys(defaults.fields) as Array<keyof BoardConfigV1['fields']>)
			roles.set(role, input(t(`roles.${role}`), `role-${role}`, defaults.fields[role]));
		const alias = document.createElement('button');
		alias.textContent = t('use-tags');
		alias.dataset.action = 'use-tags';
		this.owner.registerDomEvent(alias, 'click', () => {
			roles.get('labels')!.value = 'note.tags';
		});
		this.contentEl.append(alias);
		const label = document.createElement('label');
		label.textContent = t('initial-columns');
		const initial = document.createElement('textarea');
		initial.name = 'initial-columns';
		label.append(initial);
		this.contentEl.append(label);
		const hint = document.createElement('p');
		hint.textContent = t('initial-columns-help');
		this.contentEl.append(hint);
		const connectionLabel = document.createElement('label');
		connectionLabel.textContent = t('connection');
		const connection = document.createElement('select');
		connection.name = 'connection';
		const unbound = document.createElement('option');
		unbound.value = '';
		unbound.textContent = t('unbound');
		connection.append(unbound);
		for (const configured of this.plugin.settings.connections) {
			const option = document.createElement('option');
			option.value = configured.connectionId;
			option.textContent = configured.name;
			connection.append(option);
		}
		connectionLabel.append(connection);
		this.contentEl.append(connectionLabel);
		const error = document.createElement('div');
		error.className = 'jira-kanban-warning';
		error.setAttribute('role', 'alert');
		this.contentEl.append(error);
		const create = document.createElement('button');
		create.textContent = t('create');
		create.dataset.action = 'create';
		this.contentEl.append(create);
		this.owner.registerDomEvent(create, 'click', () => {
			create.disabled = true;
			void (async () => {
				try {
					if (!this.plugin.kanbanAvailability.available) throw new Error();
					const baseName = name.value.trim().replace(/\.base$/, '');
					if (!baseName || /[\\/:*?"<>|\r\n]/.test(baseName) || baseName === '.' || baseName === '..')
						throw new Error();
					const folder = normalizePath(location.value.trim());
					if (location.value.trim() && !this.app.vault.getFolderByPath(folder)) throw new Error();
					const sourceFolder = normalizePath(source.value.trim());
					if (source.value.trim() && !this.app.vault.getFolderByPath(sourceFolder)) throw new Error();
					const path = normalizePath(`${location.value.trim() ? `${folder}/` : ''}${baseName}.base`);
					if (this.app.vault.getAbstractFileByPath(path)) throw new Error();
					const config = defaultBoardConfig();
					for (const [role, field] of roles) config.fields[role] = normalizeProperty(field.value);
					const property = normalizeProperty(grouping.value);
					const notes = this.app.vault
						.getMarkdownFiles()
						.filter((file) => !source.value.trim() || file.path.startsWith(`${sourceFolder}/`));
					const read = (frontmatter: Record<string, unknown> | undefined, id: string): unknown => {
						const parsed = parsePropertyId(normalizeProperty(id));
						return parsed.type === 'note' ? frontmatter?.[parsed.name] : undefined;
					};
					const values = new Map<string, string | number | boolean>();
					for (const file of notes) {
						const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
						const value = read(frontmatter, property);
						if (
							(typeof value === 'string' && value.trim()) ||
							typeof value === 'boolean' ||
							(typeof value === 'number' && Number.isFinite(value))
						)
							values.set(scalarId(value), value);
						const key = read(frontmatter, config.fields.key);
						if (connection.value && typeof key === 'string' && key.trim())
							config.connectionBindings.push({
								path: file.path,
								issueKey: key.trim(),
								connectionId: connection.value,
							});
					}
					const explicit = initial.value
						.split('\n')
						.map((value) => value.trim())
						.filter(Boolean);
					config.columnsByProperty[property] = (explicit.length ? explicit : [...values.values()]).map(
						(value, index) => ({
							id: `column-${index}`,
							value,
							label: String(value),
							collapsed: false,
							wipLimit: null,
						}),
					);
					if (parseBoardConfig(JSON.stringify(config)).readOnly) throw new Error();
					const content = stringifyYaml({
						filters: {
							and: [
								...(source.value.trim() ? [`file.inFolder(${JSON.stringify(sourceFolder)})`] : []),
								'file.ext == "md"',
							],
						},
						views: [
							{
								type: 'jira-kanban',
								name: baseName,
								groupBy: { property, direction: 'ASC' },
								order: [
									...new Set([
										config.fields.key,
										config.fields.summary,
										config.fields.status,
										config.fields.type,
										'note.priority',
										config.fields.assignee,
										config.fields.labels,
									]),
								],
								jiraKanban: JSON.stringify(config),
							},
						],
					});
					const created = await this.app.vault.create(path, content);
					await this.app.workspace.getLeaf(false).openFile(created);
					this.close();
				} catch {
					error.textContent = t('create-error');
					create.disabled = false;
				}
			})();
		});
	}
	onClose(): void {
		this.owner.unload();
		this.contentEl.replaceChildren();
	}
}
