import { Component, Modal, Setting, setIcon } from 'obsidian';
import type { App } from 'obsidian';
import type { TargetPermission, StatusRoutingCandidateV2 } from '../interfaces/kanban';
import { useTranslations } from '../localization/translator';
import { moveReason } from '../kanban/moveMessages';
import { safeWebUrl } from '../kanban/cardRenderer';
import { inspectorLayout } from '../kanban/inspectorLayout';
import { inspectorActionRow } from '../kanban/inspectorNoteRow';
import type { TransitionInput } from '../kanban/transitionFields';
import { transitionPayload } from '../kanban/transitionFields';
import { createFieldControl } from '../kanban/creation/createFields';
const t = useTranslations('kanban').t;
export interface MoveTarget {
	id: string;
	label: string;
}

/** Both target selection and action choice return user intent to the same scoped service. */
export class KanbanMoveModal extends Modal {
	private owner = new Component();
	private closed = false;
	private revision = 0;
	private choosing = false;
	constructor(
		app: App,
		private issueKey: string,
		private targets: MoveTarget[],
		private preflight: (
			publish: (permissions: TargetPermission[]) => void,
			fresh?: boolean,
		) => Promise<TargetPermission[]>,
		private selected: (columnId: string, actionId?: string, statusId?: string, input?: TransitionInput) => void,
		private jiraUrl?: string,
		private initial?: TargetPermission,
		private localNote?: { title: string; path: string },
		private namedJira = false,
		private apiVersion = '2',
	) {
		super(app);
	}
	onOpen(): void {
		this.closed = false;
		if (this.initial && !this.namedJira) {
			this.render([this.initial]);
			return;
		}
		this.render(this.targets.map((target) => ({ columnId: target.id, state: 'checking', actionIds: [] })));
		const revision = ++this.revision;
		void this.preflight((permissions) => {
			if (!this.closed && revision === this.revision) this.render(permissions);
		})
			.then((permissions) => {
				if (!this.closed && revision === this.revision) this.render(permissions);
			})
			.catch(() => {
				if (!this.closed && revision === this.revision)
					this.render(
						this.targets.map((target) => ({
							columnId: target.id,
							state: 'blocked',
							actionIds: [],
							reason: 'kanban-operation-failed',
						})),
					);
			});
	}
	onClose(): void {
		this.closed = true;
		this.revision++;
		this.owner.unload();
		this.contentEl.replaceChildren();
	}
	private render(permissions: TargetPermission[]): void {
		this.owner.unload();
		this.owner = new Component();
		this.owner.load();
		this.contentEl.replaceChildren();
		this.contentEl.classList.add('jira-kanban-move');
		if (this.localNote) {
			this.renderLocal(permissions);
			return;
		}
		const title = document.createElement('h2');
		title.textContent = t('move-title', { key: this.issueKey });
		this.contentEl.append(title);
		for (const target of this.targets) {
			const permission = permissions.find((item) => item.columnId === target.id);
			const row = document.createElement('div');
			row.className = 'jira-kanban-move-target';
			row.dataset.columnId = target.id;
			row.dataset.permission = permission?.state ?? 'checking';
			const button = document.createElement('button');
			button.textContent = target.label;
			button.dataset.action = 'select-target';
			button.disabled = permission?.state !== 'allowed';
			row.append(button);
			const reason = document.createElement('div');
			reason.className = 'jira-kanban-target-reason';
			reason.textContent =
				permission?.state === 'allowed'
					? t('allowed')
					: permission?.state === 'blocked'
						? moveReason(permission.reason ?? 'transition-unavailable')
						: t('checking');
			row.append(reason);
			this.owner.registerDomEvent(button, 'click', () => {
				this.activate(target, permission);
			});
			this.owner.registerDomEvent(button, 'keydown', (event) => {
				if (event.key !== 'Enter' && event.key !== ' ') return;
				event.preventDefault();
				event.stopPropagation();
				if (!event.repeat) button.click();
			});
			this.contentEl.append(row);
		}
		this.appendJiraLink(this.contentEl);
	}
	private activate(target: MoveTarget, permission?: TargetPermission): void {
		if (this.namedJira) {
			if (this.closed || this.choosing || !permission) return;
			if (
				permission.candidates &&
				permission.candidates.length > 1 &&
				(permission.state === 'allowed' || permission.reason === 'action-choice-required')
			) {
				this.chooseAction(target, permission);
			} else if (permission.state === 'allowed') void this.submitNamed(target, permission.candidates?.[0]);
			return;
		}
		if (this.closed || permission?.state !== 'allowed') return;
		if (permission.actionIds.length > 1) {
			this.chooseAction(target, permission);
			return;
		}
		this.selected(target.id, permission.actionIds[0]);
		this.close();
	}
	private renderLocal(permissions: TargetPermission[]): void {
		const initialTarget = this.initial && this.targets.find((target) => target.id === this.initial!.columnId);
		const initialPermission =
			initialTarget && permissions.find((permission) => permission.columnId === initialTarget.id);
		if (
			this.namedJira &&
			initialTarget &&
			initialPermission?.candidates &&
			initialPermission.candidates.length > 1 &&
			(initialPermission.state === 'allowed' || initialPermission.reason === 'action-choice-required')
		) {
			this.chooseAction(initialTarget, initialPermission);
			return;
		}
		this.setTitle(t(this.namedJira ? 'v2.jira-moves.picker-title' : 'v2.local-moves.picker-title'));
		this.modalEl.classList.add('jira-kanban-local-move-modal', 'is-compact');
		this.modalEl.classList.toggle('jira-kanban-jira-move-modal', this.namedJira);
		const { controls, list, footer } = inspectorLayout(this);
		const title = controls.createEl('p', { text: this.localNote!.title });
		title.classList.add('jira-kanban-move-note-title');
		controls.createEl('p', { text: this.localNote!.path, cls: 'jira-kanban-move-note-path' });
		for (const target of this.targets) {
			const permission = permissions.find((item) => item.columnId === target.id);
			const allowed =
				permission?.state === 'allowed' ||
				(this.namedJira && permission?.reason === 'action-choice-required' && !!permission.candidates?.length);
			const description = allowed
				? this.namedJira && permission?.candidates?.length
					? permission.candidates.map((candidate) => candidate.label)
					: []
				: [
						permission?.state === 'blocked'
							? moveReason(permission.reason ?? 'transition-unavailable')
							: t('checking'),
					];
			const wrapper = list.createDiv('jira-kanban-move-target');
			wrapper.dataset.columnId = target.id;
			wrapper.dataset.permission = permission?.state ?? 'checking';
			const row = inspectorActionRow(
				wrapper,
				this.owner,
				target.label,
				description,
				() => this.activate(target, permission),
				!allowed,
			);
			row.classList.add('jira-kanban-move-choice');
			row.dataset.action = 'select-target';
			const icon = document.createElement('span');
			icon.className = 'jira-kanban-move-choice-icon';
			icon.setAttribute('aria-hidden', 'true');
			setIcon(icon, allowed ? 'arrow-right' : 'lock');
			row.append(icon);
		}
		new Setting(footer).addButton((button) => {
			button.setButtonText(t('v2.cancel'));
			button.buttonEl.dataset.action = 'cancel-local-move';
			button.onClick(() => this.close());
		});
		if (this.namedJira) this.appendJiraLink(footer);
	}
	private chooseAction(target: MoveTarget, permission: TargetPermission): void {
		if (this.namedJira) {
			this.revision++;
			this.owner.unload();
			this.owner = new Component();
			this.owner.load();
			this.contentEl.replaceChildren();
			this.setTitle(t('choose-action', { key: this.issueKey, target: target.label }));
			const { controls, list, footer } = inspectorLayout(this);
			controls.createEl('p', { text: this.localNote?.path ?? this.issueKey, cls: 'jira-kanban-move-note-path' });
			for (const candidate of permission.candidates ?? []) {
				const row = inspectorActionRow(
					list,
					this.owner,
					candidate.label,
					[t('v2.jira-moves.candidate-ids', { status: candidate.statusId, action: candidate.transitionId })],
					() => void this.submitNamed(target, candidate),
				);
				row.dataset.action = 'choose-transition';
				row.dataset.transitionId = candidate.transitionId;
				row.dataset.statusId = candidate.statusId;
			}
			new Setting(footer).addButton((button) => {
				button.setButtonText(t('v2.cancel')).onClick(() => this.close());
				button.buttonEl.dataset.action = 'cancel-local-move';
			});
			this.appendJiraLink(footer);
			return;
		}
		this.owner.unload();
		this.owner = new Component();
		this.owner.load();
		this.contentEl.replaceChildren();
		const title = document.createElement('h2');
		title.textContent = t('choose-action', { key: this.issueKey, target: target.label });
		this.contentEl.append(title);
		for (const id of permission.actionIds) {
			const button = document.createElement('button');
			button.textContent = t('transition-action', { id });
			button.dataset.action = 'choose-transition';
			button.dataset.transitionId = id;
			this.owner.registerDomEvent(button, 'click', () => {
				this.selected(target.id, id);
				this.close();
			});
			this.contentEl.append(button);
		}
	}
	private appendJiraLink(container: HTMLElement): void {
		const url = this.jiraUrl ? safeWebUrl(this.jiraUrl) : null;
		if (!url) return;
		const link = document.createElement('a');
		link.href = url;
		link.textContent = t('open-in-jira');
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		link.dataset.action = 'open-in-jira';
		container.append(link);
	}
	/** A choice is a frozen canonical pair; a later offer can invalidate it, never replace it. */
	private async submitNamed(target: MoveTarget, candidate?: StatusRoutingCandidateV2): Promise<void> {
		if (this.closed || this.choosing) return;
		this.choosing = true;
		const revision = ++this.revision;
		this.contentEl
			.querySelectorAll<HTMLButtonElement>('button:not([data-action="cancel-local-move"])')
			.forEach((button) => {
				button.disabled = true;
			});
		try {
			const permissions = await this.preflight(() => {}, true);
			if (this.closed || revision !== this.revision) return;
			const current = permissions.find((item) => item.columnId === target.id);
			const eligible = candidate
				? (current?.state === 'allowed' || current?.reason === 'action-choice-required') &&
					current?.candidates?.some(
						(item) =>
							item.connectionId === candidate.connectionId &&
							item.statusId === candidate.statusId &&
							item.transitionId === candidate.transitionId,
					)
				: current?.state === 'allowed' && !current.actionIds.length && !current.candidates?.length;
			if (!eligible) {
				this.choosing = false;
				this.render(permissions);
				(this.contentEl.querySelector<HTMLElement>('.jira-kanban-inspector-controls') ?? this.contentEl)
					.createEl('p', { text: t('v2.jira-moves.changed'), cls: 'jira-kanban-layout-message' })
					.setAttribute('role', 'alert');
				return;
			}
			const actual = current?.candidates?.find(
				(item) => item.transitionId === candidate?.transitionId && item.statusId === candidate?.statusId,
			);
			if (actual?.inputFields?.length) {
				this.transitionForm(target, actual);
				return;
			}
			this.selected(target.id, candidate?.transitionId, candidate?.statusId);
			this.close();
		} catch {
			if (!this.closed && revision === this.revision) {
				this.choosing = false;
				this.render(
					this.targets.map((item) => ({
						columnId: item.id,
						state: 'blocked',
						actionIds: [],
						reason: 'kanban-operation-failed',
					})),
				);
			}
		} finally {
			this.choosing = false;
		}
	}
	private transitionForm(target: MoveTarget, candidate: StatusRoutingCandidateV2): void {
		this.owner.unload();
		this.owner = new Component();
		this.owner.load();
		this.contentEl.replaceChildren();
		this.modalEl.classList.add('jira-kanban-jira-move-modal');
		this.setTitle(candidate.label);
		const { controls, list, footer } = inspectorLayout(this);
		controls.createEl('p', { text: t('v2.transition-fields.help') });
		const fields = structuredClone(candidate.inputFields!);
		const initial = structuredClone(candidate.inputValues ?? {});
		const values: Record<string, unknown> = {};
		const form = list.createEl('fieldset', { cls: 'jira-kanban-creation-form' });
		for (const field of fields) {
			const row = new Setting(form).setName(field.name + (field.required ? ' *' : ''));
			row.settingEl.dataset.transitionField = field.id;
			const kind = createFieldControl(field);
			if (kind === 'option')
				row.addDropdown((dropdown) => {
					dropdown.addOption('', t('v2.creation.choose'));
					for (const option of field.allowedValues) dropdown.addOption(option.id, option.name);
					if (typeof initial[field.id] === 'string') dropdown.setValue(initial[field.id] as string);
					dropdown.onChange((value) => {
						values[field.id] = value;
					});
				});
			else if (kind === 'options') {
				for (const option of field.allowedValues)
					new Setting(form).setName(option.name).addToggle((toggle) => {
						toggle.toggleEl.setAttribute('aria-label', option.name);
						toggle.toggleEl.title = option.name;
						toggle.setValue(
							Array.isArray(initial[field.id]) && (initial[field.id] as string[]).includes(option.id),
						);
						toggle.onChange((checked) => {
							const chosen = new Set(
								(values[field.id] as string[] | undefined) ??
									(initial[field.id] as string[] | undefined) ??
									[],
							);
							if (checked) chosen.add(option.id);
							else chosen.delete(option.id);
							values[field.id] = [...chosen];
						});
					});
			} else if (kind === 'multiline')
				row.addTextArea((text) => {
					if (typeof initial[field.id] === 'string') text.setValue(initial[field.id] as string);
					text.onChange((value) => {
						values[field.id] = value;
					});
				});
			else
				row.addText((text) => {
					if (['number', 'date', 'datetime'].includes(kind))
						text.inputEl.type = kind === 'datetime' ? 'datetime-local' : kind;
					if (initial[field.id] !== undefined) {
						let display = String(initial[field.id]);
						if (kind === 'datetime') {
							const date = new Date(display);
							display = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
								.toISOString()
								.slice(0, 16);
						}
						text.setValue(display);
					}
					text.onChange((value) => {
						values[field.id] = kind === 'datetime' && value ? new Date(value).toISOString() : value;
					});
				});
			for (const control of row.settingEl.querySelectorAll('input,textarea,select')) {
				control.setAttribute('aria-label', field.name);
				control.setAttribute('aria-required', String(field.required));
			}
		}
		const message = footer.createEl('p', { cls: 'jira-kanban-layout-message' });
		message.setAttribute('role', 'alert');
		let submitting = false;
		new Setting(footer)
			.addButton((button) => {
				button.setButtonText(t('v2.transition-fields.submit')).setCta();
				button.buttonEl.dataset.action = 'submit-transition-fields';
				button.onClick(() => {
					if (this.closed || submitting) return;
					try {
						const input = { metadata: fields, values: structuredClone(values) };
						transitionPayload(fields, input, this.apiVersion, initial);
						submitting = true;
						button.setDisabled(true);
						form.disabled = true;
						this.selected(target.id, candidate.transitionId, candidate.statusId, input);
						this.close();
					} catch (error) {
						message.textContent =
							error instanceof Error && error.message === 'creation-required-field'
								? t('v2.transition-fields.required')
								: moveReason(error instanceof Error ? error.message : 'creation-invalid-field');
					}
				});
			})
			.addButton((button) => {
				button.setButtonText(t('v2.cancel')).onClick(() => this.close());
				button.buttonEl.dataset.action = 'cancel-local-move';
			});
		this.appendJiraLink(footer);
		form.querySelector<HTMLElement>('input,select,textarea')?.focus();
	}
}
