import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import {
	captureRequestContext,
	resolveKanbanConnection,
	resolveKanbanConnections,
} from '../../../src/tools/kanbanConnection';

const a = {
	...DEFAULT_SETTINGS.connections[0],
	connectionId: 'a',
	jiraUrl: 'https://jira.invalid/team',
	email: 'a@example.invalid',
};
const b = { ...a, connectionId: 'b', jiraUrl: 'https://jira.invalid/team-b' };
const note = { filePath: 'one.md', issueKey: 'BOARD-1', urls: [] as string[] };

describe('stable connection provenance', () => {
	it('uses explicit guarded bindings over URL evidence and blocks deleted/mismatched/ambiguous bindings', () => {
		const binding = { path: 'one.md', issueKey: 'BOARD-1', connectionId: 'b' };
		expect(
			resolveKanbanConnection({ ...note, urls: [a.jiraUrl + '/browse/BOARD-1'] }, [a, b], [binding]),
		).toMatchObject({ kind: 'resolved', issueRef: { connectionId: 'b' } });
		for (const bindings of [
			[{ ...binding, issueKey: 'OTHER-1' }],
			[{ ...binding, connectionId: 'deleted' }],
			[binding, binding],
		])
			expect(resolveKanbanConnection(note, [a, b], bindings).kind).toBe('blocked');
	});
	it('matches exact normalized origin, context path and issue key', () => {
		for (const url of [
			'https://JIRA.invalid:443/team/browse/BOARD-1',
			'https://jira.invalid/team/rest/api/2/issue/BOARD-1',
		])
			expect(resolveKanbanConnection({ ...note, urls: [url] }, [a, b], [])).toMatchObject({
				kind: 'resolved',
				issueRef: { connectionId: 'a' },
			});
		for (const url of [
			'http://jira.invalid/team/browse/BOARD-1',
			'https://jira.invalid:444/team/browse/BOARD-1',
			'https://jira.invalid/teamish/browse/BOARD-1',
			'https://jira.invalid/team/browse/OTHER-1',
			'https://jira.invalid.evil/team/browse/BOARD-1',
			'https://user:pass@jira.invalid/team/browse/BOARD-1',
		])
			expect(resolveKanbanConnection({ ...note, urls: [url] }, [a], []).kind).toBe('blocked');
	});
	it('allows sole legacy connection only without conflicting provenance', () => {
		expect(resolveKanbanConnection(note, [a], []).kind).toBe('resolved');
		expect(resolveKanbanConnection(note, [a, b], []).kind).toBe('blocked');
		expect(
			resolveKanbanConnection(
				{ ...note, urls: [a.jiraUrl + '/browse/BOARD-1', b.jiraUrl + '/browse/BOARD-1'] },
				[a, b],
				[],
			).kind,
		).toBe('blocked');
		expect(resolveKanbanConnection({ ...note, urls: ['not a URL'] }, [a], []).kind).toBe('blocked');
	});
	it('requires binding for two accounts sharing one exact URL', () => {
		const other = { ...a, connectionId: 'other', email: 'other@example.invalid' };
		const evidence = { ...note, urls: [a.jiraUrl + '/browse/BOARD-1'] };
		expect(resolveKanbanConnection(evidence, [a, other], []).kind).toBe('blocked');
		expect(
			resolveKanbanConnection(
				evidence,
				[a, other],
				[{ path: note.filePath, issueKey: note.issueKey, connectionId: 'other' }],
			),
		).toMatchObject({ kind: 'resolved', context: { connectionId: 'other' } });
	});
	it('blocks within-connection duplicates while keeping same-key different connections independent', () => {
		const second = { ...note, filePath: 'two.md' };
		const duplicates = resolveKanbanConnections([note, second], [a], []);
		expect([...duplicates.values()].map((result) => result.kind)).toEqual(['blocked', 'blocked']);
		const separate = resolveKanbanConnections(
			[note, second],
			[a, b],
			[
				{ path: 'one.md', issueKey: note.issueKey, connectionId: 'a' },
				{ path: 'two.md', issueKey: note.issueKey, connectionId: 'b' },
			],
		);
		expect([...separate.values()].map((result) => result.kind)).toEqual(['resolved', 'resolved']);
	});
	it('follows an explicitly renamed binding, guards key/path reuse and retains IDs across reorder', () => {
		const bindings = [{ path: 'renamed.md', issueKey: note.issueKey, connectionId: 'a' }];
		expect(
			resolveKanbanConnection({ ...note, filePath: 'renamed.md' }, [b, { ...a, name: 'Renamed' }], bindings),
		).toMatchObject({ kind: 'resolved', issueRef: { filePath: 'renamed.md', connectionId: 'a' } });
		expect(
			resolveKanbanConnection({ ...note, filePath: 'renamed.md', issueKey: 'BOARD-2' }, [a, b], bindings).kind,
		).toBe('blocked');
		expect(resolveKanbanConnection(note, [a, b], bindings).kind).toBe('blocked');
		const context = captureRequestContext([a], 'a');
		expect(JSON.stringify(context)).not.toContain('apiToken');
		expect(context.expectedBaseUrl).toBe(a.jiraUrl);
	});
});
