import type {
	ColumnDefinitionV2,
	GroupValue,
	StatusBindingV2,
	StatusRoutingCandidateV2,
	StatusRoutingRuleV2,
	TargetPermission,
} from '../../interfaces/kanban';
import { NO_VALUE_ID, UNLISTED_ID } from '../boardConfig';
import { evaluateStatusTarget, type TransitionOffer, type TransitionScope } from '../movePermissions';
import { transitionFields, transitionInitialValues } from '../transitionFields';

export interface StatusRoutingContextV2 extends TransitionScope {
	issueTypeId?: string;
	localValue: GroupValue;
	statusBindings: readonly StatusBindingV2[];
	/** Canonical current remote membership can authorize read-only repair, never a transition. */
	currentStatusId?: string;
	currentFields?: Record<string, unknown>;
	apiVersion?: string;
}
export interface StatusRoutingChoiceV2 extends TransitionScope {
	statusId: string;
	transitionId: string;
}
export interface StatusRoutingResolutionV2 {
	state: 'allowed' | 'choice-required' | 'blocked' | 'no-op' | 'cancelled' | 'already-current';
	candidates: StatusRoutingCandidateV2[];
	reason?: string;
}

/** Resolve only explicit canonical membership and current offers; this result never authorizes dispatch. */
export function resolveStatusCandidates(
	column: ColumnDefinitionV2,
	context: StatusRoutingContextV2,
	freshOffers: readonly TransitionOffer[],
	routingRules: readonly StatusRoutingRuleV2[],
	choice?: StatusRoutingChoiceV2 | null,
): StatusRoutingResolutionV2 {
	const blocked = (reason: string): StatusRoutingResolutionV2 => ({ state: 'blocked', reason, candidates: [] });
	if (choice === null) return { state: 'cancelled', candidates: [] };
	const local = context.localValue;
	if (local.kind === 'scalar' && column.representedValues.some((value) => value === local.value))
		return { state: 'no-op', candidates: [] };
	if ([NO_VALUE_ID, UNLISTED_ID].includes(column.id)) return blocked('invalid-target-column');
	if (
		choice &&
		(choice.connectionId !== context.connectionId ||
			choice.issueKey !== context.issueKey ||
			choice.generation !== context.generation)
	)
		return blocked('stale-source');

	const statuses = new Set<string>();
	const values = new Set<string>();
	for (const binding of context.statusBindings) {
		if (binding.connectionId !== context.connectionId) continue;
		const key = JSON.stringify(binding.localValue);
		if (values.has(key)) return blocked('ambiguous-status');
		values.add(key);
		if (column.representedValues.some((value) => value === binding.localValue)) statuses.add(binding.statusId);
	}
	const scopedRules = routingRules.filter(
		(rule) => rule.columnId === column.id && rule.connectionId === context.connectionId,
	);
	const ruleScopes = new Set<string | undefined>();
	for (const rule of scopedRules) {
		if (ruleScopes.has(rule.issueTypeId)) return blocked('ambiguous-field-target');
		ruleScopes.add(rule.issueTypeId);
		if (rule.statusId === undefined && rule.transitionId === undefined) return blocked('invalid-field-target');
	}
	const exact =
		context.issueTypeId === undefined ? [] : scopedRules.filter((rule) => rule.issueTypeId === context.issueTypeId);
	const rule = (exact.length ? exact : scopedRules.filter((rule) => rule.issueTypeId === undefined))[0];
	if (
		context.currentStatusId &&
		statuses.has(context.currentStatusId) &&
		(!choice || choice.statusId === context.currentStatusId) &&
		(!rule?.statusId || rule.statusId === context.currentStatusId) &&
		(!rule?.transitionId || !!rule.statusId || (!!choice && choice.transitionId === rule.transitionId)) &&
		(!choice || !rule?.transitionId || choice.transitionId === rule.transitionId)
	)
		return { state: 'already-current', candidates: [] };
	const current = freshOffers.filter(
		(offer) =>
			offer.connectionId === context.connectionId &&
			offer.issueKey === context.issueKey &&
			offer.generation === context.generation,
	);
	if (new Set(current.map((offer) => offer.actionId)).size !== current.length) return blocked('ambiguous-action');
	if (!statuses.size) return blocked('unbound-target');
	const offers = current.filter(
		(offer) =>
			statuses.has(offer.destination.id) &&
			(!rule ||
				((rule.statusId === undefined || rule.statusId === offer.destination.id) &&
					(rule.transitionId === undefined || rule.transitionId === offer.actionId))),
	);
	const candidates: StatusRoutingCandidateV2[] = [];
	let reason = 'transition-unavailable';
	for (const statusId of new Set(offers.map((offer) => offer.destination.id))) {
		const permission = evaluateStatusTarget(
			offers,
			{ columnId: column.id, statusId, statusName: '' },
			context,
			undefined,
			true,
		);
		if (permission.state !== 'allowed') {
			reason = permission.reason ?? reason;
			continue;
		}
		for (const offer of offers.filter(
			(offer) => offer.destination.id === statusId && permission.actionIds.includes(offer.actionId),
		)) {
			const fields = transitionFields(offer);
			candidates.push({
				connectionId: context.connectionId,
				statusId,
				transitionId: offer.actionId,
				label: `${offer.destination.name} — ${offer.actionName}`,
				...(fields.length
					? {
							inputFields: fields,
							...(context.currentFields
								? {
										inputValues: transitionInitialValues(
											fields,
											context.currentFields,
											context.apiVersion ?? '2',
										),
									}
								: {}),
						}
					: {}),
			});
		}
	}
	if (choice) {
		const selected = candidates.filter(
			(candidate) => candidate.statusId === choice.statusId && candidate.transitionId === choice.transitionId,
		);
		return selected.length === 1 ? { state: 'allowed', candidates: selected } : blocked('transition-unavailable');
	}
	if (!candidates.length) return blocked(reason);
	return { state: candidates.length === 1 ? 'allowed' : 'choice-required', candidates };
}

/** Preserve the existing blocked-choice UI contract; only a singleton offer authorizes selection. */
export function statusRoutingPermission(columnId: string, resolution: StatusRoutingResolutionV2): TargetPermission {
	if (resolution.state === 'no-op' || resolution.state === 'already-current')
		return { columnId, state: 'allowed', actionIds: [] };
	return {
		columnId,
		state: resolution.state === 'allowed' ? 'allowed' : 'blocked',
		actionIds: resolution.candidates.map((candidate) => candidate.transitionId),
		candidates: resolution.candidates,
		reason: resolution.state === 'choice-required' ? 'action-choice-required' : resolution.reason,
	};
}
