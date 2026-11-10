import type { KanbanRuntime } from './kanbanRuntime';
import * as obsidian from 'obsidian';
import type { BasesViewRegistration } from 'obsidian';
import type { ConnectionSettingsInterface } from '../settings/default';
import { createJiraKanbanViewClass } from './JiraKanbanView';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;
export const KANBAN_VIEW_TYPE = 'jira-kanban';
export interface KanbanAvailability {
	available: boolean;
	reason: 'waiting' | 'unsupported' | 'disabled' | 'failed' | null;
}
interface RegistrationHost {
	kanbanRuntime?: KanbanRuntime;
	settings?: { connections: Pick<ConnectionSettingsInterface, 'connectionId' | 'jiraUrl'>[] };
	app: { workspace: { onLayoutReady(callback: () => void): void } };
	registerBasesView?: (type: string, registration: BasesViewRegistration) => boolean;
	register(callback: () => void): void;
}

/** Define the subclass only after both host capabilities have been verified. */
export function registerKanbanView(
	plugin: RegistrationHost,
	dependencies: {
		BasesView: typeof obsidian.BasesView | undefined;
		defineView?: typeof createJiraKanbanViewClass;
	} = { BasesView: obsidian.BasesView },
): KanbanAvailability {
	const state: KanbanAvailability = { available: false, reason: 'waiting' };
	let disposed = false;
	plugin.register(() => {
		disposed = true;
		state.available = false;
	});
	plugin.app.workspace.onLayoutReady(() => {
		if (disposed) return;
		if (typeof dependencies.BasesView !== 'function' || typeof plugin.registerBasesView !== 'function') {
			state.reason = 'unsupported';
			return;
		}
		try {
			const View = (dependencies.defineView ?? createJiraKanbanViewClass)(
				dependencies.BasesView,
				(card) => {
					if (!card.issueRef) return undefined;
					const matches =
						plugin.settings?.connections.filter(
							(connection) => connection.connectionId === card.issueRef?.connectionId,
						) ?? [];
					return matches.length === 1 ? matches[0].jiraUrl : undefined;
				},
				plugin.kanbanRuntime,
			);
			state.available = plugin.registerBasesView(KANBAN_VIEW_TYPE, {
				name: t('view-name'),
				icon: 'columns-3',
				factory: (controller, containerEl) => new View(controller, containerEl),
			});
			state.reason = state.available ? null : 'disabled';
		} catch {
			state.reason = 'failed';
		}
	});
	return state;
}

export function kanbanUnavailableReason(state: KanbanAvailability): string {
	switch (state.reason) {
		case 'waiting':
			return t('capability.waiting');
		case 'unsupported':
			return t('capability.unsupported');
		case 'disabled':
			return t('capability.disabled');
		default:
			return t('capability.failed');
	}
}
