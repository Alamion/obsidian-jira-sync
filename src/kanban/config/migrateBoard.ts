import type JiraPlugin from '../../main';
import type { BoardConfigV2, NoteJiraBindingV2, ExactNoteIdentity } from '../../interfaces/kanban';
import { decodeBoardConfig, encodeBoardConfigV2 } from './boardCodec';
import { confirmLegacyBindings } from './jiraMembership';
import { readMigrationBackups, sourceConfigDigest, validBasePath } from './settingsState';

export interface MigrationOriginV2 {
	basePath: string;
	baseCtime: number;
	viewName: string;
	raw: string;
	sourceRevision: string;
}
export interface MigrationSnapshotV2 extends MigrationOriginV2 {
	uniqueOrigin: boolean;
	currentNotes: Array<ExactNoteIdentity & { issueKey?: string }>;
	candidates: NoteJiraBindingV2[];
	connectionIds: string[];
}
export interface MigrationHostV2 {
	read(): Promise<MigrationSnapshotV2>;
	setRaw(raw: string): void;
	verify(raw: string, origin: MigrationOriginV2): Promise<boolean>;
}
export type MigrationResultV2 =
	| { kind: 'confirmed'; raw: string; config: BoardConfigV2 }
	| { kind: 'unconfirmed'; raw: string; reason: string };
type SettingsOwner = Pick<JiraPlugin, 'settings' | 'saveSettings'>;
const active = new WeakMap<SettingsOwner, Set<string>>();
const uncertain = new WeakMap<SettingsOwner, Map<string, string>>();
const originKey = (origin: MigrationOriginV2): string =>
	JSON.stringify([origin.basePath, origin.baseCtime, origin.viewName]);
function assertOrigin(current: MigrationSnapshotV2, expected: MigrationOriginV2): void {
	if (
		!current.uniqueOrigin ||
		!validBasePath(expected.basePath) ||
		!Number.isFinite(expected.baseCtime) ||
		expected.baseCtime < 0 ||
		!expected.viewName.trim() ||
		!expected.sourceRevision ||
		(Object.keys(expected) as Array<keyof MigrationOriginV2>).some((key) => current[key] !== expected[key])
	)
		throw new Error('migration-source-changed');
}
/** Back up first, revalidate the exact source, then issue one namespaced config write. */
export async function migrateBoardV2(
	plugin: SettingsOwner,
	host: MigrationHostV2,
	request: { expected: MigrationOriginV2; draft: BoardConfigV2; selected: NoteJiraBindingV2[]; now: number },
): Promise<MigrationResultV2> {
	const captured = JSON.parse(JSON.stringify(request)) as typeof request;
	const { expected, draft, selected, now } = captured,
		key = originKey(expected);
	const busy = active.get(plugin) ?? new Set<string>();
	active.set(plugin, busy);
	if (busy.has(key)) throw new Error('migration-busy');
	if (uncertain.get(plugin)?.has(key)) throw new Error('migration-unconfirmed');
	busy.add(key);
	try {
		if (!Number.isFinite(now) || now < 0) throw new Error('invalid-migration-time');
		const original = decodeBoardConfig(expected.raw);
		if (original.kind !== 'legacy') throw new Error('migration-requires-v1');
		if (draft.jira.fields.key !== original.config.jira.fields.key) throw new Error('migration-key-role-changed');
		const current = await host.read();
		assertOrigin(current, expected);
		draft.jira.connectionBindings = confirmLegacyBindings(
			current.candidates,
			selected,
			current.currentNotes,
			current.connectionIds,
		);
		encodeBoardConfigV2(draft);
		const backups = readMigrationBackups(
			plugin.settings.kanbanViewBackups,
			Object.prototype.hasOwnProperty.call(plugin.settings, 'kanbanViewBackups'),
		);
		if (backups.kind !== 'ready') throw new Error(backups.reason);
		try {
			await plugin.saveSettings((settings) => {
				const state = readMigrationBackups(
					settings.kanbanViewBackups,
					Object.prototype.hasOwnProperty.call(settings, 'kanbanViewBackups'),
				);
				if (state.kind !== 'ready') throw new Error(state.reason);
				if (
					!state.value.entries.some(
						(entry) =>
							entry.basePath === expected.basePath &&
							entry.viewName === expected.viewName &&
							entry.raw === expected.raw,
					)
				)
					state.value.entries.push({
						basePath: expected.basePath,
						viewName: expected.viewName,
						raw: expected.raw,
						sourceDigest: sourceConfigDigest(expected.raw),
						createdAt: now,
					});
				return { kanbanViewBackups: state.value };
			});
		} catch {
			throw new Error('migration-backup-failed');
		}
		const fresh = await host.read();
		assertOrigin(fresh, expected);
		draft.jira.connectionBindings = confirmLegacyBindings(
			fresh.candidates,
			selected,
			fresh.currentNotes,
			fresh.connectionIds,
		);
		const raw = encodeBoardConfigV2(draft);
		const blocked = uncertain.get(plugin) ?? new Map<string, string>();
		uncertain.set(plugin, blocked);
		blocked.set(key, raw);
		try {
			host.setRaw(raw);
			if (!(await host.verify(raw, expected)))
				return { kind: 'unconfirmed', raw, reason: 'migration-persistence-unconfirmed' };
			blocked.delete(key);
			return { kind: 'confirmed', raw, config: draft };
		} catch {
			return { kind: 'unconfirmed', raw, reason: 'migration-persistence-unconfirmed' };
		}
	} finally {
		busy.delete(key);
	}
}

/** Explicit read-only refresh can confirm a prior write; it never replays or rolls it back. */
export async function refreshBoardMigrationV2(
	plugin: SettingsOwner,
	host: MigrationHostV2,
	origin: MigrationOriginV2,
): Promise<MigrationResultV2 | null> {
	const key = originKey(origin),
		raw = uncertain.get(plugin)?.get(key);
	if (!raw) return null;
	try {
		if (await host.verify(raw, origin)) {
			const decoded = decodeBoardConfig(raw);
			if (decoded.kind === 'v2') {
				uncertain.get(plugin)?.delete(key);
				return { kind: 'confirmed', raw, config: decoded.config };
			}
		}
	} catch {
		/* An unavailable read retains the repeat guard. */
	}
	return { kind: 'unconfirmed', raw, reason: 'migration-persistence-unconfirmed' };
}
