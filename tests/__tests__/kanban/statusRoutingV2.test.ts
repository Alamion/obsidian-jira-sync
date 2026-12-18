import { describe, expect, it } from 'vitest';
import {
	resolveStatusCandidates,
	statusRoutingPermission,
	type StatusRoutingContextV2,
} from '../../../src/kanban/moves/statusRouting';
import { moveReason, routingReason } from '../../../src/kanban/moveMessages';
import type { ColumnDefinitionV2, StatusRoutingRuleV2 } from '../../../src/interfaces/kanban';
import type { TransitionOffer } from '../../../src/kanban/movePermissions';

const column = (): ColumnDefinitionV2 => ({
	id: 'finished',
	label: 'Finished',
	representedValues: ['Review', 'Done'],
	collapsed: false,
});
const context = (): StatusRoutingContextV2 => ({
	connectionId: 'a',
	issueKey: 'EX-1',
	generation: 4,
	issueTypeId: 'bug',
	localValue: { kind: 'scalar', value: 'To Do' },
	statusBindings: [
		{ connectionId: 'a', localValue: 'Review', statusId: '3' },
		{ connectionId: 'a', localValue: 'Done', statusId: '4' },
	],
});
const offer = (statusId = '4', actionId = 'finish'): TransitionOffer => ({
	connectionId: 'a',
	issueKey: 'EX-1',
	generation: 4,
	actionId,
	actionName: `Action ${actionId}`,
	destination: { id: statusId, name: `Status ${statusId}` },
	hasScreen: false,
	fields: {},
});
const rule = (value: Partial<StatusRoutingRuleV2> = {}): StatusRoutingRuleV2 => ({
	columnId: 'finished',
	connectionId: 'a',
	statusId: '4',
	...value,
});
const choice = (value = {}) => ({
	connectionId: 'a',
	issueKey: 'EX-1',
	generation: 4,
	statusId: '4',
	transitionId: 'finish',
	...value,
});

