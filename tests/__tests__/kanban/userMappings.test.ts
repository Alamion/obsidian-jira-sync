import { describe, expect, it } from 'vitest';
import { obsidianJiraFieldMappings } from '../../../src/default/obsidianJiraFieldsMapping';
import { jiraFunctionToString, safeStringToFunction } from '../../../src/tools/convertFunctionString';
import type { JiraIssue } from '../../../src/interfaces';

describe('built-in version-aware user mapping contracts', () => {
	it.each(['assignee', 'reporter', 'creator'])(
		'%s keeps Data Center names, Cloud account IDs and explicit empty users',
		(field) => {
			const mapping = obsidianJiraFieldMappings[field];
			expect(
				mapping.fromJira(
					{ fields: { [field]: { name: 'server-name', displayName: 'Server person' } } } as JiraIssue,
					'2',
				),
			).toBe('server-name');
			expect(
				mapping.fromJira(
					{ fields: { [field]: { accountId: 'cloud-id', displayName: 'Cloud person' } } } as JiraIssue,
					'3',
				),
			).toBe('cloud-id');
			expect(mapping.fromJira({ fields: { [field]: null } } as JiraIssue, '3')).toBe('');
		},
	);
	it.each(['assignee', 'reporter'])(
		'%s writes the corresponding stable identity, with null kept as skip',
		(field) => {
			const mapping = obsidianJiraFieldMappings[field];
			expect(mapping.toJira('server-name', '2')).toEqual({ name: 'server-name' });
			expect(mapping.toJira('cloud-id', '3')).toEqual({ accountId: 'cloud-id' });
			expect(mapping.toJira(null, '3')).toBeNull();
			expect(mapping.toJira('', '2')).toBeNull();
		},
	);
	it('default expressions remain self-contained when exposed, saved and recompiled by the mapping editor', async () => {
		for (const field of ['assignee', 'reporter', 'creator']) {
			const mapping = obsidianJiraFieldMappings[field];
			const raw = jiraFunctionToString(mapping.fromJira, true);
			const compiled = await safeStringToFunction(raw, 'fromJira', true);
			expect(compiled).not.toBeNull();
			expect(compiled!({ fields: { [field]: { accountId: 'cloud-id' } } }, '3')).toBe('cloud-id');
		}
	});
});
