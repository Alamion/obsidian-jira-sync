import type { BoardConfigV2, ExactNoteIdentity } from '../../interfaces/kanban';
import { NO_VALUE_ID, UNLISTED_ID, normalizeProperty } from '../boardConfig';
import { createBoardDraft } from '../config/boardDraft';

export interface ManualPositionRequestV2 {
	property: string;
	columnId: string;
	source: ExactNoteIdentity;
	visibleSiblings: readonly ExactNoteIdentity[];
	anchor: ExactNoteIdentity;
	side: 'before' | 'after';
}

function identities(entries: readonly ExactNoteIdentity[]): Map<string, ExactNoteIdentity> {
	const result = new Map<string, ExactNoteIdentity>();
	for (const entry of entries) {
		if (!entry.path || !Number.isFinite(entry.fileCtime) || entry.fileCtime < 0 || result.has(entry.path))
			throw new Error('board-draft-conflict');
		result.set(entry.path, entry);
	}
	return result;
}

/** Pure rank edit for one already-authorized sibling scope; never grants membership or writes a note. */
export function positionCardV2(config: BoardConfigV2, request: ManualPositionRequestV2): BoardConfigV2 {
	const property = normalizeProperty(request.property);
	if (
		!config.columnsByProperty[property]?.some((column) => column.id === request.columnId) &&
		request.columnId !== NO_VALUE_ID &&
		request.columnId !== UNLISTED_ID
	)
		throw new Error('unknown-column');
	if (request.side !== 'before' && request.side !== 'after') throw new Error('board-draft-conflict');
	const visible = identities(request.visibleSiblings);
	for (const entry of [request.source, request.anchor]) {
		if (visible.get(entry.path)?.fileCtime !== entry.fileCtime) throw new Error('stale-source');
	}
	if (request.source.path === request.anchor.path) return createBoardDraft(config);
	const previous = config.cardPlacement[property]?.manualOrder[request.columnId] ?? [];
	identities(previous);
	const ordered = previous
		.filter((entry) => !visible.has(entry.path) || visible.get(entry.path)!.fileCtime === entry.fileCtime)
		.map((entry) => ({ ...entry }));
	const ranked = new Set(ordered.map((entry) => entry.path));
	for (const entry of visible.values()) {
		if (!ranked.has(entry.path)) ordered.push({ ...entry });
	}
	const withoutSource = ordered.filter((entry) => entry.path !== request.source.path);
	const anchor = withoutSource.findIndex((entry) => entry.path === request.anchor.path);
	if (anchor < 0) throw new Error('stale-source');
	withoutSource.splice(anchor + Number(request.side === 'after'), 0, { ...request.source });
	const draft = createBoardDraft(config);
	const placement = draft.cardPlacement[property] ?? { ordinaryColumns: [], manualOrder: {} };
	// Native Jira regrouping can leave a sibling's old rank in a different column.
	// Re-ranking its verified current sibling scope must not duplicate that identity.
	for (const columnId of Object.keys(placement.manualOrder))
		if (columnId !== request.columnId)
			placement.manualOrder[columnId] = placement.manualOrder[columnId].filter(
				(entry) => !visible.has(entry.path),
			);
	placement.manualOrder[request.columnId] = withoutSource;
	draft.cardPlacement[property] = placement;
	return draft;
}

/** One view-local edit publishes ordinary membership and destination order together. */
export function placeOrdinaryCardV2(
	config: BoardConfigV2,
	request: Omit<ManualPositionRequestV2, 'anchor' | 'side'> & {
		insertion?: { anchor: ExactNoteIdentity; side: 'before' | 'after' };
	},
): BoardConfigV2 {
	if (
		config.mode !== 'jira' ||
		!config.columnsByProperty[request.property]?.some((column) => column.id === request.columnId)
	)
		throw new Error('stale-source');
	const draft = createBoardDraft(config);
	const placement = draft.cardPlacement[request.property] ?? { ordinaryColumns: [], manualOrder: {} };
	placement.ordinaryColumns = [
		...placement.ordinaryColumns.filter((entry) => entry.path !== request.source.path),
		{ ...request.source, columnId: request.columnId },
	];
	for (const columnId of Object.keys(placement.manualOrder))
		placement.manualOrder[columnId] = placement.manualOrder[columnId].filter(
			(entry) => entry.path !== request.source.path,
		);
	draft.cardPlacement[request.property] = placement;
	const siblings = request.visibleSiblings.filter((entry) => entry.path !== request.source.path);
	const insertion =
		request.insertion ??
		(siblings.length ? { anchor: siblings[siblings.length - 1], side: 'after' as const } : undefined);
	return insertion
		? positionCardV2(draft, {
				...request,
				...insertion,
				visibleSiblings: [...siblings, request.source],
			})
		: draft;
}
