import type { App, TFile } from 'obsidian';
import type { BoardConfigV2 } from '../../interfaces/kanban';
import { parseKanbanFrontmatter } from '../../file_operations/kanbanMove';
import { createBoardDraft, type BoardDraftSaveResultV2 } from '../config/boardDraft';

export async function bindNoteJira(
	host: {
		app: App;
		config: BoardConfigV2;
		current(): boolean;
		save(draft: BoardConfigV2): Promise<BoardDraftSaveResultV2>;
	},
	file: TFile,
	issueKey: string,
	connectionId: string,
): Promise<boolean> {
	const path = file.path,
		ctime = file.stat.ctime;
	const valid = async (): Promise<boolean> =>
		host.app.vault.getFileByPath(path) === file &&
		file.path === path &&
		file.stat.ctime === ctime &&
		parseKanbanFrontmatter(await host.app.vault.read(file))[host.config.jira.fields.key.slice(5)] === issueKey;
	if (!host.current() || !(await valid())) return false;
	const draft = createBoardDraft(host.config);
	const existing = draft.jira.connectionBindings.filter((binding) => binding.path === path);
	if (existing.length)
		return (
			existing.length === 1 &&
			existing[0].fileCtime === ctime &&
			existing[0].issueKey === issueKey &&
			existing[0].connectionId === connectionId
		);
	draft.jira.connectionBindings.push({ path, fileCtime: ctime, issueKey, connectionId });
	if (!host.current()) return false;
	const result = await host.save(draft);
	return result.kind === 'confirmed' && (await valid());
}
