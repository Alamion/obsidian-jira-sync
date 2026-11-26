import { describe, expect, it } from 'vitest';
import {
	createFieldControl,
	createFieldInitial,
	createFieldValue,
	createIssuePayload,
} from '../../../src/kanban/creation/createFields';
import type { CreateField } from '../../../src/kanban/creation/createMetadata';
const field = (id = 'summary', type = 'string', required = true): CreateField => ({
	id,
	name: id,
	schema: { type },
	required,
	allowedValues: [],
});
describe('current-metadata Jira creation fields', () => {
	it('leaves required Reporter to Jira, without a manual value or reporter override', () => {
		const reporter = field('reporter', 'user');
		expect(createFieldControl(reporter)).toBe('scope');
		expect(
			createIssuePayload([field(), reporter], new Map([['summary', 'New']]), '100', '200', '3').fields,
		).not.toHaveProperty('reporter');
		expect(() =>
			createIssuePayload(
				[field(), reporter],
				new Map<string, unknown>([
					['summary', 'New'],
					['reporter', { accountId: 'someone-else' }],
				]),
				'100',
				'200',
				'3',
			),
		).toThrow();
	});
	it('normalizes only valid current defaults, preserving API-specific user identity and option membership', () => {
		const option = {
			...field('priority', 'priority'),
			allowedValues: [{ id: '1', name: 'High' }],
			defaultValue: { id: '1' },
		};
		expect(createFieldInitial(option, '3')).toBe('1');
		expect(createFieldInitial({ ...option, defaultValue: { id: 'stale' } }, '3')).toBeUndefined();
		expect(createFieldInitial({ ...field('assignee', 'user'), defaultValue: { accountId: 'id' } }, '3')).toEqual({
			selectedUserId: 'id',
		});
		expect(
			createFieldInitial({ ...field('assignee', 'user'), defaultValue: { accountId: 'id' } }, '2'),
		).toBeUndefined();
	});
	it('never silently omits required unsupported fields or accepts a status override', () => {
		expect(() =>
			createIssuePayload(
				[field(), field('required_custom', 'any')],
				new Map([['summary', 'New']]),
				'1',
				'2',
				'3',
			),
		).toThrow();
		expect(() =>
			createIssuePayload(
				[field(), field('status')],
				new Map([
					['summary', 'New'],
					['status', 'Done'],
				]),
				'1',
				'2',
				'3',
			),
		).toThrow();
	});
	it('builds exact selected scope and does not borrow defaults or unknown form keys', () => {
		const payload = createIssuePayload([field()], new Map([['summary', 'New']]), '100', '200', '3');
		expect(payload).toEqual({ fields: { project: { id: '100' }, issuetype: { id: '200' }, summary: 'New' } });
		expect(() =>
			createIssuePayload(
				[field()],
				new Map([
					['summary', 'New'],
					['secret', 'ignored?'],
				]),
				'100',
				'200',
				'3',
			),
		).toThrow();
	});
	it('uses Cloud ADF and Server strings for description without active-account state', () => {
		const description = field('description');
		expect(createFieldValue(description, 'A description', '2')).toBe('A description');
		expect(createFieldValue(description, 'A description', '3')).toMatchObject({ type: 'doc', version: 1 });
	});
	it('separates Cloud account IDs and Server usernames', () => {
		const user = field('assignee', 'user');
		expect(createFieldValue(user, { accountId: 'cloud-id' }, '3')).toEqual({ accountId: 'cloud-id' });
		expect(createFieldValue(user, { name: 'server-user' }, '2')).toEqual({ name: 'server-user' });
		expect(() => createFieldValue(user, { name: 'server-user' }, '3')).toThrow();
	});
	it('accepts only current allowed options and preserves number/date types', () => {
		const option = { ...field('customfield_1', 'option'), allowedValues: [{ id: 'a', name: 'A' }] };
		expect(createFieldValue(option, 'a', '3')).toEqual({ id: 'a' });
		expect(() => createFieldValue(option, 'stale-id', '3')).toThrow();
		expect(createFieldValue(field('customfield_2', 'number'), '0', '3')).toBe(0);
		expect(() => createFieldValue(field('customfield_2', 'number'), 'Infinity', '3')).toThrow();
		expect(() => createFieldValue(field('duedate', 'date'), '2026-02-30', '3')).toThrow();
	});
	it('does not treat third-party or cascading schemas as ordinary string/select fields', () => {
		expect(
			createFieldControl({
				...field(),
				schema: { type: 'string', custom: 'third-party:code' },
				id: 'customfield_1',
			}),
		).toBe('unsupported');
		expect(
			createFieldControl({
				...field(),
				schema: { type: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:cascadingselect' },
				id: 'customfield_1',
			}),
		).toBe('unsupported');
	});
});
