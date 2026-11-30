import { Notice, TFolder } from 'obsidian';
import type JiraPlugin from '../main';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;

export function registerCreateKanbanBoardCommand(plugin: JiraPlugin): void {
	const create = async (folder?: TFolder): Promise<void> => {
		try {
			await plugin.kanbanBoardCreator.create(folder);
		} catch (error) {
			new Notice(
				t('quick-create.failed', {
					reason: error instanceof Error ? error.message : t('quick-create.unknown-error'),
				}),
			);
		}
	};
	plugin.addCommand({
		id: 'create-jira-kanban',
		name: t('quick-create.action'),
		checkCallback: (checking) => {
			if (!plugin.kanbanAvailability.available) return false;
			if (!checking) void create();
			return true;
		},
	});
	if (!plugin.kanbanAvailability.available) return;
	plugin.addRibbonIcon('columns-3', t('quick-create.action'), () => void create());
	plugin.registerEvent(
		plugin.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFolder) || !plugin.kanbanAvailability.available) return;
			menu.addItem((item) =>
				item
					.setTitle(t('quick-create.action'))
					.setIcon('columns-3')
					.onClick(() => void create(file)),
			);
		}),
	);
}
