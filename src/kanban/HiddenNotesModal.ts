import { Component, Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';
import { useTranslations } from '../localization/translator';
import { inspectorLayout } from './inspectorLayout';
import { inspectorNoteRow, type InspectorNoteInfo } from './inspectorNoteRow';

const t = useTranslations('kanban').t;

export class HiddenNotesModal extends Modal {
	private owner = new Component();
	private rowsOwner: Component | null = null;
	constructor(
		app: App,
		private readonly notes: readonly InspectorNoteInfo[],
		private readonly openNote: (path: string) => Promise<boolean>,
		private readonly closed: () => void,
	) {
		super(app);
	}
	onOpen(): void {
		this.owner.load();
		this.setTitle(t('v2.hidden-notes', { count: this.notes.length }));
		this.contentEl.classList.add('jira-kanban-hidden-notes');
		const { controls, list, footer } = inspectorLayout(this);
		const message = footer.createDiv('jira-kanban-layout-message');
		message.setAttribute('role', 'status');
		const render = (query: string): void => {
			if (this.rowsOwner) this.owner.removeChild(this.rowsOwner);
			const owner = this.owner.addChild(new Component());
			this.rowsOwner = owner;
			list.replaceChildren();
			const notes = this.notes.filter((note) =>
				[note.path, note.title, note.issueKey, note.status]
					.filter(Boolean)
					.join('\n')
					.toLowerCase()
					.includes(query.trim().toLowerCase()),
			);
			if (!notes.length) list.createEl('p', { text: t('v2.diagnostics.empty') });
			for (const note of notes) {
				const row = inspectorNoteRow(list, owner, note, [], () => {
					void this.openNote(note.path).then(
						(opened) => {
							if (opened) this.close();
							else message.textContent = t('v2.diagnostics.stale');
						},
						() => {
							message.textContent = t('v2.diagnostics.stale');
						},
					);
				});
				row.dataset.hiddenPath = note.path;
			}
		};
		new Setting(controls).setName(t('v2.search')).addSearch((search) => {
			search.inputEl.setAttribute('aria-label', t('v2.search'));
			search.onChange(render);
		});
		render('');
	}
	onClose(): void {
		this.owner.unload();
		this.contentEl.replaceChildren();
		this.closed();
	}
}
