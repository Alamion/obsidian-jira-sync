import type JiraPlugin from '../main';
import { KanbanBoardModal } from '../modals/kanbanBoard';
import { useTranslations } from '../localization/translator';

const t = useTranslations('commands.kanban').t;
export function registerCreateKanbanBoardCommand(plugin: JiraPlugin): void {
	plugin.addCommand({
		id: 'create-kanban-board',
		name: t('name'),
		checkCallback: (checking: boolean): boolean => {
			if (!plugin.kanbanAvailability.available) return false;
			if (!checking) new KanbanBoardModal(plugin).open();
			return true;
		},
	});
}
