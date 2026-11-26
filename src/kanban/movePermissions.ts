import type { TargetPermission } from '../interfaces/kanban';
import { transitionFields } from './transitionFields';

export interface FieldEditMetadata {
	name?: string;
	required?: boolean;
	schema?: { type?: string; items?: string; system?: string; custom?: string };
	operations?: string[];
	allowedValues?: unknown[];
	clearable?: boolean;
	hasDefaultValue?: boolean;
}

export interface TransitionScope {
	connectionId: string;
	issueKey: string;
	generation: number;
}

export interface TransitionOffer extends TransitionScope {
	actionId: string;
	actionName: string;
	destination: { id: string; name: string; statusCategory?: { id?: number | string; key?: string; name?: string } };
	hasScreen?: boolean;
	fields?: Record<string, FieldEditMetadata>;
}

export type CanonicalUser =
	| { kind: 'cloud'; accountId: string; displayName?: string; active?: boolean }
	| { kind: 'server'; name?: string; key?: string; displayName?: string; active?: boolean };

export function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonempty(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

export function canonicalUser(value: unknown): CanonicalUser | null {
	if (!isRecord(value)) return null;
	const common = {
		displayName: typeof value.displayName === 'string' ? value.displayName : undefined,
		active: typeof value.active === 'boolean' ? value.active : undefined,
	};
	if (nonempty(value.accountId)) return { kind: 'cloud', accountId: value.accountId, ...common };
	if (nonempty(value.name) || nonempty(value.key))
		return {
			kind: 'server',
			name: nonempty(value.name) ? value.name : undefined,
			key: nonempty(value.key) ? value.key : undefined,
			...common,
		};
	return null;
}

export function assigneePayload(user: CanonicalUser): Record<string, string> {
	if (user.kind === 'cloud') return { accountId: user.accountId };
	if (user.name) return { name: user.name };
	if (user.key) return { key: user.key };
	throw new Error('invalid-assignee-identity');
}

/** Evaluate only current offers; the caller must fetch them again after an action choice/drop. */
export function evaluateStatusTarget(
	offers: readonly TransitionOffer[],
	target: { columnId: string; statusId?: string; statusName: string },
	scope: TransitionScope,
	chosenActionId?: string,
	allowInput = false,
): TargetPermission {
	const blocked = (reason: string): TargetPermission => ({
		columnId: target.columnId,
		state: 'blocked',
		reason,
		actionIds: [],
	});
	const current = offers.filter(
		(offer) =>
			offer.connectionId === scope.connectionId &&
			offer.issueKey === scope.issueKey &&
			offer.generation === scope.generation,
	);
	const matches = current.filter((offer) =>
		target.statusId ? offer.destination.id === target.statusId : offer.destination.name === target.statusName,
	);
	if (!matches.length) return blocked('transition-unavailable');
	if (!target.statusId && new Set(matches.map((offer) => offer.destination.id)).size !== 1)
		return blocked('ambiguous-status');
	const reasons: string[] = [];
	const usable = matches.filter((offer) => {
		if (allowInput) {
			try {
				transitionFields(offer);
				return nonempty(offer.actionId);
			} catch (error) {
				reasons.push(error instanceof Error ? error.message : 'unknown-transition-input');
				return false;
			}
		}
		if (!offer.fields && offer.hasScreen !== false) {
			reasons.push('unknown-transition-input');
			return false;
		}
		const required = Object.entries(offer.fields ?? {}).filter(([, metadata]) => metadata.required !== false);
		if (required.length) {
			reasons.push(
				`required-input: ${required
					.map(([field, metadata]) => metadata.name || field)
					.join(', ')
					.slice(0, 240)}`,
			);
			return false;
		}
		return nonempty(offer.actionId);
	});
	const ids = usable.map((offer) => offer.actionId);
	if (new Set(ids).size !== ids.length) return blocked('ambiguous-action');
	if (chosenActionId && !ids.includes(chosenActionId)) return blocked('transition-unavailable');
	if (!ids.length) return blocked(reasons[0] ?? 'transition-unavailable');
	return { columnId: target.columnId, state: 'allowed', actionIds: ids };
}

export function isSupportedMoveField(field: string): boolean {
	return field === 'assignee' || field === 'priority' || /^customfield_\d+$/.test(field);
}

function supportedSchema(field: string, metadata: FieldEditMetadata): boolean {
	const schema = metadata.schema;
	if (!schema) return false;
	if (field === 'assignee') return schema.type === 'user';
	if (field === 'priority') return schema.type === 'priority';
	if (!['string', 'number', 'boolean', 'option'].includes(schema.type ?? '')) return false;
	if (!schema.custom) return true;
	const custom = schema.custom.split(':').pop();
	return ['textfield', 'textarea', 'float', 'select', 'boolean'].includes(custom ?? '');
}

export function evaluateFieldTarget(
	field: string,
	metadata: FieldEditMetadata | undefined,
	value: unknown,
	assignableUsers: readonly CanonicalUser[] = [],
): { state: 'allowed' | 'blocked'; reason?: string } {
	const blocked = (reason: string): { state: 'blocked'; reason: string } => ({ state: 'blocked', reason });
	if (!isSupportedMoveField(field) || !metadata?.operations?.includes('set') || !supportedSchema(field, metadata))
		return blocked('field-read-only');
	if (value === null)
		return metadata.required === false && metadata.clearable !== false
			? { state: 'allowed' }
			: blocked('field-not-clearable');
	let valid: boolean;
	if (field === 'assignee') {
		valid =
			isRecord(value) &&
			Object.keys(value).length === 1 &&
			assignableUsers.filter((user) => {
				if (user.active === false) return false;
				if (user.kind === 'cloud') return value.accountId === user.accountId;
				return (
					(nonempty(user.name) && value.name === user.name) || (nonempty(user.key) && value.key === user.key)
				);
			}).length === 1;
	} else if (metadata.schema?.type === 'option' || field === 'priority') {
		valid =
			isRecord(value) &&
			Object.keys(value).length === 1 &&
			nonempty(value.id) &&
			metadata.allowedValues?.filter(
				(allowed) => isRecord(allowed) && allowed.id === value.id && allowed.disabled !== true,
			).length === 1;
	} else {
		valid =
			typeof value === metadata.schema?.type &&
			(typeof value !== 'number' || Number.isFinite(value)) &&
			(typeof value !== 'string' || value.trim().length > 0);
		if (valid && metadata.allowedValues) valid = metadata.allowedValues.some((allowed) => allowed === value);
	}
	return valid ? { state: 'allowed' } : blocked('invalid-field-target');
}
