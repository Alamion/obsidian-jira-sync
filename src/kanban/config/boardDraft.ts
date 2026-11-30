import type { BoardConfigV2, ColumnPresentationV2, KanbanPresentationV2 } from '../../interfaces/kanban';
import { normalizeProperty } from '../boardConfig';
import {
	decodeBoardConfig,
	encodeBoardConfigV2,
	validateColumnPresentationV2,
	validatePresentationV2,
} from './boardCodec';
import type { SavedBoardOriginV2 } from '../kanbanRuntime';

export interface BoardDraftSaveHostV2 {
	readOrigin(): SavedBoardOriginV2 | null;
	setRaw(raw: string): void;
	verify(raw: string, expected: SavedBoardOriginV2): Promise<boolean>;
}
export type BoardDraftSaveResultV2 = { kind: 'confirmed' | 'unconfirmed'; raw: string };
const saving = new WeakSet<BoardDraftSaveHostV2>();
const unconfirmed = new WeakMap<BoardDraftSaveHostV2, { raw: string; expected: SavedBoardOriginV2 }>();
export async function saveBoardDraftV2(
	host: BoardDraftSaveHostV2,
	expected: SavedBoardOriginV2,
	draft: BoardConfigV2,
): Promise<BoardDraftSaveResultV2> {
	if (saving.has(host)) throw new Error('board-save-busy');
	if (unconfirmed.has(host)) throw new Error('board-save-unconfirmed');
	const current = host.readOrigin();
	if (
		!current ||
		(['basePath', 'baseCtime', 'viewName', 'raw', 'sourceRevision'] as const).some(
			(key) => current[key] !== expected[key],
		)
	)
		throw new Error('board-draft-conflict');
	const previous = decodeBoardConfig(expected.raw);
	if (previous.kind === 'legacy') throw new Error('board-migration-required');
	if (previous.kind === 'opaque') throw new Error('board-draft-conflict');
	if (previous.kind === 'v2' && previous.config.viewId !== draft.viewId) throw new Error('board-draft-conflict');
	const raw = encodeBoardConfigV2(draft),
		captured = { ...expected };
	saving.add(host);
	unconfirmed.set(host, { raw, expected: captured });
	try {
		host.setRaw(raw);
		if (!(await host.verify(raw, captured))) return { kind: 'unconfirmed', raw };
		unconfirmed.delete(host);
		return { kind: 'confirmed', raw };
	} catch {
		return { kind: 'unconfirmed', raw };
	} finally {
		saving.delete(host);
	}
}
export async function refreshBoardDraftV2(host: BoardDraftSaveHostV2): Promise<BoardDraftSaveResultV2 | null> {
	const pending = unconfirmed.get(host);
	if (!pending) return null;
	try {
		if (await host.verify(pending.raw, pending.expected)) {
			unconfirmed.delete(host);
			return { kind: 'confirmed', raw: pending.raw };
		}
	} catch {
		/* A fresh-read failure retains the repeat guard. */
	}
	return { kind: 'unconfirmed', raw: pending.raw };
}

type PresentationOwner = { presentation: Partial<KanbanPresentationV2> };
function clone<T>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

/** Copy an already decoded view into session-owned memory, without assigning an identity or saving. */
export function createBoardDraft(config: BoardConfigV2): BoardConfigV2 {
	return clone(config);
}

export function setPresentationOverride<T extends PresentationOwner, K extends keyof KanbanPresentationV2>(
	owner: T,
	key: K,
	value: KanbanPresentationV2[K],
): T {
	validatePresentationV2(owner.presentation);
	validatePresentationV2({ [key]: value });
	if (value === undefined) throw new Error('invalid-config');
	const draft = clone(owner);
	draft.presentation = { ...draft.presentation, [key]: clone(value) };
	return draft;
}
export function resetPresentationOverride<T extends PresentationOwner>(owner: T, key: keyof KanbanPresentationV2): T {
	validatePresentationV2(owner.presentation);
	const draft = clone(owner);
	delete draft.presentation[key];
	return draft;
}
function columnProperty(config: BoardConfigV2, property: string, columnId: string): string {
	const name = normalizeProperty(property);
	if (!config.columnsByProperty[name]?.some((column) => column.id === columnId)) throw new Error('unknown-column');
	return name;
}
export function setColumnOverride(
	config: BoardConfigV2,
	property: string,
	columnId: string,
	value: ColumnPresentationV2,
): BoardConfigV2 {
	const name = columnProperty(config, property, columnId);
	validateColumnPresentationV2(value);
	const draft = createBoardDraft(config),
		overrides = draft.columnPresentation[name] ?? {};
	const current = Object.prototype.hasOwnProperty.call(overrides, columnId) ? overrides[columnId] : {};
	validateColumnPresentationV2(current);
	draft.columnPresentation[name] = { ...overrides, [columnId]: { ...current, ...clone(value) } };
	return draft;
}
export function resetColumnOverride(
	config: BoardConfigV2,
	property: string,
	columnId: string,
	key: keyof ColumnPresentationV2,
): BoardConfigV2 {
	const name = columnProperty(config, property, columnId),
		draft = createBoardDraft(config);
	const overrides = draft.columnPresentation[name];
	if (!overrides || !Object.prototype.hasOwnProperty.call(overrides, columnId)) return draft;
	delete overrides[columnId][key];
	if (!Object.keys(overrides[columnId]).length) delete overrides[columnId];
	if (!Object.keys(overrides).length) delete draft.columnPresentation[name];
	return draft;
}