describe('pure aggregated V2 status routing', () => {
	it('preserves missing-binding identity through permission projection and shares draft/move wording', () => {
		const result = resolveStatusCandidates(
			{ ...column(), representedValues: [4] },
			{ ...context(), statusBindings: [] },
			[offer()],
			[],
		);
		expect(statusRoutingPermission('finished', result)).toMatchObject({
			state: 'blocked',
			reason: 'unbound-target',
			actionIds: [],
		});
		expect(routingReason('unbound-target')).toBe(moveReason('unbound-target'));
		expect(moveReason('unbound-target')).not.toBe(moveReason('kanban-operation-failed'));
	});
	it.each(['absent', 'other-account'] as const)(
		'checks destination names when bindings are %s, never the action name',
		(kind) => {
			const ctx = context();
			ctx.statusBindings =
				kind === 'absent' ? [] : ctx.statusBindings.map((binding) => ({ ...binding, connectionId: 'b' }));
			expect(resolveStatusCandidates(column(), ctx, [{ ...offer(), actionName: 'Done' }], [])).toMatchObject({
				state: 'blocked',
				reason: 'transition-unavailable',
			});
			expect(resolveStatusCandidates(column(), ctx, [], [])).toMatchObject({
				state: 'blocked',
				reason: 'transition-unavailable',
			});
			expect(resolveStatusCandidates(column(), context(), [], [])).toMatchObject({
				state: 'blocked',
				reason: 'transition-unavailable',
			});
		},
	);
	it('keeps invalid routing, stale choice and duplicate binding priorities before missing binding feedback', () => {
		const ctx: StatusRoutingContextV2 = { ...context(), statusBindings: [] };
		expect(resolveStatusCandidates(column(), ctx, [], [rule({ statusId: undefined })]).reason).toBe(
			'invalid-field-target',
		);
		expect(resolveStatusCandidates(column(), ctx, [], [], choice({ generation: 1 })).reason).toBe('stale-source');
		ctx.statusBindings = [
			{ connectionId: 'a', localValue: 'Elsewhere', statusId: '7' },
			{ connectionId: 'a', localValue: 'Elsewhere', statusId: '8' },
		];
		expect(resolveStatusCandidates(column(), ctx, [], []).reason).toBe('ambiguous-status');
	});
	it('recognizes canonical remote membership as read-only repair without inventing a transition', () => {
		expect(resolveStatusCandidates(column(), { ...context(), currentStatusId: '4' }, [], [])).toEqual({
			state: 'already-current',
			candidates: [],
		});
	});
	it.each(['unbound', 'wrong-choice', 'different-rule', 'action-only-rule'] as const)(
		'cannot borrow current remote membership for %s',
		(kind) => {
			const ctx = { ...context(), currentStatusId: kind === 'unbound' ? 'unknown' : '4' };
			const rules =
				kind === 'different-rule'
					? [rule({ statusId: '3' })]
					: kind === 'action-only-rule'
						? [rule({ statusId: undefined, transitionId: 'unknown' })]
						: [];
			const selected = kind === 'wrong-choice' ? choice({ statusId: '3' }) : undefined;
			expect(resolveStatusCandidates(column(), ctx, [], rules, selected).state).toBe('blocked');
		},
	);
	it.each(['__jira_unlisted', '__jira_no_value'])('refuses fallback columns as mutation targets: %s', (id) => {
		expect(resolveStatusCandidates({ ...column(), id }, context(), [offer()], [])).toMatchObject({
			state: 'blocked',
			reason: 'invalid-target-column',
		});
	});
	it('blocks when no current transition is offered', () => {
		expect(resolveStatusCandidates(column(), context(), [], [])).toMatchObject({
			state: 'blocked',
			reason: 'transition-unavailable',
		});
	});
	it('ignores stale duplicate action IDs rather than mixing offer generations', () => {
		expect(resolveStatusCandidates(column(), context(), [offer(), { ...offer(), generation: 3 }], []).state).toBe(
			'allowed',
		);
	});
	it('deduplicates constituent local values bound to the same canonical destination', () => {
		const ctx = context();
		ctx.statusBindings = ctx.statusBindings.map((binding) => ({ ...binding, statusId: '4' }));
		expect(resolveStatusCandidates(column(), ctx, [offer()], []).candidates).toHaveLength(1);
	});
	it('returns same-column scalar membership no-op without inspecting offers or routing', () => {
		const ctx = context();
		ctx.localValue = { kind: 'scalar', value: 'Review' };
		const unreadable = new Proxy([] as TransitionOffer[], {
			get: () => {
				throw new Error('must not read offers');
			},
		});
		expect(resolveStatusCandidates(column(), ctx, unreadable, [])).toEqual({ state: 'no-op', candidates: [] });
	});
	it('requires type-sensitive scalar membership, not equal rendered labels', () => {
		const target = { ...column(), representedValues: [0] };
		const ctx = context();
		ctx.localValue = { kind: 'scalar', value: '0' };
		ctx.statusBindings = [{ connectionId: 'a', localValue: 0, statusId: '4' }];
		expect(resolveStatusCandidates(target, ctx, [offer()], []).state).toBe('allowed');
		ctx.localValue = { kind: 'scalar', value: 0 };
		expect(resolveStatusCandidates(target, ctx, [], []).state).toBe('no-op');
	});
	it.each(['no-value', 'multi-value'] as const)('does not interpret %s as scalar no-op', (kind) => {
		const ctx = context();
		ctx.localValue = kind === 'no-value' ? { kind } : { kind, values: ['Done'] };
		expect(resolveStatusCandidates(column(), ctx, [offer()], []).state).toBe('allowed');
	});
	it('returns one canonical current action with the existing Jira names', () => {
		expect(resolveStatusCandidates(column(), context(), [offer()], [])).toEqual({
			state: 'allowed',
			candidates: [
				{ connectionId: 'a', statusId: '4', transitionId: 'finish', label: 'Action finish → Status 4' },
			],
		});
	});
	it('requires choice among different statuses or multiple actions to the same status', () => {
		for (const offers of [
			[offer('3', 'review'), offer()],
			[offer(), offer('4', 'alternate')],
		])
			expect(resolveStatusCandidates(column(), context(), offers, []).state).toBe('choice-required');
	});
	it.each(['connectionId', 'issueKey', 'generation'] as const)('ignores offers for a different %s', (key) => {
		const stale = { ...offer(), [key]: key === 'generation' ? 3 : 'other' };
		expect(resolveStatusCandidates(column(), context(), [stale], [])).toMatchObject({
			state: 'blocked',
			reason: 'transition-unavailable',
			candidates: [],
		});
	});
	it('matches exact destination names in this connection only, without storing inferred bindings', () => {
		const ctx = context();
		ctx.statusBindings = [{ connectionId: 'b', localValue: 'Done', statusId: '99' }];
		const done = { ...offer(), destination: { id: '4', name: 'Done' } };
		expect(resolveStatusCandidates(column(), ctx, [done], [])).toMatchObject({
			state: 'allowed',
			candidates: [{ statusId: '4', transitionId: 'finish' }],
		});
		expect(resolveStatusCandidates(column(), ctx, [{ ...done, connectionId: 'b' }], []).state).toBe('blocked');
		expect(ctx.statusBindings).toEqual([{ connectionId: 'b', localValue: 'Done', statusId: '99' }]);
	});
	it('recognizes a current status without offers but never overrides an explicit ID', () => {
		const ctx = { ...context(), currentStatusId: '88', currentStatusName: 'Review' };
		expect(resolveStatusCandidates(column(), ctx, [], []).state).toBe('blocked');
		expect(resolveStatusCandidates(column(), { ...ctx, statusBindings: [] }, [], []).state).toBe('already-current');
	});
	it('selects one transition by exact name among several values without any bindings', () => {
		const ctx = { ...context(), statusBindings: [] };
		const review = { ...offer(), destination: { id: '3', name: 'Review' } };
		expect(resolveStatusCandidates(column(), ctx, [review], []).state).toBe('allowed');
		expect(
			resolveStatusCandidates(column(), ctx, [{ ...review, destination: { id: '3', name: 'review' } }], []).state,
		).toBe('blocked');
	});
	it('combines exact names and explicit IDs but excludes IDs assigned elsewhere', () => {
		const ctx = context();
		ctx.statusBindings = ctx.statusBindings.slice(1);
		const review = { ...offer('3', 'review'), destination: { id: '3', name: 'Review' } };
		const result = resolveStatusCandidates(column(), ctx, [review, offer()], []);
		expect(result.state).toBe('choice-required');
		expect(result.candidates.map((candidate) => candidate.statusId).sort()).toEqual(['3', '4']);
		ctx.statusBindings = [...ctx.statusBindings, { connectionId: 'a', localValue: 'Elsewhere', statusId: '3' }];
		expect(resolveStatusCandidates(column(), ctx, [review], []).state).toBe('blocked');
	});
	it('blocks indistinguishable actions even when IDs differ', () => {
		expect(
			resolveStatusCandidates(column(), context(), [offer(), { ...offer(), actionId: 'other' }], []).reason,
		).toBe('ambiguous-action');
	});
	it('does not select statuses outside represented membership even through a routing rule', () => {
		expect(resolveStatusCandidates(column(), context(), [offer('9')], [rule({ statusId: '9' })]).state).toBe(
			'blocked',
		);
	});
	it('applies exact issue-type precedence and narrows by both status and transition ID', () => {
		const result = resolveStatusCandidates(
			column(),
			context(),
			[offer('3', 'review'), offer(), offer('4', 'other')],
			[rule({ statusId: '3' }), rule({ issueTypeId: 'bug', statusId: '4', transitionId: 'finish' })],
		);
		expect(result.state).toBe('allowed');
		expect(result.candidates.map((candidate) => candidate.transitionId)).toEqual(['finish']);
	});
	it('does not fall back to a general rule when an exact-type action becomes unavailable', () => {
		expect(
			resolveStatusCandidates(
				column(),
				context(),
				[offer('3', 'review')],
				[rule({ statusId: '3' }), rule({ issueTypeId: 'bug', transitionId: 'finish' })],
			),
		).toMatchObject({ state: 'blocked', reason: 'transition-unavailable' });
	});
	it('ignores rules for other columns, accounts and issue types', () => {
		const result = resolveStatusCandidates(
			column(),
			context(),
			[offer()],
			[
				rule({ columnId: 'elsewhere', statusId: '9' }),
				rule({ connectionId: 'b', statusId: '9' }),
				rule({ issueTypeId: 'story', statusId: '9' }),
			],
		);
		expect(result.state).toBe('allowed');
	});
	it.each([undefined, 'bug'])('rejects duplicate equally scoped routing rules: %s', (issueTypeId) => {
		expect(
			resolveStatusCandidates(
				column(),
				context(),
				[offer()],
				[rule({ issueTypeId }), rule({ issueTypeId, transitionId: 'finish' })],
			),
		).toMatchObject({ state: 'blocked', reason: 'ambiguous-field-target' });
	});
	it('rejects duplicate local binding identities instead of trusting first-match order', () => {
		const ctx = context();
		ctx.statusBindings = [...ctx.statusBindings, { connectionId: 'a', localValue: 'Done', statusId: '9' }];
		expect(resolveStatusCandidates(column(), ctx, [offer()], [])).toMatchObject({
			state: 'blocked',
			reason: 'ambiguous-status',
		});
	});
	it('rejects conflicting duplicate action identities', () => {
		expect(resolveStatusCandidates(column(), context(), [offer(), offer('3')], [])).toMatchObject({
			state: 'blocked',
			reason: 'ambiguous-action',
		});
	});
	it.each([
		{ hasScreen: true, fields: undefined },
		{ hasScreen: true, fields: { resolution: { required: true, name: 'Resolution' } } },
		{ hasScreen: true, fields: { resolution: { name: 'Resolution' } } },
	])('retains existing unknown/required-input guards', (input) => {
		expect(resolveStatusCandidates(column(), context(), [{ ...offer(), ...input }], [rule()]).state).toBe(
			'blocked',
		);
	});
	it('retains safe optional-screen actions and does not let blocked alternatives hide them', () => {
		const blocked = { ...offer('3', 'review'), hasScreen: true, fields: undefined };
		const allowed = { ...offer(), hasScreen: true, fields: { comment: { required: false } } };
		expect(resolveStatusCandidates(column(), context(), [blocked, allowed], []).state).toBe('allowed');
	});
	it('accepts only the explicitly selected current status/action pair', () => {
		const result = resolveStatusCandidates(column(), context(), [offer(), offer('3', 'review')], [], choice());
		expect(result.state).toBe('allowed');
		expect(result.candidates.map((candidate) => candidate.transitionId)).toEqual(['finish']);
	});
	it('does not accept an action ID whose destination changed after choice', () => {
		expect(resolveStatusCandidates(column(), context(), [offer('3', 'finish')], [], choice())).toMatchObject({
			state: 'blocked',
			reason: 'transition-unavailable',
			candidates: [],
		});
	});
	it.each([
		{ generation: 3 },
		{ connectionId: 'b' },
		{ issueKey: 'OTHER-1' },
		{ statusId: '3' },
		{ transitionId: 'gone' },
	])('does not silently substitute after a stale choice: %o', (changed) => {
		const result = resolveStatusCandidates(column(), context(), [offer('4', 'alternative')], [], choice(changed));
		expect(result.state).toBe('blocked');
		expect(result.candidates).toEqual([]);
	});
	it('cancellation returns no action without inspecting offers', () => {
		const unreadable = new Proxy([] as TransitionOffer[], {
			get: () => {
				throw new Error('must not inspect');
			},
		});
		expect(resolveStatusCandidates(column(), context(), unreadable, [], null)).toEqual({
			state: 'cancelled',
			candidates: [],
		});
	});
	it('keeps input arrays and objects unchanged', () => {
		const target = column(),
			ctx = context(),
			offers = [offer(), offer('3', 'review')],
			rules = [rule()];
		const before = JSON.stringify([target, ctx, offers, rules]);
		resolveStatusCandidates(target, ctx, offers, rules);
		expect(JSON.stringify([target, ctx, offers, rules])).toBe(before);
	});
});
