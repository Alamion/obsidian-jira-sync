import type { App } from 'obsidian';
import { parse } from 'yaml';
import type { SavedBoardOriginV2 } from '../kanbanRuntime';
import { isRecord } from '../boardConfig';

export function boardSourceRevision(base: Record<string, unknown>, view: Record<string, unknown>): string {
	const baseSource = { ...base },
		viewSource = { ...view };
	delete baseSource.views;
	delete viewSource.jiraKanban;
	return JSON.stringify([baseSource, viewSource], (_key, value: unknown) =>
		isRecord(value)
			? Object.fromEntries(
					Object.keys(value)
						.sort()
						.map((key) => [key, value[key]]),
				)
			: value,
	);
}

/** Verify persisted bytes and exact base identity, never the workspace's currently focused file. */
export async function verifySavedBoardOrigin(app: App, expected: SavedBoardOriginV2): Promise<boolean> {
	const file = app.vault.getFileByPath(expected.basePath);
	if (!file || file.stat.ctime !== expected.baseCtime) return false;
	try {
		const data: unknown = parse(await app.vault.read(file));
		if (
			app.vault.getFileByPath(expected.basePath) !== file ||
			file.stat.ctime !== expected.baseCtime ||
			!isRecord(data) ||
			!Array.isArray(data.views)
		)
			return false;
		const matches = data.views.filter(
			(view) => isRecord(view) && view.type === 'jira-kanban' && view.name === expected.viewName,
		);
		return (
			matches.length === 1 &&
			isRecord(matches[0]) &&
			matches[0].jiraKanban === expected.raw &&
			boardSourceRevision(data, matches[0]) === expected.sourceRevision
		);
	} catch {
		return false;
	}
}
