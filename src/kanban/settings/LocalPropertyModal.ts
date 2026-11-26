import { Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';
import { inspectorLayout } from '../inspectorLayout';
import { moveReason } from '../moveMessages';
import { useTranslations } from '../../localization/translator';

const t = useTranslations('kanban').t;

/** Explicit plugin-wide property permission; the callback revalidates scope inside serialization. */
export class LocalPropertyModal extends Modal {
	private alive = false;
	private started = false;
	constructor(
		app: App,
		private readonly property: string,
		private readonly release: boolean,
		private readonly otherOwners: number,
		private readonly change: (active: () => boolean) => Promise<void>,
		private readonly closed: () => void,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		this.setTitle(t(`v2.local-property.title-${this.release ? 'release' : 'reserve'}`));
		this.modalEl.classList.add(
			'jira-kanban-status-refresh-modal',
			'jira-kanban-local-property-modal',
			'is-confirming',
		);
		this.contentEl.classList.add('jira-kanban-status-refresh', 'jira-kanban-local-property');
		const { controls, list, footer } = inspectorLayout(this);
		controls.createEl('p', { text: this.property });
		const scope = new Setting(list)
			.setName(t('v2.local-property.scope-title'))
			.setDesc(
				t(
					`v2.local-property.scope-${!this.release ? 'reserve' : this.otherOwners ? 'release-shared' : 'release-last'}`,
				),
			);
		scope.settingEl.dataset.localPropertySection = 'scope';
		new Setting(list)
			.setName(t('v2.local-property.effect-title'))
			.setDesc(t(`v2.local-property.${this.release ? 'release-effect' : 'reserve-effect'}`));
		new Setting(list)
			.setName(t('v2.local-property.owner-title'))
			.setDesc(t(`v2.local-property.owner-${this.release ? 'release' : 'reserve'}`, { count: this.otherOwners }));
		const message = footer.createEl('div', { cls: 'jira-kanban-layout-message' });
		message.setAttribute('role', 'alert');
		new Setting(footer)
			.addButton((button) => {
				button.setButtonText(t('v2.cancel'));
				button.buttonEl.dataset.action = 'cancel-local-property';
				button.onClick(() => this.close());
			})
			.addButton((button) => {
				button.setButtonText(t(`v2.local-property.action-${this.release ? 'release' : 'reserve'}`)).setCta();
				button.buttonEl.dataset.action = 'confirm-local-property';
				button.onClick(async () => {
					if (!this.alive || this.started) return;
					this.started = true;
					button.setDisabled(true);
					try {
						await this.change(() => this.alive);
						if (this.alive) this.close();
					} catch (error) {
						if (this.alive)
							message.textContent = moveReason(
								error instanceof Error ? error.message : 'local-operation-failed',
							);
					} finally {
						this.started = false;
						if (this.alive) button.setDisabled(false);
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
