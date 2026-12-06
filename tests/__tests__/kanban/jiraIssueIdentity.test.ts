import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { captureRequestContext, resolveKanbanConnection } from '../../../src/tools/kanbanConnection';
import { assertJiraIssueResponse, parseJiraIssueUrl } from '../../../src/tools/jiraIssueIdentity';

const connection = { ...DEFAULT_SETTINGS.connections[0], connectionId: 'a', jiraUrl: 'https://jira.invalid/team' };
const context = captureRequestContext([connection], 'a');
const key = 'ABC-42';
const issue = { key, id: '108205', self: connection.jiraUrl + '/rest/api/2/issue/108205' };

describe('REST issue identity versus note evidence', () => {
	it('preserves Jira case-insensitive key lookup and case-insensitive URL schemes', () => {
		expect(() =>
			assertJiraIssueResponse(
				{ ...issue, self: issue.self.replace('https:', 'HTTPS:') },
				context,
				key.toLowerCase(),
			),
		).not.toThrow();
	});
	it.each(['2', '3'])('accepts numeric and keyed REST v%s responses without rewriting payloads', (version) => {
		for (const identity of [key, issue.id]) {
			const response = { ...issue, self: `${connection.jiraUrl}/rest/api/${version}/issue/${identity}` };
			expect(() => assertJiraIssueResponse(response, context, key)).not.toThrow();
			expect(response.self).toContain(identity);
		}
	});
	it.each([
		{ ...issue, id: '999' },
		{ ...issue, id: undefined },
		{ ...issue, key: 'OTHER-1' },
		{ ...issue, self: 'https://other.invalid/team/rest/api/2/issue/108205' },
		{ ...issue, self: 'https://jira.invalid/team-other/rest/api/2/issue/108205' },
		{ ...issue, self: 'https://jira.invalid/team/browse/ABC-42' },
		{ ...issue, self: issue.self + '?x=1' },
		{ ...issue, self: issue.self + '#x' },
		{ ...issue, self: `[issue](${issue.self})` },
		{ ...issue, self: issue.self.replace('https://', 'https://user:pass@') },
		{ ...issue, self: issue.self.replace('108205', 'OTHER-1') },
	])('rejects mismatched structured or URL response identity %#', (response) => {
		expect(() => assertJiraIssueResponse(response, context, key)).toThrow('issue-response-scope-mismatch');
	});
	it('allows absent self but never treats it as URL evidence', () => {
		expect(() => assertJiraIssueResponse({ key }, context)).not.toThrow();
		expect(parseJiraIssueUrl(undefined)).toBeNull();
	});
	it('preserves decorated legacy note links without accepting decorated response self', () => {
		const note = {
			filePath: 'one.md',
			issueKey: key,
			urls: [connection.jiraUrl + '/browse/' + key + '?focusedCommentId=7#comment-7'],
		};
		expect(resolveKanbanConnection(note, [connection], []).kind).toBe('resolved');
		expect(() => assertJiraIssueResponse({ ...issue, self: issue.self + '?expand=all' }, context)).toThrow();
	});
	it('uses numeric self only as base evidence, retaining account ambiguity', () => {
		const note = { filePath: 'one.md', issueKey: key, urls: [issue.self] };
		expect(resolveKanbanConnection(note, [connection], []).kind).toBe('resolved');
		expect(resolveKanbanConnection(note, [connection, { ...connection, connectionId: 'b' }], []).kind).toBe(
			'blocked',
		);
		expect(
			resolveKanbanConnection(
				{ ...note, urls: [issue.self, 'https://other.invalid/browse/ABC-42'] },
				[connection],
				[],
			).kind,
		).toBe('blocked');
	});
	it.each(['108205', 'OTHER-1', '%2FABC-42', 'ABC-42/extra'])(
		'does not relax browse key matching: %s',
		(identity) => {
			expect(
				resolveKanbanConnection(
					{
						filePath: 'one.md',
						issueKey: key,
						urls: [connection.jiraUrl + '/browse/' + identity],
					},
					[connection],
					[],
				).kind,
			).toBe('blocked');
		},
	);
});
