import { Component, Menu, Modal, Setting } from 'obsidian';
import type { App, TFile } from 'obsidian';
import type { SavedBoardOriginV2, KanbanRuntime } from './kanbanRuntime';
import { getPropertyOwnership } from './moves/propertyOwnership';
import {
	localNoteCopy,
	noteActionPath,
	noteActionIssueKey,
	sourceAllowsNotePath,
} from '../file_operations/kanbanNoteActions';
import { verifySavedBoardOrigin } from './config/savedOrigin';
import { useTranslations } from '../localization/translator';
import { moveReason } from './moveMessages';

const t = useTranslations('kanban').t;
type Mutation = 'rename' | 'duplicate' | 'trash';
export interface NoteActionTarget {
	file: TFile;
	path: string;
	ctime: number;
	issueKey: string;
	origin: SavedBoardOriginV2 | null;
	identityProperties: readonly string[];
}

class NoteActionModal extends Modal {
	private owner = new Component();
	private active = false;
	constructor(
		app: App,
		private readonly action: Mutation,
		private readonly path: string,
		private readonly apply: (name: string, authorized: () => boolean) => Promise<void>,
		private readonly closed: () => void,
	) {
		super(app);
	}
	onOpen(): void {
		this.active = true;
		this.owner.load();
		this.contentEl.classList.add('jira-kanban-note-action');
		this.setTitle(t(`v2.note-actions.${this.action}`));
		const description = this.contentEl.createEl('p', {
			text: this.action === 'trash' ? t('v2.note-actions.trash-confirm', { path: this.path }) : this.path,
		});
		description.classList.add('jira-kanban-note-path');
		let name =
			this.path.split('/').pop()!.replace(/\.md$/i, '') +
			(this.action === 'duplicate' ? ' ' + t('v2.note-actions.copy-suffix') : '');
		if (this.action !== 'trash')
			new Setting(this.contentEl).setName(t('v2.note-actions.name')).addText((text) => {
				text.setValue(name);
				text.inputEl.setAttribute('aria-label', t('v2.note-actions.name'));
				text.inputEl.dataset.noteName = '';
				text.onChange((value) => {
					name = value;
				});
			});
		const error = this.contentEl.createEl('div', { cls: 'jira-kanban-layout-message' });
		error.setAttribute('role', 'alert');
		let busy = false;
		const submit = async (): Promise<void> => {
			if (busy) return;
			busy = true;
			const inputs = Array.from(
				this.contentEl.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button'),
			);
			inputs.forEach((input) => {
				input.disabled = true;
			});
			try {
				await this.apply(name, () => this.active);
				this.close();
			} catch (reason) {
				error.textContent = noteActionError(reason);
			} finally {
				busy = false;
				inputs.forEach((input) => {
					input.disabled = false;
				});
			}
		};
		new Setting(this.contentEl)
			.addButton((button) => {
				button.setButtonText(t(`v2.note-actions.${this.action}`));
				if (this.action === 'trash') button.setWarning();
				else button.setCta();
				button.buttonEl.dataset.action = 'confirm-note-action';
				button.onClick(() => {
					void submit();
				});
			})
			.addButton((button) => button.setButtonText(t('v2.cancel')).onClick(() => this.close()));
		this.owner.registerDomEvent(this.contentEl, 'keydown', (event) => {
			if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
				event.preventDefault();
				void submit();
			}
		});
	}
	onClose(): void {
		this.active = false;
		this.owner.unload();
		this.contentEl.empty();
		this.closed();
	}
}

export function noteActionError(reason: unknown): string {
	const code = reason instanceof Error ? reason.message : '';
	if (code === 'local-verification-required') return moveReason(code);
	return t(
		`v2.note-actions.errors.${['note-name-invalid', 'note-copy-unsupported', 'note-source-unsupported', 'note-action-busy', 'note-action-stale', 'note-path-exists', 'note-trash-refused', 'note-action-uncertain'].includes(code) ? code : 'note-action-blocked'}`,
	);
}

