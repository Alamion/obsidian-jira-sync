import type JiraPlugin from '../main';
import { isRecord } from './boardConfig';
import { validJqlAdditionDraft, type JqlAdditionDraft } from '../sync/jqlAdditionConfig';
import type { SavedBoardOriginV2 } from './kanbanRuntime';

export type RefreshPreferenceScope = Pick<SavedBoardOriginV2, 'basePath' | 'baseCtime' | 'viewName'>;
interface TablePreferences extends RefreshPreferenceScope {
	onlyChanged: boolean;
	additions: JqlAdditionDraft;
}
const preferencePolicy = { maxTables: 1000 };

interface RefreshPreferences {
	schemaVersion: 1;
	onlyChanged: boolean;
	boards?: TablePreferences[];
}

function read(raw: unknown): RefreshPreferences {
	if (raw === undefined) return { schemaVersion: 1, onlyChanged: false };
	if (
		!isRecord(raw) ||
		raw.schemaVersion !== 1 ||
		typeof raw.onlyChanged !== 'boolean' ||
		Object.keys(raw).some((key) => !['schemaVersion', 'onlyChanged', 'boards'].includes(key)) ||
		(raw.boards !== undefined &&
			(!Array.isArray(raw.boards) ||
				raw.boards.length > preferencePolicy.maxTables ||
				raw.boards.some(
					(value) =>
						!isRecord(value) ||
						Object.keys(value).some(
							(key) => !['basePath', 'baseCtime', 'viewName', 'onlyChanged', 'additions'].includes(key),
						) ||
						typeof value.basePath !== 'string' ||
						!value.basePath.endsWith('.base') ||
						typeof value.baseCtime !== 'number' ||
						!Number.isFinite(value.baseCtime) ||
						value.baseCtime < 0 ||
						typeof value.viewName !== 'string' ||
						typeof value.onlyChanged !== 'boolean' ||
						!validJqlAdditionDraft(value.additions),
				)))
	)
		throw new Error('refresh-preferences-unavailable');
	if (Array.isArray(raw.boards)) {
		const scopes = raw.boards.map((value) => JSON.stringify([value.basePath, value.baseCtime, value.viewName]));
		if (new Set(scopes).size !== scopes.length) throw new Error('refresh-preferences-unavailable');
	}
	return raw as unknown as RefreshPreferences;
}
const same = (a: RefreshPreferenceScope, b: RefreshPreferenceScope): boolean =>
	a.basePath === b.basePath && a.baseCtime === b.baseCtime && a.viewName === b.viewName;
const owner = (scope: RefreshPreferenceScope): RefreshPreferenceScope => ({
	basePath: scope.basePath,
	baseCtime: scope.baseCtime,
	viewName: scope.viewName,
});
export function tableRefreshPreferences(plugin: JiraPlugin, scope: RefreshPreferenceScope): TablePreferences {
	let raw: RefreshPreferences;
	try {
		raw = read(plugin.settings.kanbanRefreshPreferences);
	} catch {
		raw = { schemaVersion: 1, onlyChanged: false };
	}
	const existing = raw.boards?.find((value) => same(value, scope));
	return JSON.parse(
		JSON.stringify(
			existing ?? { ...owner(scope), onlyChanged: raw.onlyChanged, additions: { enabled: false, rows: [] } },
		),
	) as TablePreferences;
}
export async function rememberTableRefresh(
	plugin: JiraPlugin,
	scope: RefreshPreferenceScope,
	change: Partial<Pick<TablePreferences, 'onlyChanged' | 'additions'>>,
): Promise<void> {
	await plugin.saveSettings((settings) => {
		const file = plugin.app.vault.getFileByPath(scope.basePath);
		if (!file || file.stat.ctime !== scope.baseCtime) throw new Error('refresh-table-changed');
		const raw = read(settings.kanbanRefreshPreferences),
			boards = [...(raw.boards ?? [])];
		const index = boards.findIndex((value) => same(value, scope));
		if (index < 0 && boards.length >= preferencePolicy.maxTables) throw new Error('refresh-preference-limit');
		const value = {
			...(index < 0
				? { ...owner(scope), onlyChanged: raw.onlyChanged, additions: { enabled: false, rows: [] } }
				: boards[index]),
			...change,
		};
		if (index < 0) boards.push(value);
		else boards[index] = value;
		const updated = { ...raw, boards };
		read(updated);
		return { kanbanRefreshPreferences: updated };
	});
}
export async function moveTableRefreshPreferences(
	plugin: JiraPlugin,
	oldPath: string,
	newPath?: string,
): Promise<void> {
	let raw: RefreshPreferences;
	try {
		raw = read(plugin.settings.kanbanRefreshPreferences);
	} catch {
		return;
	}
	const matches = (path: string): boolean => path === oldPath || path.startsWith(oldPath + '/');
	if (!raw.boards?.some((value) => matches(value.basePath))) return;
	await plugin.saveSettings((settings) => {
		const current = read(settings.kanbanRefreshPreferences);
		const boards = current.boards?.flatMap((value) => {
			if (!matches(value.basePath)) return [value];
			if (newPath === undefined) return [];
			const path = newPath + value.basePath.slice(oldPath.length),
				file = plugin.app.vault.getFileByPath(path);
			return [{ ...value, basePath: file?.stat.ctime === value.baseCtime ? path : value.basePath }];
		});
		return { kanbanRefreshPreferences: { ...current, boards } };
	});
}
