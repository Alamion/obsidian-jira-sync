import { describe, expect, it } from 'vitest';
import { obsidianJiraFieldMappings } from '../../../src/default/obsidianJiraFieldsMapping';
import { jiraFunctionToString, safeStringToFunction } from '../../../src/tools/convertFunctionString';
import type { JiraIssue } from '../../../src/interfaces';

describe('built-in version-aware user mapping contracts', () => {
	it.each(['2', '3'] as const)(
		'parent_key reads an optional parent without allowing a Jira write on v%s',
		(version) => {
			const mapping = obsidianJiraFieldMappings.parent_key;
			expect(mapping).toBeDefined();
			expect(mapping.fromJira({ fields: { parent: { key: 'PARENT-1' } } } as JiraIssue, version)).toBe(
				'PARENT-1',
			);
			expect(mapping.fromJira({ fields: { parent: null } } as JiraIssue, version)).toBe('');
			expect(mapping.fromJira({ fields: { parent: {} } } as JiraIssue, version)).toBe('');
			expect(mapping.fromJira({ fields: {} } as JiraIssue, version)).toBe('');
			expect(mapping.toJira('PARENT-2', version)).toBeNull();
		},
	);
	it('parent_key remains null-safe and read-only after saving/recompiling the default mapping', async () => {
		const mapping = obsidianJiraFieldMappings.parent_key;
		expect(mapping).toBeDefined();
		const fromJira = await safeStringToFunction(jiraFunctionToString(mapping.fromJira, true), 'fromJira', true);
		const toJira = await safeStringToFunction(jiraFunctionToString(mapping.toJira), 'toJira', true);
		expect(fromJira).not.toBeNull();
		expect(toJira).not.toBeNull();
		for (const version of ['2', '3'] as const) {
			expect(fromJira!({ fields: { parent: { key: 'PARENT-1' } } }, version)).toBe('PARENT-1');
			expect(fromJira!({ fields: { parent: null } }, version)).toBe('');
			expect(fromJira!({ fields: {} }, version)).toBe('');
			expect(toJira!('PARENT-2', version)).toBeNull();
		}
	});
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
			expect(mapping.fromJira({ fields: { [field]: null } } as JiraIssue, '2')).toBe('');
			for (const version of ['2', '3'] as const)
				expect(mapping.fromJira({ fields: {} } as JiraIssue, version)).toBe('');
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
			for (const version of ['2', '3'] as const) {
				expect(compiled!({ fields: { [field]: null } }, version)).toBe('');
				expect(compiled!({ fields: {} }, version)).toBe('');
			}
		}
	});
});
