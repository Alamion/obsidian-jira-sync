import { Modal, Setting } from 'obsidian';
import type { App, ButtonComponent } from 'obsidian';
import { inspectorLayout } from './inspectorLayout';
import type { StatusRefreshResult, StatusRefreshTarget } from './statusRefresh';
import { useTranslations } from '../localization/translator';
import { moveReason } from './moveMessages';

const t = useTranslations('kanban').t;

/** A separate modal survives the native result updates caused by its own writes. */
export class StatusRefreshModal extends Modal {
	private alive = false;
	private started = false;
	constructor(
		app: App,
		private readonly targets: readonly StatusRefreshTarget[],
		private readonly refresh: (target: StatusRefreshTarget, active: () => boolean) => Promise<StatusRefreshResult>,
		private readonly closed: () => void,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		this.setTitle(t('v2.status-refresh.title'));
		this.modalEl.classList.add('jira-kanban-status-refresh-modal', 'is-confirming');
		this.contentEl.classList.add('jira-kanban-status-refresh');
		const { controls, list, footer } = inspectorLayout(this);
		const summary = controls.createEl('p', {
			text: t('v2.status-refresh.confirm', { count: this.targets.length }),
		});
		summary.setAttribute('role', 'status');
		for (const section of ['changes', 'preserved', 'skips'] as const)
			new Setting(list)
				.setName(t(`v2.status-refresh.${section}-title`))
				.setDesc(t(`v2.status-refresh.${section}`));
		const caution = list.createEl('p', {
			text: t('v2.status-refresh.caution'),
			cls: 'jira-kanban-status-refresh-caution',
		});
		caution.setAttribute('role', 'note');
		const actions = new Setting(footer);
		let closeButton: ButtonComponent;
		actions.addButton((button) => {
			closeButton = button;
			button.setButtonText(t('v2.cancel'));
			button.buttonEl.dataset.action = 'close-status-refresh';
			button.onClick(() => this.close());
		});
		actions.addButton((button) => {
			button.setButtonText(t('v2.status-refresh.start'));
			button.setCta();
			button.buttonEl.dataset.action = 'confirm-status-refresh';
			button.onClick(async () => {
				if (!this.alive || this.started) return;
				this.started = true;
				button.buttonEl.remove();
				closeButton.setButtonText(t('v2.status-refresh.stop'));
				this.modalEl.classList.remove('is-confirming');
				list.replaceChildren();
				const results: StatusRefreshResult[] = [];
				for (const target of this.targets) {
					if (!this.alive) break;
					summary.textContent = t('v2.status-refresh.progress', {
						done: results.length,
						count: this.targets.length,
					});
					let result: StatusRefreshResult;
					try {
						result = await this.refresh(target, () => this.alive);
					} catch {
						result = { path: target.path, kind: 'failed', reason: 'kanban-operation-failed' };
					}
					results.push(result);
					if (!this.alive) break;
					const row = new Setting(list)
						.setName(result.path)
						.setDesc(
							[t(`v2.status-refresh.${result.kind}`), result.reason ? moveReason(result.reason) : '']
								.filter(Boolean)
								.join(' · '),
						);
					row.settingEl.dataset.statusRefreshResult = result.kind;
				}
				if (this.alive) {
					summary.textContent = t('v2.status-refresh.done', {
						updated: results.filter((result) => result.kind === 'updated').length,
						current: results.filter((result) => result.kind === 'current').length,
						skipped: results.filter((result) => result.kind === 'skipped').length,
						failed: results.filter((result) => result.kind === 'failed').length,
					});
					this.contentEl.dataset.complete = 'true';
					closeButton.setButtonText(t('v2.status-refresh.close'));
				}
			});
		});
	}
	onClose(): void {
		this.alive = false;
		this.contentEl.replaceChildren();
		this.closed();
	}
}
