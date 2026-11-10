import { describe, expect, it } from 'vitest';
import {
	evaluateStatusTarget,
	evaluateFieldTarget,
	canonicalUser,
	assigneePayload,
	type TransitionOffer,
	type FieldEditMetadata,
} from '../../../src/kanban/movePermissions';

const offer: TransitionOffer = {
	connectionId: 'a',
	issueKey: 'BOARD-1',
	generation: 7,
	actionId: '21',
	actionName: 'Finish',
	destination: { id: '4', name: 'Done', statusCategory: { key: 'done' } },
	hasScreen: false,
	fields: {},
};
const scope = { connectionId: 'a', issueKey: 'BOARD-1', generation: 7 };
const target = { columnId: 'done', statusName: 'Done' };
const scalar: FieldEditMetadata = { name: 'Text', required: false, schema: { type: 'string' }, operations: ['set'] };

describe('pure metadata permissions', () => {
	it('offers exact action IDs, allows optional screens and requires choice for multiple actions', () => {
		expect(
			evaluateStatusTarget([offer, { ...offer, actionId: '99', hasScreen: true }], target, scope),
		).toMatchObject({ state: 'allowed', actionIds: ['21', '99'] });
		expect(evaluateStatusTarget([offer], target, scope, '4').state).toBe('blocked');
		expect(evaluateStatusTarget([offer], target, scope, '21').state).toBe('allowed');
	});
	it('blocks required input even with defaults and blocks indeterminate screen requirements', () => {
		const required = {
			...offer,
			fields: { resolution: { required: true, name: 'Resolution', hasDefaultValue: true } },
		};
		expect(evaluateStatusTarget([required], target, scope)).toMatchObject({ state: 'blocked', actionIds: [] });
		expect(evaluateStatusTarget([required], target, scope).reason).toContain('Resolution');
		expect(evaluateStatusTarget([{ ...offer, hasScreen: true, fields: undefined }], target, scope).state).toBe(
			'blocked',
		);
		expect(evaluateStatusTarget([{ ...offer, fields: { x: { name: 'Unknown' } } }], target, scope).state).toBe(
			'blocked',
		);
	});
	it('matches ID first or a unique exact name, never case-folds or guesses ambiguous destinations', () => {
		expect(evaluateStatusTarget([offer], { ...target, statusId: '4', statusName: 'Old name' }, scope).state).toBe(
			'allowed',
		);
		expect(evaluateStatusTarget([offer], { ...target, statusName: 'done' }, scope).state).toBe('blocked');
		expect(
			evaluateStatusTarget(
				[offer, { ...offer, actionId: '22', destination: { id: '5', name: 'Done' } }],
				target,
				scope,
			).state,
		).toBe('blocked');
	});
	it.each([{ generation: 8 }, { connectionId: 'b' }, { issueKey: 'BOARD-2' }])(
		'discards stale/foreign offers %o',
		(change) => {
			expect(evaluateStatusTarget([{ ...offer, ...change }], target, scope).state).toBe('blocked');
		},
	);
	it('supports scalar custom fields and rejects set/type/schema/field violations', () => {
		expect(evaluateFieldTarget('customfield_100', scalar, 'text').state).toBe('allowed');
		expect(evaluateFieldTarget('customfield_100', { ...scalar, schema: { type: 'number' } }, 2).state).toBe(
			'allowed',
		);
		expect(evaluateFieldTarget('customfield_100', { ...scalar, schema: { type: 'boolean' } }, false).state).toBe(
			'allowed',
		);
		for (const metadata of [
			undefined,
			{ ...scalar, operations: ['add'] },
			{ ...scalar, schema: { type: 'array', items: 'string' } },
			{ ...scalar, schema: { type: 'object' } },
			{
				...scalar,
				schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:datepicker' },
			},
		])
			expect(evaluateFieldTarget('customfield_100', metadata, 'text').state).toBe('blocked');
		for (const field of ['status', 'parent', 'rank', 'labels', 'summary'])
			expect(evaluateFieldTarget(field, scalar, 'text').state).toBe('blocked');
		expect(evaluateFieldTarget('customfield_100', scalar, { value: 'text' }).state).toBe('blocked');
	});
	it('validates canonical priority/option IDs against allowed values and explicit clearability', () => {
		const meta = { ...scalar, schema: { type: 'priority' }, allowedValues: [{ id: '1', name: 'High' }] };
		expect(evaluateFieldTarget('priority', meta, { id: '1' }).state).toBe('allowed');
		expect(evaluateFieldTarget('priority', meta, { name: 'High' }).state).toBe('blocked');
		expect(evaluateFieldTarget('priority', meta, { id: '2' }).state).toBe('blocked');
		expect(evaluateFieldTarget('priority', meta, null).state).toBe('allowed');
		expect(evaluateFieldTarget('priority', { ...meta, required: true }, null).state).toBe('blocked');
		expect(evaluateFieldTarget('priority', { ...meta, clearable: false }, null).state).toBe('blocked');
		expect(evaluateFieldTarget('customfield_2', { ...meta, schema: { type: 'option' } }, { id: '1' }).state).toBe(
			'allowed',
		);
	});
	it('uses Cloud accountId even on v2 and server name/key without display-name guesses', () => {
		const cloud = canonicalUser({ accountId: 'account-1', displayName: 'Alice', name: 'legacy' });
		const server = canonicalUser({ name: 'alice', key: 'user-1', displayName: 'Alice' });
		expect(cloud).toMatchObject({ kind: 'cloud', accountId: 'account-1' });
		expect(assigneePayload(cloud!)).toEqual({ accountId: 'account-1' });
		expect(assigneePayload(server!)).toEqual({ name: 'alice' });
		expect(assigneePayload(canonicalUser({ key: 'user-1' })!)).toEqual({ key: 'user-1' });
		expect(canonicalUser({ displayName: 'Alice' })).toBeNull();
		const meta = { ...scalar, schema: { type: 'user' } };
		expect(evaluateFieldTarget('assignee', meta, { accountId: 'account-1' }, [cloud!]).state).toBe('allowed');
		expect(evaluateFieldTarget('assignee', meta, { name: 'Alice' }, [cloud!]).state).toBe('blocked');
		expect(evaluateFieldTarget('assignee', meta, { name: 'alice' }, [server!]).state).toBe('allowed');
		expect(evaluateFieldTarget('assignee', meta, { accountId: 'unknown' }, [cloud!]).state).toBe('blocked');
		expect(evaluateFieldTarget('assignee', meta, { accountId: 'account-1', name: 'Alice' }, [cloud!]).state).toBe(
			'blocked',
		);
	});
});
