import type {
	BoardConfigV2,
	CardSnapshot,
	Scalar,
	StatusBindingV2,
	StatusRoutingRuleV2,
} from '../../interfaces/kanban';
import { isScalar, scalarId } from '../boardConfig';

export interface RoutingMetadataV2 {
	connectionId: string;
	path: string;
	issueKey: string;
	statuses: Array<{ id: string; name: string }>;
	issueType?: { id: string; name: string };
	transitions: Array<{ id: string; name: string; statusId: string }>;
}
export type RoutingDraftProblem =
	| 'invalid-binding'
	| 'duplicate-binding'
	| 'duplicate-membership'
	| 'invalid-rule'
	| 'duplicate-rule'
	| 'unbound-target';
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

function bindingError(draft: BoardConfigV2): RoutingDraftProblem | undefined {
	const keys = new Set<string>();
	for (const binding of draft.jira.statusBindings) {
		if (!text(binding.connectionId) || !text(binding.statusId) || !isScalar(binding.localValue))
			return 'invalid-binding';
		const key = JSON.stringify([binding.connectionId, scalarId(binding.localValue)]);
		if (keys.has(key)) return 'duplicate-binding';
		keys.add(key);
	}
}

/** Validate operational draft references without assigning a view identity or granting permissions. */
export function routingDraftError(draft: BoardConfigV2): RoutingDraftProblem | undefined {
	const error = bindingError(draft);
	if (error) return error;
	const columns = draft.columnsByProperty[draft.jira.fields.status] ?? [];
	const memberships = new Set<string>();
	for (const column of columns)
		for (const value of column.representedValues) {
			const key = scalarId(value);
			if (memberships.has(key)) return 'duplicate-membership';
			memberships.add(key);
		}
	const scopes = new Set<string>();
	for (const rule of draft.jira.routing) {
		const column = columns.find((column) => column.id === rule.columnId);
		if (
			!column ||
			!text(rule.connectionId) ||
			(rule.statusId === undefined && rule.transitionId === undefined) ||
			[rule.statusId, rule.transitionId, rule.issueTypeId].some((value) => value !== undefined && !text(value))
		)
			return 'invalid-rule';
		const key = JSON.stringify([rule.columnId, rule.connectionId, rule.issueTypeId ?? null]);
		if (scopes.has(key)) return 'duplicate-rule';
		scopes.add(key);
		const statuses = draft.jira.statusBindings.filter(
			(binding) =>
				binding.connectionId === rule.connectionId &&
				column.representedValues.some((value) => scalarId(value) === scalarId(binding.localValue)),
		);
		if (
			!statuses.length ||
			(rule.statusId !== undefined && !statuses.some((binding) => binding.statusId === rule.statusId))
		)
			return 'unbound-target';
	}
}

export function addRoutingBinding(draft: BoardConfigV2, binding: StatusBindingV2): void {
	const next = { ...draft, jira: { ...draft.jira, statusBindings: [...draft.jira.statusBindings, { ...binding }] } };
	const error = bindingError(next);
	if (error) throw new Error(error);
	draft.jira.statusBindings = next.jira.statusBindings;
}
export function addRoutingRule(draft: BoardConfigV2, rule: StatusRoutingRuleV2): void {
	const next = { ...draft, jira: { ...draft.jira, routing: [...draft.jira.routing, { ...rule }] } };
	const error = routingDraftError(next);
	if (error) throw new Error(error);
	draft.jira.routing = next.jira.routing;
}
export function routingValues(draft: BoardConfigV2, cards: readonly CardSnapshot[]): Scalar[] {
	const values = new Map<string, Scalar>();
	for (const value of [
		...(draft.columnsByProperty[draft.jira.fields.status] ?? []).flatMap((column) => column.representedValues),
		...cards.map((card) => card.status),
		...draft.jira.statusBindings.map((binding) => binding.localValue),
	])
		if (isScalar(value)) values.set(scalarId(value), value);
	return [...values.values()];
}
