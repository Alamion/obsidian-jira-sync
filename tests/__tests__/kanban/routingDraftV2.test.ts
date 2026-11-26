import { describe, expect, it } from 'vitest';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import {
	addRoutingBinding,
	addRoutingRule,
	routingDraftError,
	routingValues,
} from '../../../src/kanban/settings/routingDraft';
import type { CardSnapshot } from '../../../src/interfaces/kanban';

function fixture() {
	const config = emptyBoardConfigV2();
	config.viewId = 'routing-editor';
	config.mode = 'jira';
	config.columnsByProperty[config.jira.fields.status] = [
		{
			id: 'done',
			label: 'Finished',
			representedValues: ['Review', 'Done'],
			collapsed: false,
		},
	];
	return config;
}
describe('view-local routing draft', () => {
	it('keeps adds local to the supplied draft and rejects duplicate canonical-local identities atomically', () => {
		const draft = fixture();
		addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '4' });
		const before = JSON.stringify(draft);
		expect(() => addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '9' })).toThrow(
			'duplicate-binding',
		);
		expect(JSON.stringify(draft)).toBe(before);
		addRoutingBinding(draft, { connectionId: 'b', localValue: 'Done', statusId: 'other' });
		expect(draft.jira.statusBindings).toHaveLength(2);
	});
	it('uses scalar identity rather than displayed text for observed choices', () => {
		const draft = fixture();
		draft.columnsByProperty[draft.jira.fields.status][0].representedValues = [0, false, '0'];
		const cards = [
			{ status: 0 },
			{ status: false },
			{ status: '0' },
			{ status: null },
			{ status: ['array'] },
		] as CardSnapshot[];
		expect(routingValues(draft, cards)).toEqual([0, false, '0']);
	});
	it('requires an explicit ID and does not turn a local status name into a Jira status ID', () => {
		const draft = fixture();
		expect(() => addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '' })).toThrow(
			'invalid-binding',
		);
		expect(draft.jira.statusBindings).toEqual([]);
	});
	it('rejects overlapping column memberships', () => {
		const draft = fixture();
		draft.columnsByProperty[draft.jira.fields.status].push({
			id: 'other',
			label: 'Other',
			representedValues: ['Done'],
			collapsed: false,
		});
		expect(routingDraftError(draft)).toBe('duplicate-membership');
	});
	it('validates exact account/column/type rule scopes, allowing one general and one exact-type rule', () => {
		const draft = fixture();
		addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '4' });
		addRoutingRule(draft, { columnId: 'done', connectionId: 'a', statusId: '4' });
		addRoutingRule(draft, { columnId: 'done', connectionId: 'a', issueTypeId: 'bug', transitionId: 'finish' });
		const before = JSON.stringify(draft);
		expect(() =>
			addRoutingRule(draft, { columnId: 'done', connectionId: 'a', statusId: '4', transitionId: 'finish' }),
		).toThrow('duplicate-rule');
		expect(JSON.stringify(draft)).toBe(before);
		expect(routingDraftError(draft)).toBeUndefined();
	});
	it.each([
		{ columnId: 'missing', connectionId: 'a', statusId: '4' },
		{ columnId: 'done', connectionId: 'a' },
		{ columnId: 'done', connectionId: 'a', issueTypeId: '', statusId: '4' },
	])('rejects an invalid rule without publishing it: %o', (rule) => {
		const draft = fixture();
		addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '4' });
		expect(() => addRoutingRule(draft, rule)).toThrow('invalid-rule');
		expect(draft.jira.routing).toEqual([]);
	});
	it('does not accept another account or an out-of-column canonical destination', () => {
		const draft = fixture();
		addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '4' });
		expect(() => addRoutingRule(draft, { columnId: 'done', connectionId: 'b', statusId: '4' })).toThrow(
			'unbound-target',
		);
		expect(() => addRoutingRule(draft, { columnId: 'done', connectionId: 'a', statusId: '9' })).toThrow(
			'unbound-target',
		);
	});
	it('detects invalidation after deleting a binding or changing represented values', () => {
		const draft = fixture();
		addRoutingBinding(draft, { connectionId: 'a', localValue: 'Done', statusId: '4' });
		addRoutingRule(draft, { columnId: 'done', connectionId: 'a', statusId: '4' });
		draft.columnsByProperty[draft.jira.fields.status][0].representedValues = ['Review'];
		expect(routingDraftError(draft)).toBe('unbound-target');
		draft.jira.routing = [];
		expect(routingDraftError(draft)).toBeUndefined();
	});
	it('preserves missing-account IDs and unrelated configuration instead of silently deleting records', () => {
		const draft = fixture();
		const before = structuredClone(draft.presentation);
		addRoutingBinding(draft, { connectionId: 'removed-account', localValue: 'Done', statusId: '4' });
		addRoutingRule(draft, { columnId: 'done', connectionId: 'removed-account', statusId: '4' });
		expect(routingDraftError(draft)).toBeUndefined();
		expect(draft.presentation).toEqual(before);
	});
});
