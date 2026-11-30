import type {
	CardSnapshot,
	ExactNoteIdentity,
	PendingKanbanSyncV1,
	OutdatedStatusDiagnosticV1,
} from '../interfaces/kanban';

export type DiagnosticKind = 'pending' | 'outdated' | 'binding' | 'configuration';
export interface CardDiagnosticCause {
	id: string;
	kind: DiagnosticKind;
	code: string;
	detail?: string;
	issueKey?: string;
	connectionId?: string;
}
export interface DiagnosticNote extends ExactNoteIdentity {
	issueKey: string;
	onBoard: boolean;
	causes: CardDiagnosticCause[];
}
export interface BoardDiagnosticGroup extends CardDiagnosticCause {
	noteCount: number;
	hiddenCount: number;
	board: boolean;
}
export interface BoardDiagnosticModel {
	notes: DiagnosticNote[];
	groups: BoardDiagnosticGroup[];
}
export interface DiagnosticStores {
	pending: readonly PendingKanbanSyncV1[] | null;
	outdated: readonly OutdatedStatusDiagnosticV1[] | null;
}
export interface DiagnosticMarks {
	pending: PendingKanbanSyncV1 | null;
	outdatedStatus?: OutdatedStatusDiagnosticV1;
}

const cause = (kind: DiagnosticKind, code: string, detail?: string): CardDiagnosticCause => ({
	id: JSON.stringify([kind, code]),
	kind,
	code,
	...(detail ? { detail } : {}),
});
export function cardDiagnostics(card: CardSnapshot): CardDiagnosticCause[] {
	const result: CardDiagnosticCause[] = [];
	if (card.pending)
		result.push({
			...cause('pending', card.pending.reason, card.pending.lastProblem),
			issueKey: card.pending.issueKey,
			connectionId: card.pending.connectionId,
		});
	if (card.outdatedStatus)
		result.push({
			...cause('outdated', 'local-status-outdated'),
			issueKey: card.outdatedStatus.issueKey,
			connectionId: card.outdatedStatus.connectionId,
		});
	const membership = card.membership;
	if (membership?.kind === 'unbound' || membership?.kind === 'ambiguous')
		result.push(cause('binding', membership.reason));
	if (
		card.readOnlyReason &&
		!(
			card.readOnlyReason === 'note-connection-changed' &&
			(membership?.kind === 'unbound' || membership?.kind === 'ambiguous')
		)
	)
		result.push(
			cause(
				card.readOnlyReason === 'unsupported-kanban-store' ? 'configuration' : 'binding',
				card.readOnlyReason,
			),
		);
	return result.filter((item, index) => result.findIndex((other) => other.id === item.id) === index);
}

/** Aggregate current-source notes without changing membership, query visibility or durable state. */
export function collectBoardDiagnostics(
	cards: Iterable<CardSnapshot>,
	onBoard: ReadonlySet<string>,
	boardCodes: readonly string[] = [],
): BoardDiagnosticModel {
	const notes = new Map<string, DiagnosticNote>(),
		groups = new Map<string, BoardDiagnosticGroup>();
	for (const card of cards) {
		const causes = cardDiagnostics(card);
		if (!causes.length) continue;
		const key = JSON.stringify([card.filePath, card.fileCtime]);
		if (notes.has(key)) continue;
		const note: DiagnosticNote = {
			path: card.filePath,
			fileCtime: card.fileCtime,
			issueKey: card.issueKey,
			onBoard: onBoard.has(card.filePath),
			causes,
		};
		notes.set(key, note);
		for (const item of causes) {
			const group = groups.get(item.id) ?? {
				...cause(item.kind, item.code),
				noteCount: 0,
				hiddenCount: 0,
				board: false,
			};
			group.noteCount++;
			if (!note.onBoard) group.hiddenCount++;
			groups.set(item.id, group);
		}
	}
	for (const code of boardCodes) {
		const item = cause('configuration', code),
			group = groups.get(item.id) ?? { ...item, noteCount: 0, hiddenCount: 0, board: true };
		group.board = true;
		groups.set(item.id, group);
	}
	const priority: Record<DiagnosticKind, number> = { pending: 0, outdated: 1, binding: 2, configuration: 3 };
	return {
		notes: [...notes.values()],
		groups: [...groups.values()].sort(
			(a, b) => priority[a.kind] - priority[b.kind] || a.code.localeCompare(b.code),
		),
	};
}

/** An unreadable journal is not clearance evidence; only an exact-note ready layer replaces its badge. */
export function projectDiagnosticMarks(
	note: Pick<CardSnapshot, 'filePath' | 'fileCtime'>,
	stores: DiagnosticStores,
	previous?: DiagnosticMarks,
): DiagnosticMarks & { unavailable: boolean } {
	const exact = (entry: { filePath: string; fileCtime: number } | undefined | null): boolean =>
		!!entry && entry.filePath === note.filePath && entry.fileCtime === note.fileCtime;
	return {
		pending:
			stores.pending === null
				? exact(previous?.pending)
					? previous!.pending
					: null
				: (stores.pending.find(exact) ?? null),
		outdatedStatus:
			stores.outdated === null
				? exact(previous?.outdatedStatus)
					? previous!.outdatedStatus
					: undefined
				: stores.outdated.find(exact),
		unavailable: stores.pending === null || stores.outdated === null,
	};
}
