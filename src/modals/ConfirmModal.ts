import { App, Modal, Setting } from 'obsidian';

export class ConfirmModal extends Modal {
	private message: string;
	private onConfirm: () => void;
	private onCancel: () => void;
	private settled = false;

	constructor(
		app: App,
		message: string,
		onConfirm: () => void,
		onCancel: () => void,
		private readonly labels?: { confirm: string; cancel: string; onDismiss?: () => void; title?: string },
	) {
		super(app);
		this.message = message;
		this.onConfirm = onConfirm;
		this.onCancel = onCancel;
	}

	onOpen() {
		if (this.labels?.title) {
			this.modalEl.addClass('jira-confirm-modal');
			this.setTitle(this.labels.title);
			this.contentEl.createEl('p', { text: this.message });
		} else this.contentEl.createEl('h2', { text: this.message });

		new Setting(this.contentEl)
			.addButton((btn) =>
				btn
					.setButtonText(this.labels?.confirm ?? 'Yes')
					.setCta()
					.onClick(() => {
						this.settled = true;
						this.close();
						this.onConfirm();
					}),
			)
			.addButton((btn) =>
				btn.setButtonText(this.labels?.cancel ?? 'No').onClick(() => {
					this.settled = true;
					this.close();
					this.onCancel();
				}),
			);
	}

	onClose() {
		if (!this.settled) this.labels?.onDismiss?.();
		this.contentEl.empty();
	}
}