/** Native menu and explicit parameter dialogs; every asynchronous action re-resolves its exact target. */
export class NoteActions extends Component {
	private menu: Menu | null = null;
	private modal: NoteActionModal | null = null;
	private disposed = false;
	constructor(
		private readonly app: App,
		private readonly runtime: KanbanRuntime | undefined,
		private readonly current: (path: string) => NoteActionTarget | null,
		private readonly problem: (message: string) => void,
		private readonly extras?: (menu: Menu, target: NoteActionTarget) => void,
	) {
		super();
		this.register(() => {
			this.disposed = true;
			this.dismiss();
			this.modal?.close();
		});
	}
	dismiss(): void {
		this.menu?.hide();
		this.menu = null;
	}
	open(path: string, ctime: number, trigger: HTMLElement): void {
		this.dismiss();
		const target = this.current(path);
		if (!target || target.ctime !== ctime) return;
		const menu = new Menu();
		this.menu = menu;
		menu.onHide(() => {
			if (this.menu === menu) this.menu = null;
			if (trigger.isConnected) trigger.focus({ preventScroll: true });
		});
		const add = (key: string, icon: string, callback: () => void): void => {
			menu.addItem((item) =>
				item
					.setTitle(t(`v2.note-actions.${key}`))
					.setIcon(icon)
					.onClick(callback),
			);
		};
		const perform = (operation: () => Promise<unknown>): void => {
			void operation().catch((reason) => this.problem(noteActionError(reason)));
		};
		add('open', 'file', () =>
			perform(async () => {
				this.assertExact(target);
				await this.app.workspace.openLinkText(path, '', false);
			}),
		);
		add('open-tab', 'external-link', () =>
			perform(async () => {
				this.assertExact(target);
				await this.app.workspace.openLinkText(path, '', 'tab');
			}),
		);
		add('copy-link', 'link', () =>
			perform(async () => {
				this.assertExact(target);
				await navigator.clipboard.writeText(
					this.app.fileManager.generateMarkdownLink(target.file, target.origin?.basePath ?? ''),
				);
			}),
		);
		menu.addSeparator();
		this.extras?.(menu, target);
		for (const [action, icon] of [
			['rename', 'pencil'],
			['duplicate', 'copy'],
			['trash', 'trash-2'],
		] as const)
			add(action, icon, () =>
				perform(async () => {
					await this.assertMutable(target);
					const text = await this.app.vault.read(target.file);
					this.assertExact(target);
					if (action === 'duplicate') localNoteCopy(text, target.identityProperties);
					this.modal?.close();
					const modal = new NoteActionModal(
						this.app,
						action,
						path,
						(name, authorized) => this.execute(target, text, action, name, authorized),
						() => {
							if (this.modal === modal) this.modal = null;
						},
					);
					this.modal = modal;
					modal.open();
				}),
			);
		const rect = trigger.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom });
	}
	private assertExact(target: NoteActionTarget): void {
		const now = this.current(target.path);
		if (
			this.disposed ||
			!now ||
			now.file !== target.file ||
			now.ctime !== target.ctime ||
			now.issueKey !== target.issueKey ||
			target.file.path !== target.path ||
			target.file.stat.ctime !== target.ctime ||
			this.app.vault.getAbstractFileByPath(target.path) !== target.file ||
			JSON.stringify(now.origin) !== JSON.stringify(target.origin) ||
			JSON.stringify(now.identityProperties) !== JSON.stringify(target.identityProperties)
		)
			throw new Error('note-action-stale');
	}
	private async assertMutable(target: NoteActionTarget): Promise<void> {
		this.assertExact(target);
		if (!target.origin || !this.runtime) throw new Error('note-action-blocked');
		this.runtime.assertNoteMutationSafe(target.path, target.ctime);
		const verified = await verifySavedBoardOrigin(this.app, target.origin);
		this.assertExact(target);
		this.runtime.assertNoteMutationSafe(target.path, target.ctime);
		if (!verified) throw new Error('note-action-stale');
	}
	async execute(
		target: NoteActionTarget,
		original: string,
		action: Mutation,
		name: string,
		authorized: () => boolean = () => true,
	): Promise<void> {
		if (!this.runtime) throw new Error('note-action-blocked');
		await getPropertyOwnership(this.runtime.plugin).withNoteMutation(async () => {
			await this.assertMutable(target);
			if ((await this.app.vault.read(target.file)) !== original) throw new Error('note-action-stale');
			this.assertExact(target);
			this.runtime!.assertNoteMutationSafe(target.path, target.ctime);
			if (!authorized() || noteActionIssueKey(original, target.identityProperties[0]) !== target.issueKey)
				throw new Error('note-action-stale');
			const destination = action === 'trash' ? '' : noteActionPath(target.path, name);
			if (destination === target.path) throw new Error('note-name-invalid');
			if (destination && this.app.vault.getAbstractFileByPath(destination)) throw new Error('note-path-exists');
			if (action !== 'trash' && !sourceAllowsNotePath(target.origin!.sourceRevision, destination))
				throw new Error('note-source-unsupported');
			const copy = action === 'duplicate' ? localNoteCopy(original, target.identityProperties) : '';
			let trashRefused = false;
			try {
				if (action === 'rename') {
					await this.app.fileManager.renameFile(target.file, destination);
					if (
						this.app.vault.getAbstractFileByPath(destination) !== target.file ||
						target.file.stat.ctime !== target.ctime
					)
						throw new Error();
				} else if (action === 'trash') {
					// Older hosts return void; current desktop reports an explicit refusal as false.
					const result = (await this.app.fileManager.trashFile(target.file)) as unknown;
					const remaining = this.app.vault.getAbstractFileByPath(target.path);
					if (
						result === false &&
						remaining === target.file &&
						target.file.stat.ctime === target.ctime &&
						(await this.app.vault.read(target.file)) === original &&
						this.app.vault.getAbstractFileByPath(target.path) === target.file
					) {
						trashRefused = true;
					} else if (result === false || remaining) throw new Error();
				} else {
					const file = await this.app.vault.create(destination, copy);
					if (
						this.app.vault.getAbstractFileByPath(destination) !== file ||
						(await this.app.vault.read(file)) !== copy
					)
						throw new Error();
				}
			} catch {
				this.runtime!.markNoteActionUncertain(target.path);
				if (destination) this.runtime!.markNoteActionUncertain(destination);
				throw new Error('note-action-uncertain');
			}
			if (trashRefused) throw new Error('note-trash-refused');
		});
	}
}
