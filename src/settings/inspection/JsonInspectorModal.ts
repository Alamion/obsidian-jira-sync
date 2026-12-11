import { Modal, Setting, type App } from 'obsidian';
import { inspectorLayout } from '../../kanban/inspectorLayout';
import { useTranslations } from '../../localization/translator';

const t = useTranslations('settings.inspection').t;

/** Rehosts the existing view; never creates a second document or fetches data. */
export class JsonInspectorModal extends Modal {
	private parent: HTMLElement;
	private next: ChildNode | null;
	private restored = false;

	constructor(app: App, private inspector: HTMLElement, private restore: () => void) {
		super(app);
		this.parent = inspector.parentElement!;
		this.next = inspector.nextSibling;
	}

	onOpen(): void {
		this.setTitle(t('title'));
		this.modalEl.classList.add('jira-json-expanded');
		const { list, footer } = inspectorLayout(this, { wide: true });
		list.append(this.inspector);
		new Setting(footer).addButton((button) => {
			button.setButtonText(t('close_expanded')).onClick(() => this.close());
			button.buttonEl.dataset.json = 'close-expanded';
		});
	}

	onClose(): void {
		if (this.restored) return;
		this.restored = true;
		this.parent.insertBefore(this.inspector, this.next?.parentNode === this.parent ? this.next : null);
		this.restore();
		this.contentEl.empty();
	}
}
