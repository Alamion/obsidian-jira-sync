import { Component, Setting } from 'obsidian';
import type { BoardConfigV2, CardSnapshot, StatusRoutingRuleV2 } from '../../interfaces/kanban';
import { CollapsibleSection } from '../../settings/CollapsibleSection';
import { scalarId } from '../boardConfig';
import { routingReason } from '../moveMessages';
import { useTranslations } from '../../localization/translator';
import {
	addRoutingBinding,
	addRoutingRule,
	routingDraftError,
	routingValues,
	type RoutingMetadataV2,
} from './routingDraft';

const t = useTranslations('kanban').t;
let sequence = 0;
export interface RoutingEditorContext {
	cards: readonly CardSnapshot[];
	connections: readonly { connectionId: string; name: string }[];
	read?: (path: string, ctime: number, connectionId: string) => Promise<RoutingMetadataV2>;
	changed?: () => void;
}
export class RoutingEditor extends Component {
	readonly el = document.createElement('div');
	private owner: Component | null = null;
	private rowsOwner: Component | null = null;
	private account = '';
	private query = '';
	private alive = true;
	private generation = 0;
	private metadata: RoutingMetadataV2 | undefined;
	private bindingsList = document.createElement('div');
	private rulesList = document.createElement('div');
	private message = document.createElement('div');
	private bindingsSection: CollapsibleSection | undefined;
	private rulesSection: CollapsibleSection | undefined;
	private bindingValue = '';
	private bindingStatus = '';
	private newRule: StatusRoutingRuleV2 = { columnId: '', connectionId: '' };
	private ruleColumn: HTMLSelectElement | undefined;
	private valueSelect: HTMLSelectElement | undefined;
	private samplePath: string | undefined;
	private pendingColumnFocus = false;
	private readonly prefix = `jira-routing-${++sequence}`;
	constructor(
		private readonly draft: BoardConfigV2,
		private readonly context: RoutingEditorContext,
	) {
		super();
		this.el.className = 'jira-kanban-routing-editor';
		this.register(() => {
			this.alive = false;
			this.generation++;
			this.el.remove();
		});
		this.render();
	}
	get valid(): boolean {
		return routingDraftError(this.draft) === undefined;
	}
	refresh(): void {
		if (this.alive) this.render();
	}
	focusColumn(columnId: string): void {
		this.newRule.columnId = columnId;
		this.pendingColumnFocus = true;
		this.query = '';
		this.render();
		if (this.rulesSection?.getHeader().getAttribute('aria-expanded') === 'false')
			this.rulesSection.getHeader().click();
		this.ruleColumn?.focus();
	}
	private accountReady(): boolean {
		return this.context.connections.filter((connection) => connection.connectionId === this.account).length === 1;
	}
	private section(
		owner: Component,
		parent: HTMLElement,
		id: string,
		label: string,
		render: (container: HTMLElement) => void,
		open = false,
	): CollapsibleSection {
		const section = new CollapsibleSection(null, parent, { render }, label, open, undefined, owner, true);
		section.getContainer().dataset.routingSection = id;
		section.getContainer().classList.add('jira-kanban-child-section');
		return section;
	}
	private changed(): void {
		const error = routingDraftError(this.draft);
		this.message.textContent = error ? routingReason(error) : '';
		this.context.changed?.();
	}
	private attempt(owner: Component, operation: () => void): void {
		if (!this.alive || this.owner !== owner) return;
		try {
			operation();
			this.render();
		} catch (error) {
			this.message.textContent = routingReason(error instanceof Error ? error.message : 'invalid-rule');
		}
	}
	private text(
		container: HTMLElement,
		field: string,
		value: string,
		change: (value: string) => void,
		list?: 'statuses' | 'transitions' | 'types',
		active: () => boolean = () => true,
	): void {
		const owner = this.owner;
		new Setting(container).setName(t(`v2.routing.${field}`)).addText((input) => {
			input.setValue(value);
			input.inputEl.dataset.routingField = field;
			input.inputEl.setAttribute('aria-label', t(`v2.routing.${field}`));
			if (list) input.inputEl.setAttribute('list', `${this.prefix}-${list}`);
			input.onChange((value) => {
				if (this.alive && this.owner === owner && active()) {
					change(value.trim());
					this.changed();
				}
			});
		});
	}
	private render(): void {
		const opened = new Set(
			[...this.el.querySelectorAll<HTMLElement>('[data-routing-section]')]
				.filter((el) => !el.classList.contains('collapsed'))
				.map((el) => el.dataset.routingSection),
		);
		this.generation++;
		if (this.owner) this.removeChild(this.owner);
		const owner = this.addChild(new Component());
		this.owner = owner;
		this.rowsOwner = null;
		this.el.replaceChildren();
		this.ruleColumn = undefined;
		this.valueSelect = undefined;
		this.bindingsSection = this.rulesSection = undefined;
		this.bindingsList = document.createElement('div');
		this.rulesList = document.createElement('div');
		for (const list of [this.bindingsList, this.rulesList]) list.className = 'jira-kanban-bindings-list';
		this.message = document.createElement('div');
		this.message.className = 'jira-kanban-layout-message';
		this.message.setAttribute('role', 'alert');
		new Setting(this.el).setDesc(t('v2.routing.help'));
		new Setting(this.el).setName(t('v2.routing.connection')).addDropdown((dropdown) => {
			dropdown.addOption('', t('v2.choose-connection'));
			const accounts = new Map(
				this.context.connections.map((connection) => [
					connection.connectionId,
					connection.name || connection.connectionId,
				]),
			);
			for (const entry of [...this.draft.jira.statusBindings, ...this.draft.jira.routing])
				if (!accounts.has(entry.connectionId))
					accounts.set(entry.connectionId, `${entry.connectionId} · ${t('v2.routing.unavailable')}`);
			for (const [id, label] of accounts) dropdown.addOption(id, label);
			dropdown.selectEl.dataset.routingAccount = '';
			dropdown.selectEl.setAttribute('aria-label', t('v2.routing.connection'));
			dropdown.setValue(this.account).onChange((value) => {
				if (!this.alive || this.owner !== owner) return;
				this.account = value;
				this.metadata = undefined;
				this.samplePath = undefined;
				this.bindingValue = this.bindingStatus = '';
				this.newRule = { columnId: this.newRule.columnId, connectionId: value };
				this.render();
			});
		});
		if (!this.account) {
			this.el.append(this.message);
			this.changed();
			return;
		}
		this.renderMetadata(owner);
		if (!this.draft.columnsByProperty[this.draft.jira.fields.status]?.length)
			new Setting(this.el).setDesc(t('v2.routing.no-columns', { property: this.draft.jira.fields.status }));
		new Setting(this.el).setName(t('v2.routing.search')).addSearch((search) => {
			search.setValue(this.query);
			search.inputEl.dataset.routingSearch = '';
			search.inputEl.setAttribute('aria-label', t('v2.routing.search'));
			search.onChange((value) => {
				if (this.alive && this.owner === owner) {
					this.query = value;
					this.renderLists(owner);
				}
			});
		});
		this.bindingsSection = this.section(
			owner,
			this.el,
			'bindings',
			'',
			(container) => {
				container.append(this.bindingsList);
				this.section(
					owner,
					container,
					'add-binding',
					t('v2.routing.add-binding'),
					(container) => {
						new Setting(container).setName(t('v2.routing.local-value')).addDropdown((dropdown) => {
							this.valueSelect = dropdown.selectEl;
							dropdown.selectEl.dataset.routingValue = '';
							dropdown.selectEl.setAttribute('aria-label', t('v2.routing.local-value'));
							dropdown.onChange((value) => {
								if (this.alive && this.owner === owner) this.bindingValue = value;
							});
							this.refreshValues();
						});
						this.text(
							container,
							'status-id',
							this.bindingStatus,
							(value) => {
								this.bindingStatus = value;
							},
							'statuses',
						);
						new Setting(container).addButton((button) => {
							button.setButtonText(t('v2.routing.add-binding')).setDisabled(!this.accountReady());
							button.buttonEl.dataset.action = 'add-status-binding';
							button.onClick(() =>
								this.attempt(owner, () => {
									if (!this.accountReady()) throw new Error('invalid-binding');
									const value = routingValues(this.draft, this.context.cards).find(
										(value) => scalarId(value) === this.bindingValue,
									);
									if (value === undefined) throw new Error('invalid-binding');
									addRoutingBinding(this.draft, {
										connectionId: this.account,
										localValue: value,
										statusId: this.bindingStatus,
									});
									this.bindingStatus = '';
								}),
							);
						});
					},
					opened.has('add-binding'),
				);
			},
			opened.has('bindings'),
		);
		this.rulesSection = this.section(
			owner,
			this.el,
			'rules',
			'',
			(container) => {
				container.append(this.rulesList);
				this.section(
					owner,
					container,
					'add-rule',
					t('v2.routing.new-rule'),
					(container) => {
						new Setting(container).setDesc(t('v2.routing.precedence'));
						const fields = document.createElement('div');
						fields.dataset.newRoutingRule = '';
						container.append(fields);
						this.ruleFields(fields, this.newRule, true);
						new Setting(container).addButton((button) => {
							button
								.setButtonText(t('v2.routing.add-rule'))
								.setDisabled(
									!this.accountReady() ||
										!this.draft.columnsByProperty[this.draft.jira.fields.status]?.length,
								);
							button.buttonEl.dataset.action = 'add-routing-rule';
							button.onClick(() =>
								this.attempt(owner, () => {
									if (!this.accountReady()) throw new Error('invalid-rule');
									addRoutingRule(this.draft, { ...this.newRule, connectionId: this.account });
									this.newRule = { columnId: this.newRule.columnId, connectionId: this.account };
								}),
							);
						});
					},
					opened.has('add-rule') || this.pendingColumnFocus,
				);
			},
			opened.has('rules') || this.pendingColumnFocus,
		);
		this.el.append(this.message);
		this.renderLists(owner);
		this.changed();
		const columnControl = this.el.querySelector<HTMLSelectElement>('[data-routing-column]');
		if (this.pendingColumnFocus && columnControl) {
			this.pendingColumnFocus = false;
			columnControl.focus();
		}
	}
	private refreshValues(): void {
		const select = this.valueSelect;
		if (!select) return;
		select.replaceChildren();
		const placeholder = document.createElement('option');
		placeholder.value = '';
		placeholder.textContent = t('v2.routing.choose-value');
		select.append(placeholder);
		const query = this.query.trim().toLocaleLowerCase();
		for (const value of routingValues(this.draft, this.context.cards)) {
			const id = scalarId(value);
			if (query && !String(value).toLocaleLowerCase().includes(query) && id !== this.bindingValue) continue;
			const option = document.createElement('option');
			option.value = id;
			option.textContent = `${String(value)} · ${t(`v2.type-${typeof value}`)}`;
			select.append(option);
		}
		select.value = this.bindingValue;
	}
	private renderLists(parent: Component): void {
		if (this.rowsOwner) parent.removeChild(this.rowsOwner);
		const owner = parent.addChild(new Component());
		this.rowsOwner = owner;
		let active = true;
		owner.register(() => {
			active = false;
		});
		this.bindingsList.replaceChildren();
		this.rulesList.replaceChildren();
		const query = this.query.trim().toLocaleLowerCase();
		this.refreshValues();
		const matches = (parts: unknown[]): boolean => !query || parts.join('\n').toLocaleLowerCase().includes(query);
		const bindings = this.draft.jira.statusBindings.filter((binding) => binding.connectionId === this.account);
		const rules = this.draft.jira.routing.filter((rule) => rule.connectionId === this.account);
		this.bindingsSection?.setTitle(t('v2.routing.bindings', { count: bindings.length }));
		this.rulesSection?.setTitle(t('v2.routing.rules', { count: rules.length }));
		for (const binding of bindings.filter((binding) => matches([binding.localValue, binding.statusId]))) {
			const row = new Setting(this.bindingsList)
				.setName(`${String(binding.localValue)} · ${t(`v2.type-${typeof binding.localValue}`)}`)
				.setDesc(t('v2.routing.status-id'));
			row.settingEl.dataset.statusBinding = scalarId(binding.localValue);
			row.addText((input) => {
				input.setValue(binding.statusId);
				input.inputEl.setAttribute('aria-label', t('v2.routing.status-id'));
				input.inputEl.setAttribute('list', `${this.prefix}-statuses`);
				input.onChange((value) => {
					if (active) {
						binding.statusId = value.trim();
						this.changed();
					}
				});
			});
			row.addExtraButton((button) =>
				button
					.setIcon('trash-2')
					.setTooltip(t('v2.remove'))
					.onClick(() => {
						if (!active) return;
						const remaining = this.draft.jira.statusBindings.filter((item) => item !== binding);
						const next = { ...this.draft, jira: { ...this.draft.jira, statusBindings: remaining } };
						if (
							routingDraftError(next) === 'unbound-target' &&
							routingDraftError(this.draft) !== 'unbound-target'
						) {
							this.message.textContent = routingReason('binding-in-use');
							return;
						}
						this.draft.jira.statusBindings = remaining;
						this.render();
					}),
			);
		}
		for (const rule of rules) {
			const column = this.draft.columnsByProperty[this.draft.jira.fields.status]?.find(
				(column) => column.id === rule.columnId,
			);
			if (!matches([column?.label, rule.columnId, rule.issueTypeId, rule.statusId, rule.transitionId])) continue;
			const title = (): string =>
				`${this.draft.columnsByProperty[this.draft.jira.fields.status]?.find((column) => column.id === rule.columnId)?.label || rule.columnId} · ${rule.issueTypeId ? t('v2.routing.type-scope', { id: rule.issueTypeId }) : t('v2.routing.any-type')}`;
			const section = this.section(owner, this.rulesList, 'rule', title(), (container) => {
				this.ruleFields(
					container,
					rule,
					false,
					() => section.setTitle(title()),
					() => active,
				);
			});
			section.getContainer().dataset.routingRule = String(this.draft.jira.routing.indexOf(rule));
			const actions = new Setting(document.createElement('div'));
			actions.addExtraButton((button) => {
				button.setIcon('trash-2').setTooltip(t('v2.remove'));
				button.extraSettingsEl.dataset.action = 'remove-routing-rule';
				button.onClick(() => {
					if (!active) return;
					this.draft.jira.routing = this.draft.jira.routing.filter((item) => item !== rule);
					this.render();
				});
			});
			section
				.getHeader()
				.insertBefore(actions.controlEl, section.getHeader().querySelector('.jira-collapse-icon'));
			owner.registerDomEvent(actions.controlEl, 'click', (event) => event.stopPropagation());
			owner.registerDomEvent(actions.controlEl, 'keydown', (event) => {
				if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
			});
		}
		if (!this.bindingsList.childElementCount)
			new Setting(this.bindingsList).setDesc(t('v2.routing.empty-bindings'));
		if (!this.rulesList.childElementCount) new Setting(this.rulesList).setDesc(t('v2.routing.empty-rules'));
	}
	private ruleFields(
		container: HTMLElement,
		rule: StatusRoutingRuleV2,
		isNew: boolean,
		rename?: () => void,
		active: () => boolean = () => true,
	): void {
		const owner = this.owner;
		new Setting(container).setName(t('v2.routing.column')).addDropdown((dropdown) => {
			dropdown.addOption('', t('v2.routing.choose-column'));
			for (const column of this.draft.columnsByProperty[this.draft.jira.fields.status] ?? [])
				dropdown.addOption(column.id, column.label || column.id);
			dropdown.setValue(rule.columnId);
			dropdown.selectEl.setAttribute('aria-label', t('v2.routing.column'));
			if (isNew) {
				this.ruleColumn = dropdown.selectEl;
				dropdown.selectEl.dataset.routingColumn = '';
			}
			dropdown.onChange((value) => {
				if (this.alive && this.owner === owner && active()) {
					rule.columnId = value;
					this.changed();
					rename?.();
				}
			});
		});
		for (const [field, key, list] of [
			['issue-type-id', 'issueTypeId', 'types'],
			['destination-id', 'statusId', 'statuses'],
			['transition-id', 'transitionId', 'transitions'],
		] as const)
			this.text(
				container,
				field,
				rule[key] ?? '',
				(value) => {
					if (value) rule[key] = value;
					else delete rule[key];
					rename?.();
				},
				list,
				active,
			);
	}
	private renderMetadata(owner: Component): void {
		for (const [name, values] of [
			['statuses', this.metadata?.statuses ?? []],
			['transitions', this.metadata?.transitions ?? []],
			['types', this.metadata?.issueType ? [this.metadata.issueType] : []],
		] as const) {
			const list = document.createElement('datalist');
			list.id = `${this.prefix}-${name}`;
			for (const value of values) {
				const option = document.createElement('option');
				option.value = value.id;
				option.label = value.name;
				list.append(option);
			}
			this.el.append(list);
		}
		const notes = this.context.cards.filter((card) => card.issueRef?.connectionId === this.account);
		let selected = this.samplePath ?? notes[0]?.filePath ?? '';
		if (this.context.read && this.accountReady()) {
			new Setting(this.el)
				.setName(t('v2.routing.sample'))
				.setDesc(t('v2.routing.sample-help'))
				.addDropdown((dropdown) => {
					dropdown.addOption('', t('v2.routing.choose-note'));
					for (const note of notes) dropdown.addOption(note.filePath, `${note.issueKey} · ${note.summary}`);
					dropdown.setValue(selected);
					dropdown.selectEl.setAttribute('aria-label', t('v2.routing.sample'));
					dropdown.selectEl.dataset.routingNote = '';
					dropdown.onChange((value) => {
						if (!this.alive || this.owner !== owner) return;
						this.samplePath = value;
						this.metadata = undefined;
						this.render();
					});
				})
				.addButton((button) => {
					button.setButtonText(t('v2.routing.load')).setDisabled(!selected);
					button.buttonEl.dataset.action = 'load-routing-metadata';
					button.onClick(async () => {
						if (!this.alive || this.owner !== owner) return;
						const note = notes.find((note) => note.filePath === selected),
							generation = ++this.generation;
						if (!note) return;
						this.metadata = undefined;
						this.el.querySelectorAll('datalist').forEach((list) => list.replaceChildren());
						this.el.querySelector('[data-routing-reference]')?.remove();
						button.setDisabled(true);
						button.setButtonText(t('v2.routing.loading'));
						try {
							const metadata = await this.context.read!(note.filePath, note.fileCtime, this.account);
							if (
								!this.alive ||
								this.generation !== generation ||
								metadata.connectionId !== this.account ||
								metadata.path !== selected ||
								metadata.issueKey !== note.issueKey
							)
								return;
							this.metadata = metadata;
							this.render();
						} catch {
							if (this.alive && this.generation === generation)
								this.message.textContent = t('v2.routing.metadata-failed');
						} finally {
							if (this.alive) button.setDisabled(false).setButtonText(t('v2.routing.load'));
						}
					});
				});
			owner.register(() => {
				this.generation++;
			});
		}
		if (this.metadata) {
			const reference = new Setting(this.el).setDesc(
				t('v2.routing.loaded', { key: this.metadata.issueKey, count: this.metadata.transitions.length }),
			);
			reference.settingEl.dataset.routingReference = '';
		}
	}
}
