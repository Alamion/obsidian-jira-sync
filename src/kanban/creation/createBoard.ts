import type { App, TFile, TFolder } from 'obsidian';
import { stringify } from 'yaml';
import { KANBAN_VIEW_TYPE } from '../registerKanbanView';
import { useTranslations } from '../../localization/translator';
import { emptyBoardConfigV2, encodeBoardConfigV2 } from '../config/boardCodec';
import { createConnectionId } from '../../tools/migrateSettings';

const t = useTranslations('kanban').t;

export class KanbanBoardCreator {
	private busy = false;
	private disposed = false;
	private settingsRequests = new WeakSet<TFile>();
	constructor(
		private readonly app: App,
		private readonly available: () => boolean,
	) {}

	dispose(): void {
		this.disposed = true;
		this.settingsRequests = new WeakSet();
	}

	takeSettingsRequest(file: TFile): boolean {
		if (this.disposed || !this.settingsRequests.has(file)) return false;
		this.settingsRequests.delete(file);
		return true;
	}

	async create(folder?: TFolder): Promise<TFile> {
		if (this.disposed || !this.available()) throw new Error(t('quick-create.unavailable'));
		if (this.busy) throw new Error(t('quick-create.busy'));
		this.busy = true;
		let created: TFile | undefined;
		try {
			const parent =
				folder ?? this.app.fileManager.getNewFileParent(this.app.workspace.getActiveFile()?.path ?? '');
			if (this.app.vault.getFolderByPath(parent.path) !== parent)
				throw new Error(t('quick-create.folder-unavailable'));
			const name = t('view-name');
			const prefix = parent.path === '/' ? '' : parent.path + '/';
			let path = prefix + name + '.base';
			for (let suffix = 1; this.app.vault.getAbstractFileByPath(path); suffix++)
				path = `${prefix}${name} ${suffix}.base`;
			const filters = ['file.ext == "md"'];
			if (parent.path !== '/') filters.push(`file.inFolder(${JSON.stringify(parent.path)})`);
			const config = emptyBoardConfigV2();
			config.viewId = createConnectionId();
			created = await this.app.vault.create(
				path,
				stringify({
					filters: { and: filters },
					views: [
						{
							type: KANBAN_VIEW_TYPE,
							name,
							groupBy: { property: 'status', direction: 'ASC' },
							order: ['file.name', 'status'],
							jiraKanban: encodeBoardConfigV2(config),
						},
					],
				}),
			);
			if (this.disposed) return created;
			this.settingsRequests.add(created);
			await this.app.workspace.getLeaf('tab').openFile(created);
			return created;
		} catch (error) {
			if (created) {
				this.settingsRequests.delete(created);
				throw Object.assign(new Error(t('quick-create.open-failed', { path: created.path })), { cause: error });
			}
			throw error;
		} finally {
			this.busy = false;
		}
	}
}
