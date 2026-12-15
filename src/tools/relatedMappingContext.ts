import type { RelatedContext, RelatedFailureCode, RelatedSnapshotV1 } from '../interfaces/relatedIssueMapping';
import type { JiraIssue } from '../interfaces';

export class RelatedMappingFailure extends Error {
	constructor(readonly code: RelatedFailureCode) {
		super(code);
	}
}
export interface RelatedTrace {
	consumedAliases: string[];
	consideredKeys: string[];
	selectedKeys: string[];
	failure?: RelatedFailureCode;
}
export const relatedFailureCodes: readonly RelatedFailureCode[] = [
	'invalid-config',
	'incomplete-main',
	'invalid-relation',
	'ambiguous-type',
	'ambiguous-selection',
	'ambiguous-source',
	'unknown-alias',
	'identity-mismatch',
	'source-unavailable',
	'auth-failed',
	'http-failed',
	'transport-failed',
	'deadline',
	'source-limit',
	'input-limit',
	'stale-context',
];
export function validRelatedTrace(value: unknown): value is RelatedTrace {
	if (!value || typeof value !== 'object') return false;
	const trace = value as RelatedTrace;
	return (
		(trace.failure === undefined || relatedFailureCodes.includes(trace.failure)) &&
		[trace.consumedAliases, trace.consideredKeys, trace.selectedKeys].every(
			(values, i) =>
				Array.isArray(values) &&
				values.length <= (i === 0 ? 4 : 20) &&
				values.every((v) => typeof v === 'string' && v.length <= 128),
		)
	);
}
export function validRelatedSnapshot(value: unknown): value is RelatedSnapshotV1 {
	if (!value || typeof value !== 'object') return false;
	const snapshot = value as RelatedSnapshotV1;
	if (
		snapshot.schemaVersion !== 1 ||
		snapshot.policyRevision !== 'related-read-v1' ||
		!snapshot.sources ||
		typeof snapshot.sources !== 'object' ||
		Array.isArray(snapshot.sources)
	)
		return false;
	const entries = Object.entries(snapshot.sources);
	const uniqueKeys = new Set<string>();
	return (
		entries.length <= 4 &&
		entries.every(([alias, source]) => {
			if (
				!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(alias) ||
				['constructor', 'prototype', '__proto__'].includes(alias) ||
				!source ||
				typeof source !== 'object'
			)
				return false;
			if (source.state === 'failed') return relatedFailureCodes.includes(source.reason);
			return (
				source.state === 'ready' &&
				Array.isArray(source.issues) &&
				source.issues.length <= 20 &&
				source.issues.every((issue) => {
					if (
						!issue ||
						typeof issue !== 'object' ||
						typeof issue.key !== 'string' ||
						!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(issue.key) ||
						!issue.fields ||
						typeof issue.fields !== 'object'
					)
						return false;
					uniqueKeys.add(issue.key);
					return uniqueKeys.size <= 20;
				}) &&
				!!source.relationsByKey &&
				typeof source.relationsByKey === 'object'
			);
		})
	);
}

/** Pure guest-compatible accessors. Each call returns detached data, never a host or network handle. */
export function createRelatedEvaluation(snapshot: RelatedSnapshotV1) {
	const consumedAliases = new Set<string>(),
		consideredKeys = new Set<string>(),
		selectedKeys = new Set<string>();
	let failure: RelatedFailureCode | undefined;
	const fail = (code: RelatedFailureCode): never => {
		failure ??= code;
		throw new RelatedMappingFailure(code);
	};
	const context: RelatedContext = {
		all(alias) {
			if (alias === undefined) {
				const aliases = Object.keys(snapshot.sources);
				if (aliases.length === 0) return fail('source-unavailable');
				if (aliases.length !== 1) return fail('ambiguous-source');
				alias = aliases[0];
			}
			if (typeof alias !== 'string' || !Object.prototype.hasOwnProperty.call(snapshot.sources, alias))
				return fail('unknown-alias');
			consumedAliases.add(alias);
			const source = snapshot.sources[alias];
			if (source.state === 'failed') return fail(source.reason);
			source.issues.forEach((issue) => consideredKeys.add(issue.key));
			return JSON.parse(JSON.stringify(source.issues));
		},
		one(aliasOrPredicate?: string | ((issue: JiraIssue) => boolean), predicate?: (issue: JiraIssue) => boolean) {
			const alias = typeof aliasOrPredicate === 'function' ? undefined : aliasOrPredicate;
			const select = typeof aliasOrPredicate === 'function' ? aliasOrPredicate : predicate;
			const issues = context.all(alias);
			const matches = select ? issues.filter(select) : issues;
			if (matches.length > 1) return fail('ambiguous-selection');
			if (!matches.length) return undefined;
			selectedKeys.add(matches[0].key);
			return matches[0];
		},
	};
	return {
		context,
		trace: (): RelatedTrace => ({
			consumedAliases: [...consumedAliases],
			consideredKeys: [...consideredKeys],
			selectedKeys: [...selectedKeys],
			...(failure ? { failure } : {}),
		}),
		assertComplete() {
			if (failure) throw new RelatedMappingFailure(failure);
		},
	};
}
