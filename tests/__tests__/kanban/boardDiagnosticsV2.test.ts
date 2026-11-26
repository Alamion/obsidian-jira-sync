import { describe, expect, it } from 'vitest';
import { cardDiagnostics, collectBoardDiagnostics, projectDiagnosticMarks } from '../../../src/kanban/boardDiagnostics';
import { fixture } from './cardFixtures';
import type { PendingKanbanSyncV1, OutdatedStatusDiagnosticV1 } from '../../../src/interfaces/kanban';

const pending = (path: string, ctime: number): PendingKanbanSyncV1 => ({
	operationId: 'op',
	connectionId: 'a',
	expectedBaseUrl: 'https://jira.invalid',
	expectedAccount: 'a',
	issueKey: 'OLD-1',
	filePath: path,
	fileCtime: ctime,
	originBasePath: 'board.base',
	originViewName: 'Board',
	localProperty: 'stage',
	statusProperty: 'status',
	jiraField: 'status',
	mappingSignature: 'sig',
	reason: 'outcome-unknown',
	createdAt: 1,
});
const outdated = (path: string, ctime: number): OutdatedStatusDiagnosticV1 => ({
	connectionId: 'a',
	expectedBaseUrl: 'https://jira.invalid',
	expectedAccount: 'a',
	issueKey: 'OLD-1',
	filePath: path,
	fileCtime: ctime,
	statusProperty: 'status',
	mappingSignature: 'sig',
	observedLocalStatus: 'Old',
	observedJiraStatus: { id: '2', name: 'New' },
	observedAt: 2,
});
describe('pure V2 board diagnostics', () => {
	it('does not turn ordinary Jira-looking or keyless notes into errors', () => {
		const { card } = fixture();
		card.membership = { kind: 'ordinary' };
		card.issueRef = null;
		expect(cardDiagnostics(card)).toEqual([]);
		card.issueKey = '';
		expect(cardDiagnostics(card)).toEqual([]);
	});
	it('groups repeated binding reasons once and keeps exact affected notes, including hidden ones', () => {
		const { card } = fixture();
		card.membership = { kind: 'unbound', reason: 'connection-unavailable' };
		card.readOnlyReason = 'note-connection-changed';
		const other = { ...card, filePath: 'hidden.md', fileCtime: 22 };
		const before = JSON.stringify([card.membership, card.readOnlyReason]);
		const result = collectBoardDiagnostics([card, other], new Set([card.filePath]));
		expect(result.groups).toHaveLength(1);
		expect(result.groups[0]).toMatchObject({
			kind: 'binding',
			code: 'connection-unavailable',
			noteCount: 2,
			hiddenCount: 1,
		});
		expect(result.notes.map((note) => [note.path, note.fileCtime, note.onBoard])).toEqual([
			[card.filePath, card.fileCtime, true],
			['hidden.md', 22, false],
		]);
		expect(JSON.stringify([card.membership, card.readOnlyReason])).toBe(before);
	});
	it('retains simultaneous pending/outdated causes, deduplicates notes and does not clear either badge', () => {
		const { card } = fixture();
		card.pending = pending(card.filePath, card.fileCtime);
		card.outdatedStatus = outdated(card.filePath, card.fileCtime);
		const result = collectBoardDiagnostics([card, card], new Set());
		expect(result.notes).toHaveLength(1);
		expect(result.groups.map((group) => group.kind)).toEqual(['pending', 'outdated']);
		expect(result.groups.every((group) => group.hiddenCount === 1)).toBe(true);
		expect(card.pending).not.toBeNull();
		expect(card.outdatedStatus).toBeDefined();
	});
	it('keeps board-only failures named without inventing affected files or default move errors', () => {
		const { card } = fixture();
		const result = collectBoardDiagnostics([card], new Set([card.filePath]), [
			'invalid-config',
			'invalid-config',
			'local-stage-registry-unavailable',
		]);
		expect(result.notes).toEqual([]);
		expect(result.groups).toHaveLength(2);
		expect(result.groups.every((group) => group.board && group.noteCount === 0)).toBe(true);
	});
	it('preserves known exact-note badges on unreadable stores and clears only the independently verified ready layer', () => {
		const { card } = fixture();
		const previous = {
			pending: pending(card.filePath, card.fileCtime),
			outdatedStatus: outdated(card.filePath, card.fileCtime),
		};
		const unreadable = { pending: null, outdated: null };
		expect(projectDiagnosticMarks(card, unreadable, previous)).toMatchObject({ ...previous, unavailable: true });
		const pendingCleared = projectDiagnosticMarks(card, { pending: [], outdated: null }, previous);
		expect(pendingCleared.pending).toBeNull();
		expect(pendingCleared.outdatedStatus).toEqual(previous.outdatedStatus);
		const allCleared = projectDiagnosticMarks(card, { pending: [], outdated: [] }, previous);
		expect(allCleared).toEqual({ pending: null, outdatedStatus: undefined, unavailable: false });
		const replacement = { ...card, fileCtime: card.fileCtime + 1 };
		expect(projectDiagnosticMarks(replacement, unreadable, previous)).toEqual({
			pending: null,
			outdatedStatus: undefined,
			unavailable: true,
		});
	});
});
