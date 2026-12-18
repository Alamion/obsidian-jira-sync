import { Component, Notice, Setting } from 'obsidian';
import type { App, DropdownComponent, ButtonComponent } from 'obsidian';
import type { CreateField, CreateOption } from './createMetadata';
import type { JiraCreateResult } from './createService';
import type { CreationRecordV1 } from './creationJournal';
import { createFieldControl, createFieldInitial } from './createFields';
import { isRecord } from '../boardConfig';
import { useTranslations } from '../../localization/translator';
import { moveReason } from '../moveMessages';
import { sanitizeFileName } from '../../tools/sanitizers';
import { creationSourceProblem } from './localCard';

const t = useTranslations('kanban').t;
function showFieldErrors(result: JiraCreateResult) {
	if (result.kind === 'created-unbound' && result.errors?.length)
		new Notice(t('v2.creation.partial-fields', { key: result.issueKey, fields: result.errors.join(', ') }));
}
export interface JiraCardScope {
	connectionId: string;
	projectId: string;
	issueTypeId: string;
}
export interface JiraCardContext {
	busy?(value: boolean): void;
	destination?: { folder: string; sourceRevision: string };
	connections: readonly CreateOption[];
	projects(connectionId: string): Promise<CreateOption[]>;
	types(connectionId: string, projectId: string): Promise<CreateOption[]>;
	metadata(scope: JiraCardScope): Promise<{
		fields: CreateField[];
		statuses: CreateOption[];
		initialStatusId?: string;
		allowed: boolean;
		apiVersion: '2' | '3';
	}>;
	users(scope: JiraCardScope, field: string, query: string): Promise<CreateOption[]>;
	create(
		scope: JiraCardScope,
		fields: readonly CreateField[],
		values: ReadonlyMap<string, unknown>,
		name: string,
	): Promise<JiraCreateResult>;
	openIssue(scope: JiraCardScope, key?: string): void;
	pending(scope: JiraCardScope): CreationRecordV1[];
	recover(scope: JiraCardScope, operationId: string, issueKey: string): Promise<JiraCreateResult>;
}
export class JiraCardForm extends Component {
	private owner: Component | null = null;
	private formOwner: Component | null = null;
	private generation = 0;
	private alive = false;
	private sendingValue = false;
	private get sending(): boolean {
		return this.sendingValue;
	}
	private set sending(value: boolean) {
		this.sendingValue = value;
		this.context.busy?.(value);
	}
	private issueKey: string | undefined;
	private closeButton: ButtonComponent | null = null;
	constructor(
		readonly app: App,
		private readonly context: JiraCardContext,
		private readonly surface: {
			controls: HTMLElement;
			list: HTMLElement;
			footer: HTMLElement;
			modalEl: HTMLElement;
			close(): void;
		},
	) {
		super();
	}
	private get modalEl(): HTMLElement {
		return this.surface.modalEl;
	}
	private close(): void {
		this.surface.close();
	}
	onload(): void {
		this.alive = true;
		const owner = (this.owner = new Component());
		owner.load();
		const { controls, list, footer } = this.surface;
		const scopeControls = document.createElement('fieldset');
		scopeControls.className = 'jira-kanban-creation-form';
		controls.append(scopeControls);
		const message = document.createElement('p');
		message.dataset.jiraCreateMessage = '';
		message.setAttribute('role', 'status');
		footer.append(message);
		const actions = new Setting(footer);
		const showDestination = (): void => {
			if (this.context.destination)
				new Setting(list).setDesc(
					t('v2.creation.folder-effective', { folder: this.context.destination.folder || '/' }),
				);
		};
		showDestination();
		if (this.context.destination) {
			const problem = creationSourceProblem(
				this.context.destination.sourceRevision,
				this.context.destination.folder,
			);
			if (problem) {
				message.textContent = moveReason(problem);
				actions.addButton((button) => button.setButtonText(t('v2.cancel')).onClick(() => this.close()));
				return;
			}
		}
		let connectionId = '',
			projectId = '',
			issueTypeId = '';
		let projectDropdown!: DropdownComponent, typeDropdown!: DropdownComponent;
		const reset = (): number => {
			this.issueKey = undefined;
			if (this.formOwner) owner.removeChild(this.formOwner);
			this.formOwner = null;
			list.replaceChildren();
			showDestination();
			message.textContent = '';
			return ++this.generation;
		};
		const fail = (error: unknown): void => {
			new Notice(moveReason(error instanceof Error ? error.message : 'invalid-jira-metadata'));
		};
		new Setting(scopeControls).setName(t('v2.creation.connection')).addDropdown((dropdown) => {
			dropdown.addOption('', t('v2.creation.choose'));
			for (const option of this.context.connections) dropdown.addOption(option.id, option.name);
			dropdown.selectEl.dataset.createConnection = '';
			dropdown.onChange(async (value) => {
				if (this.sending) return;
				connectionId = value;
				projectId = '';
				issueTypeId = '';
				const generation = reset();
				projectDropdown.selectEl.replaceChildren();
				projectDropdown.addOption('', t('v2.creation.choose'));
				typeDropdown.selectEl.replaceChildren();
				typeDropdown.addOption('', t('v2.creation.choose'));
				if (!value) return;
				message.textContent = '';
				try {
					const projects = await this.context.projects(value);
					if (!this.alive || generation !== this.generation) return;
					for (const project of projects) projectDropdown.addOption(project.id, project.name);
					message.textContent = '';
				} catch (error) {
					if (this.alive && generation === this.generation) fail(error);
				}
			});
		});
		new Setting(scopeControls).setName(t('v2.creation.project')).addDropdown((dropdown) => {
			projectDropdown = dropdown;
			dropdown.addOption('', t('v2.creation.choose'));
			dropdown.selectEl.dataset.createProject = '';
			dropdown.onChange(async (value) => {
				if (this.sending) return;
				projectId = value;
				issueTypeId = '';
				const generation = reset();
				typeDropdown.selectEl.replaceChildren();
				typeDropdown.addOption('', t('v2.creation.choose'));
				if (!value) return;
				message.textContent = '';
				try {
					const types = await this.context.types(connectionId, value);
					if (!this.alive || generation !== this.generation) return;
					for (const type of types) typeDropdown.addOption(type.id, type.name);
					message.textContent = '';
				} catch (error) {
					if (this.alive && generation === this.generation) fail(error);
				}
			});
		});
		new Setting(scopeControls).setName(t('v2.creation.issue-type')).addDropdown((dropdown) => {
			typeDropdown = dropdown;
			dropdown.addOption('', t('v2.creation.choose'));
			dropdown.selectEl.dataset.createIssueType = '';
			dropdown.onChange(async (value) => {
				if (this.sending) return;
				issueTypeId = value;
				const generation = reset();
				if (!value) return;
				this.modalEl.setAttribute('aria-busy', 'true');
				const scope = { connectionId, projectId, issueTypeId };
				message.textContent = '';
				try {
					const metadata = await this.context.metadata(scope);
					if (!this.alive || generation !== this.generation) return;
					message.textContent = '';
					const formOwner = (this.formOwner = owner.addChild(new Component()));
					new Setting(list).setDesc(t('v2.creation.jira-initial-auto'));
					if (!metadata.allowed) {
						new Setting(list).setDesc(t('v2.creation.not-initial-column'));
						return;
					}
					const pending = this.context.pending(scope);
					if (pending.length) {
						for (const record of pending) this.recovery(list, scope, record, message, scopeControls);
						return;
					}
					this.form(
						list,
						formOwner,
						scope,
						metadata.fields,
						message,
						scopeControls,
						generation,
						actions,
						metadata.apiVersion,
					);
				} catch (error) {
					if (this.alive && generation === this.generation) fail(error);
				} finally {
					if (this.alive && generation === this.generation) this.modalEl.setAttribute('aria-busy', 'false');
				}
			});
		});
		actions
			.addButton((button) => {
				this.closeButton = button;
				button.setButtonText(t('v2.cancel')).onClick(() => this.close());
			})
			.addButton((button) => {
				button.buttonEl.dataset.action = 'open-created-jira';
				button
					.setButtonText(t('open-in-jira'))
					.onClick(() => this.context.openIssue({ connectionId, projectId, issueTypeId }, this.issueKey));
			});
	}
	private recovery(
		container: HTMLElement,
		scope: JiraCardScope,
		record: CreationRecordV1,
		message: HTMLElement,
		scopeControls: HTMLFieldSetElement,
	): void {
		this.issueKey = record.issueKey;
		let key = record.issueKey ?? '',
			confirmed = !!record.issueKey && record.state !== 'note-created';
		new Setting(container)
			.setName(t('v2.creation.recovery-title'))
			.setDesc([record.notePath, t('v2.creation.recovery-help')].join(' · '));
		new Setting(container).setName(t('v2.creation.recovery-key')).addText((text) => {
			text.setValue(key);
			text.inputEl.dataset.creationRecoveryKey = '';
			text.setDisabled(!!record.issueKey);
			text.onChange((value) => {
				key = value.trim();
			});
		});
		if (!confirmed)
			new Setting(container)
				.setName(t(record.issueKey ? 'v2.creation.retry-confirm' : 'v2.creation.recovery-confirm'))
				.addToggle((toggle) =>
					toggle.onChange((value) => {
						confirmed = value;
					}),
				);
		const recoveryActions = new Setting(container);
		recoveryActions.settingEl.classList.add('jira-kanban-creation-recovery-actions');
		recoveryActions
			.addButton((button) => {
				button.setButtonText(t('v2.creation.recover')).setCta();
				button.buttonEl.dataset.action = 'recover-jira-creation';
				button.onClick(async () => {
					if (this.sending || !confirmed || !key) {
						message.textContent = t('v2.creation.recovery-required');
						return;
					}
					this.sending = true;
					button.setDisabled(true);
					scopeControls.disabled = true;
					try {
						const result = await this.context.recover(scope, record.operationId, key);
						showFieldErrors(result);
						if (!this.alive) return;
						if ('issueKey' in result) this.issueKey = result.issueKey;
						if (result.kind === 'confirmed') this.closeButton?.setButtonText(t('close'));
						message.textContent =
							result.kind === 'blocked'
								? moveReason(result.reason)
								: t(`v2.creation.jira-${result.kind}`, {
										key: 'issueKey' in result ? result.issueKey : '',
									});
						if (result.kind === 'created-unbound') message.textContent += ' ' + moveReason(result.reason);
						if (result.kind === 'confirmed' || result.kind === 'blocked') {
							new Notice(message.textContent);
							message.textContent = '';
						}
						if (result.kind !== 'confirmed') {
							this.sending = false;
							button.setDisabled(false);
							scopeControls.disabled = false;
						}
					} catch {
						if (this.alive) {
							message.textContent = t('v2.creation.jira-created-unbound', { key });
							this.sending = false;
							button.setDisabled(false);
							scopeControls.disabled = false;
						}
					}
				});
			})
			.addButton((button) =>
				button.setButtonText(t('open-in-jira')).onClick(() => this.context.openIssue(scope, record.issueKey)),
			);
	}
	private form(
		container: HTMLElement,
		owner: Component,
		scope: JiraCardScope,
		fields: readonly CreateField[],
		message: HTMLElement,
		scopeControls: HTMLFieldSetElement,
		generation: number,
		actions: Setting,
		apiVersion: '2' | '3',
	): void {
		const values = new Map<string, unknown>();
		const form = document.createElement('fieldset');
		form.className = 'jira-kanban-creation-form';
		container.append(form);
		let name = '';
		new Setting(form).setName(t('v2.creation.name')).addText((text) => {
			text.inputEl.dataset.jiraCreateName = '';
			text.setPlaceholder(t('v2.creation.name-from-summary'));
			text.onChange((value) => {
				name = value;
			});
		});
		const rows: Array<{ el: HTMLElement; text: string }> = [];
		new Setting(form).setName(t('v2.creation.field-search')).addSearch((search) => {
			search.inputEl.dataset.createFieldSearch = '';
			search.onChange((value) => {
				for (const row of rows) row.el.hidden = !row.text.includes(value.trim().toLocaleLowerCase());
			});
		});
		let unsupported = false;
		for (const field of [...fields].sort((a, b) => Number(b.required) - Number(a.required))) {
			const control = createFieldControl(field);
			if (control === 'scope') continue;
			const row = new Setting(form).setName(field.name + (field.required ? ' *' : ''));
			row.settingEl.dataset.createField = field.id;
			rows.push({ el: row.settingEl, text: (field.name + ' ' + field.id).toLocaleLowerCase() });
			if (control === 'unsupported') {
				row.setDesc(t('v2.creation.unsupported-field'));
				unsupported ||= field.required;
				continue;
			}
			const initial = createFieldInitial(field, apiVersion);
			if (field.defaultValue !== undefined && initial === undefined)
				row.setDesc(t('v2.creation.invalid-default'));
			if (control === 'option' || control === 'options') {
				row.addDropdown((dropdown) => {
					if (control === 'option') dropdown.addOption('', t('v2.creation.choose'));
					else {
						dropdown.selectEl.multiple = true;
						dropdown.selectEl.size = Math.min(5, Math.max(2, field.allowedValues.length));
					}
					for (const option of field.allowedValues) dropdown.addOption(option.id, option.name);
					if (control === 'option' && typeof initial === 'string') dropdown.setValue(initial);
					if (control === 'options' && Array.isArray(initial))
						for (const option of dropdown.selectEl.options)
							option.selected = initial.includes(option.value);
					if (initial !== undefined) values.set(field.id, initial);
					dropdown.onChange((next) => {
						values.set(
							field.id,
							control === 'options'
								? [...dropdown.selectEl.selectedOptions].map((option) => option.value)
								: next,
						);
					});
				});
			} else if (control === 'user') {
				let query = '',
					users: CreateOption[] = [],
					userDropdown!: DropdownComponent,
					request = 0;
				row.addText((text) =>
					text.onChange((value) => {
						query = value;
						++request;
						values.delete(field.id);
						userDropdown.selectEl.replaceChildren();
						userDropdown.addOption('', t('v2.creation.choose'));
					}),
				);
				row.addButton((button) => {
					button.setButtonText(t('v2.creation.find-user'));
					button.onClick(async () => {
						const version = ++request;
						button.setDisabled(true);
						try {
							const found = await this.context.users(scope, field.id, query);
							if (!this.alive || generation !== this.generation || version !== request) return;
							users = found;
							userDropdown.selectEl.replaceChildren();
							userDropdown.addOption('', t('v2.creation.choose'));
							for (const user of users) userDropdown.addOption(user.id, user.name);
						} catch {
							if (this.alive && generation === this.generation)
								new Notice(t('v2.creation.user-search-failed'));
						} finally {
							if (this.alive) button.setDisabled(false);
						}
					});
				});
				row.addDropdown((dropdown) => {
					userDropdown = dropdown;
					dropdown.addOption('', t('v2.creation.choose'));
					if (isRecord(initial) && typeof initial.selectedUserId === 'string') {
						users = [{ id: initial.selectedUserId, name: initial.selectedUserId }];
						dropdown
							.addOption(initial.selectedUserId, initial.selectedUserId)
							.setValue(initial.selectedUserId);
						values.set(field.id, initial);
					}
					dropdown.onChange((value) => {
						if (!users.some((user) => user.id === value)) {
							values.delete(field.id);
							return;
						}
						// Context provides the identity namespace, never an active-account lookup.
						values.set(field.id, { selectedUserId: value });
					});
				});
			} else {
				const change = (value: string): void => {
					values.set(
						field.id,
						control === 'labels'
							? value
									.split(',')
									.map((item) => item.trim())
									.filter(Boolean)
							: value,
					);
				};
				if (control === 'multiline')
					row.addTextArea((text) => {
						if (typeof initial === 'string') {
							text.setValue(initial);
							change(initial);
						}
						text.onChange(change);
					});
				else
					row.addText((text) => {
						if (control === 'date') text.inputEl.type = 'date';
						if (control === 'number') text.inputEl.type = 'number';
						if (typeof initial === 'string' || typeof initial === 'number') {
							text.setValue(String(initial));
							change(String(initial));
						}
						if (control === 'labels' && Array.isArray(initial)) {
							text.setValue(initial.join(', '));
							values.set(field.id, initial);
						}
						text.onChange(change);
					});
			}
		}
		actions.addButton((button) => {
			owner.register(() => button.buttonEl.remove());
			button.setButtonText(t('v2.creation.create-jira')).setCta().setDisabled(unsupported);
			button.buttonEl.dataset.action = 'create-jira-card';
			button.onClick(async () => {
				if (this.sending || unsupported) return;
				const summary = values.get('summary');
				const derived = typeof summary === 'string' ? sanitizeFileName(summary.trim()) : '';
				const noteName = name.trim() || (derived && (/\.md$/i.test(derived) ? derived : `${derived}.md`));
				if (!noteName) {
					message.textContent = moveReason('creation-required-field');
					return;
				}
				this.sending = true;
				form.disabled = true;
				scopeControls.disabled = true;
				button.setDisabled(true);
				try {
					const result = await this.context.create(scope, fields, values, noteName);
					showFieldErrors(result);
					if (!this.alive) return;
					message.textContent =
						result.kind === 'blocked'
							? moveReason(result.reason)
							: t(`v2.creation.jira-${result.kind}`, {
									key: 'issueKey' in result ? result.issueKey : '',
									operation: 'operationId' in result ? result.operationId : '',
								});
					if (result.kind === 'created-unbound') message.textContent += ' ' + moveReason(result.reason);
					if (result.kind === 'confirmed' || result.kind === 'blocked') {
						new Notice(message.textContent);
						message.textContent = '';
					}
					if ('issueKey' in result) this.issueKey = result.issueKey;
					if (result.kind !== 'blocked') this.closeButton?.setButtonText(t('close'));
					if (result.kind === 'blocked') {
						this.sending = false;
						form.disabled = false;
						scopeControls.disabled = false;
						button.setDisabled(false);
					} else if (result.kind === 'created-unbound' || result.kind === 'unknown') {
						// Keep POST disabled, but offer repair immediately instead of a frozen form.
						const pending = this.context.pending(scope);
						form.hidden = true;
						button.buttonEl.hidden = true;
						this.sending = false;
						scopeControls.disabled = false;
						for (const record of pending) this.recovery(container, scope, record, message, scopeControls);
					}
				} catch {
					if (this.alive) message.textContent = t('v2.creation.jira-unknown');
				}
			});
		});
		owner.register(() => {
			form.remove();
		});
	}
	onunload(): void {
		this.alive = false;
		++this.generation;
		this.owner?.unload();
		this.owner = null;
		for (const element of [this.surface.controls, this.surface.list, this.surface.footer])
			element.replaceChildren();
	}
}
