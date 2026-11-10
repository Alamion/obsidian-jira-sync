import { Component, Modal } from 'obsidian';
import type { App } from 'obsidian';
import type { TargetPermission } from '../interfaces/kanban';
import { useTranslations } from '../localization/translator';
import { moveReason } from '../kanban/moveMessages';
import { safeWebUrl } from '../kanban/cardRenderer';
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
	constructor(
		app: App,
		private issueKey: string,
		private targets: MoveTarget[],
		private preflight: (publish: (permissions: TargetPermission[]) => void) => Promise<TargetPermission[]>,
		private selected: (columnId: string, actionId?: string) => void,
		private jiraUrl?: string,
		private initial?: TargetPermission,
	) {
		super(app);
	}
	onOpen(): void {
		this.closed = false;
		if (this.initial) {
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
				if (!this.closed)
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
				if (!permission || permission.state !== 'allowed') return;
				if (permission.actionIds.length > 1) {
					this.chooseAction(target, permission);
					return;
				}
				this.selected(target.id, permission.actionIds[0]);
				this.close();
			});
			this.contentEl.append(row);
		}
		const url = this.jiraUrl ? safeWebUrl(this.jiraUrl) : null;
		if (url) {
			const link = document.createElement('a');
			link.href = url;
			link.textContent = t('open-in-jira');
			link.target = '_blank';
			link.rel = 'noopener noreferrer';
			link.dataset.action = 'open-in-jira';
			this.contentEl.append(link);
		}
	}
	private chooseAction(target: MoveTarget, permission: TargetPermission): void {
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
}
