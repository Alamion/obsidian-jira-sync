import { Component, Modal } from 'obsidian';
import type { App, BasesPropertyId, BasesViewConfig } from 'obsidian';
import type JiraPlugin from '../main';
import { captureRequestContext, resolveContextConnection, resolveKanbanConnection } from '../tools/kanbanConnection';
import { kanbanMappings } from '../tools/mapObsidianJiraFields';
import { readKanbanFrontmatter, noteProperty } from '../file_operations/kanbanMove';
import { fetchAssignableUsers, fetchDetailedTransitions, fetchIssueEditMetadata } from '../api/issues';
import { assigneePayload, evaluateFieldTarget, isRecord } from '../kanban/movePermissions';
import { kanbanProblem } from '../kanban/moveService';
import { moveReason } from '../kanban/moveMessages';
import type { CardSnapshot } from '../interfaces/kanban';
import type { BoardConfigV1, Scalar } from '../interfaces/kanban';
import { getGrouping, parseBoardConfig, patchBoardConfig, setGrouping } from '../kanban/boardConfig';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;

/** Field-specific column edits always patch the latest saved JSON. */
export class KanbanColumnsModal extends Modal {
	private owner = new Component();
	private error = document.createElement('div');
	private revision = 0;
	constructor(
		app: App,
		private config: BasesViewConfig,
		private properties: BasesPropertyId[],
		private changed: () => void,
		private plugin?: JiraPlugin,
		private cards: () => CardSnapshot[] = () => [],
	) {
		super(app);
	}
	onOpen(): void {
		this.render();
	}
	onClose(): void {
		this.revision++;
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
		input.type = 'text';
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
		this.revision++;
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
		this.renderBindings(property);
		const fallback = document.createElement('p');
		fallback.textContent = t('fallback-explanation');
		this.contentEl.append(fallback);
		this.button(this.contentEl, t('close'), 'close', () => this.close());
	}
	private renderBindings(property: string): void {
		const plugin = this.plugin;
		if (!plugin) return;
		const section = document.createElement('section');
		section.className = 'jira-kanban-bindings';
		const heading = document.createElement('h3');
		heading.textContent = t('bindings-title');
		section.append(heading);
		this.contentEl.append(section);
		const select = (
			name: string,
			label: string,
			choices: Array<{ value: string; label: string }>,
		): HTMLSelectElement => {
			const wrapper = document.createElement('label');
			wrapper.textContent = label;
			const el = document.createElement('select');
			el.name = name;
			for (const choice of choices) {
				const option = document.createElement('option');
				option.value = choice.value;
				option.textContent = choice.label;
				el.append(option);
			}
			wrapper.append(el);
			section.append(wrapper);
			return el;
		};
		const file = select(
			'binding-file',
			t('binding-file'),
			this.cards().map((card) => ({ value: card.filePath, label: card.issueKey + ' — ' + card.filePath })),
		);
		const connection = select(
			'binding-connection',
			t('binding-connection'),
			plugin.settings.connections.map((configured) => ({
				value: configured.connectionId,
				label: configured.name,
			})),
		);
		const revision = this.revision;
		const currentCard = (): CardSnapshot => {
			const card = this.cards().find((card) => card.filePath === file.value);
			if (!card || plugin.app.vault.getFileByPath(card.filePath) !== card.file)
				throw new Error('note-missing-or-reused');
			return card;
		};
		this.button(section, t('bind-note'), 'bind-note', () => {
			void (async () => {
				try {
					const card = currentCard(),
						context = captureRequestContext(plugin.settings.connections, connection.value);
					const fm = await readKanbanFrontmatter(plugin, card.file);
					if (revision !== this.revision) return;
					resolveContextConnection(plugin.settings.connections, context);
					this.patch((board) => {
						if (currentCard().file !== card.file || fm[noteProperty(board.fields.key)] !== card.issueKey)
							throw new Error('note-key-or-roles-changed');
						board.connectionBindings = board.connectionBindings.filter(
							(binding) => binding.path !== card.filePath,
						);
						board.connectionBindings.push({
							path: card.filePath,
							issueKey: card.issueKey,
							connectionId: context.connectionId,
						});
					});
				} catch {
					if (revision === this.revision) this.error.textContent = t('binding-error');
				}
			})();
		});
		const columns = parseBoardConfig(this.config.get('jiraKanban')).config.columnsByProperty[property] ?? [];
		const column = select(
			'target-column',
			t('target-column'),
			columns.map((column) => ({ value: column.id, label: column.label })),
		);
		const query = this.input(section, t('assignee-query'), 'assignee-query', '');
		const identityKind = select('assignee-identity', t('assignee-identity'), [
			{ value: 'cloud', label: t('cloud-identity') },
			{ value: 'server', label: t('server-identity') },
		]);
		const choices = document.createElement('div');
		choices.className = 'jira-kanban-target-choices';
		section.append(choices);
		this.button(section, t('load-targets'), 'load-targets', () => {
			void (async () => {
				try {
					choices.replaceChildren();
					const card = currentCard(),
						parsed = parseBoardConfig(this.config.get('jiraKanban'));
					if (parsed.readOnly || getGrouping(this.config, parsed.config).property !== property)
						throw new Error('field-read-only');
					const definition = parsed.config.columnsByProperty[property]?.find(
						(item) => item.id === column.value,
					);
					if (!definition) throw new Error('invalid-target-column');
					const fm = await readKanbanFrontmatter(plugin, card.file);
					if (fm[noteProperty(parsed.config.fields.key)] !== card.issueKey)
						throw new Error('note-key-or-roles-changed');
					const resolved = resolveKanbanConnection(
						{ filePath: card.filePath, issueKey: card.issueKey, urls: [fm.self, fm.link, fm.openLink] },
						plugin.settings.connections,
						parsed.config.connectionBindings,
					);
					if (resolved.kind === 'blocked') throw new Error(resolved.reason);
					const context = resolved.context,
						local = noteProperty(property),
						mapping = kanbanMappings(plugin)[local],
						field = mapping?.jiraFieldName ?? local;
					if (!mapping) throw new Error('mapping-unavailable');
					const candidates: Array<{ label: string; value: unknown }> = [];
					if (field === 'status') {
						const offers = await fetchDetailedTransitions(plugin, card.issueKey, context, 0);
						const seen = new Set<string>();
						for (const offer of offers)
							if (!seen.has(offer.destination.id)) {
								seen.add(offer.destination.id);
								candidates.push({
									label: offer.destination.name + ' (' + offer.destination.id + ')',
									value: { id: offer.destination.id },
								});
							}
					} else {
						const metadata = (await fetchIssueEditMetadata(plugin, card.issueKey, context))[field];
						const users =
							field === 'assignee' && query.value.trim()
								? await fetchAssignableUsers(
										plugin,
										card.issueKey,
										query.value.trim(),
										identityKind.value === 'cloud' ? 'cloud' : 'server',
										context,
									)
								: [];
						if (field === 'assignee')
							for (const user of users) {
								const value = assigneePayload(user);
								if (evaluateFieldTarget(field, metadata, value, users).state === 'allowed')
									candidates.push({
										label: (user.displayName ?? '') + ' (' + Object.values(value)[0] + ')',
										value,
									});
							}
						else {
							for (const value of metadata?.allowedValues ?? [definition.value]) {
								const canonical = isRecord(value) ? { id: value.id } : value;
								if (evaluateFieldTarget(field, metadata, canonical).state === 'allowed')
									candidates.push({
										label: isRecord(value)
											? String(value.name ?? value.value ?? value.id) +
												' (' +
												String(value.id) +
												')'
											: String(value),
										value: canonical,
									});
							}
						}
					}
					if (revision !== this.revision) return;
					resolveContextConnection(plugin.settings.connections, context);
					if (!candidates.length) {
						choices.textContent = t('no-targets');
						return;
					}
					for (const candidate of candidates)
						this.button(choices, candidate.label, 'bind-field-target', () => {
							void (async () => {
								try {
									const latestFm = await readKanbanFrontmatter(plugin, card.file);
									if (revision !== this.revision) return;
									resolveContextConnection(plugin.settings.connections, context);
									this.patch((board) => {
										const latest = board.columnsByProperty[property]?.find(
											(item) => item.id === definition.id,
										);
										const ownership = resolveKanbanConnection(
											{
												filePath: card.filePath,
												issueKey: card.issueKey,
												urls: [latestFm.self, latestFm.link, latestFm.openLink],
											},
											plugin.settings.connections,
											board.connectionBindings,
										);
										if (
											currentCard().file !== card.file ||
											latestFm[noteProperty(board.fields.key)] !== card.issueKey ||
											!latest ||
											latest.value !== definition.value ||
											ownership.kind !== 'resolved' ||
											ownership.issueRef.connectionId !== context.connectionId ||
											getGrouping(this.config, board).property !== property ||
											kanbanMappings(plugin)[local] !== mapping
										)
											throw new Error('stale-source');
										board.fieldTargets = board.fieldTargets.filter(
											(target) =>
												!(
													target.connectionId === context.connectionId &&
													target.property === property &&
													target.localValue === definition.value
												),
										);
										board.fieldTargets.push({
											connectionId: context.connectionId,
											property,
											localValue: definition.value,
											jiraField: field,
											jiraValue: candidate.value,
										});
									});
								} catch {
									if (revision === this.revision) this.error.textContent = t('binding-error');
								}
							})();
						});
				} catch (error) {
					if (revision === this.revision) this.error.textContent = moveReason(kanbanProblem(error));
				}
			})();
		});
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
