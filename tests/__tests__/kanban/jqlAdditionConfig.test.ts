import { describe, expect, it } from 'vitest';
import { validJqlAdditionDraft, jqlAdditionPolicy } from '../../../src/sync/jqlAdditionConfig';

const context = {
	connectionId: 'a',
	expectedBaseUrl: 'https://jira.invalid',
	expectedAccount: 'account-a',
	apiVersion: '2',
};
const row = { connectionId: 'a', jql: 'key = TEST-1', context };

describe('persisted JQL draft contract', () => {
	it('accepts incomplete manual drafts without granting execution permission', () => {
		expect(validJqlAdditionDraft({ enabled: false, rows: [] })).toBe(true);
		expect(validJqlAdditionDraft({ enabled: true, rows: [{ connectionId: '', jql: '' }] })).toBe(true);
	});
	it('preserves explicit captured scope without rewriting the payload', () => {
		const value = { enabled: true, rows: [structuredClone(row)] },
			before = structuredClone(value);
		expect(validJqlAdditionDraft(value)).toBe(true);
		expect(value).toEqual(before);
	});
	it.each([
		null,
		[],
		true,
		{},
		{ enabled: 'yes', rows: [] },
		{ enabled: true, rows: {} },
		{ enabled: false, rows: [], future: 1 },
		{ enabled: true, rows: [{ ...row, password: 'never persist' }] },
		{ enabled: true, rows: [{ ...row, context: { ...context, connectionId: 'b' } }] },
		{ enabled: true, rows: [{ ...row, context: { ...context, apiVersion: '1' } }] },
		{ enabled: true, rows: [{ ...row, context: { ...context, token: 'never persist' } }] },
		{ enabled: true, rows: [{ ...row, jql: 'x'.repeat(jqlAdditionPolicy.maxQueryLength + 1) }] },
		{ enabled: true, rows: Array.from({ length: jqlAdditionPolicy.maxSources + 1 }, () => row) },
	])('rejects malformed, future or out-of-bounds draft %#', (value) => {
		expect(validJqlAdditionDraft(value)).toBe(false);
	});
});
