import type { JiraIssue } from './index';

export type RelatedSelector =
	| { kind: 'link'; typeName: string; direction: 'inward' | 'outward' }
	| { kind: 'parent' }
	| { kind: 'subtasks' };
export interface RelatedSourceSpec {
	alias: string;
	selector: RelatedSelector;
}
export interface RelatedMappingConfigV1 {
	schemaVersion: 1;
	sources: RelatedSourceSpec[];
}
export type RelatedConfigState =
	| { state: 'legacy' }
	| { state: 'ready'; config: RelatedMappingConfigV1; canonicalSignature: string }
	| { state: 'unavailable'; raw: unknown; reason: 'schema' | 'shape' | 'limit' };
export type RelatedFailureCode =
	| 'invalid-config'
	| 'incomplete-main'
	| 'invalid-relation'
	| 'ambiguous-type'
	| 'ambiguous-selection'
	| 'ambiguous-source'
	| 'unknown-alias'
	| 'identity-mismatch'
	| 'source-unavailable'
	| 'auth-failed'
	| 'http-failed'
	| 'transport-failed'
	| 'deadline'
	| 'source-limit'
	| 'input-limit'
	| 'stale-context';
export interface RelatedContext {
	all(alias?: string): JiraIssue[];
	one(predicate?: (issue: JiraIssue) => boolean): JiraIssue | undefined;
	one(alias: string | undefined, predicate?: (issue: JiraIssue) => boolean): JiraIssue | undefined;
}
export type RelatedFromJira = (
	issue: JiraIssue,
	apiVersion?: '2' | '3',
	data?: Record<string, unknown>,
	related?: RelatedContext,
) => unknown;

// Keep the authored builtin source byte-for-byte unchanged: production provenance
// hashes that file, including type-only declarations. Only metadata is augmented;
// legacy From Jira's public three-argument function type stays untouched.
declare module '../default/obsidianJiraFieldsMapping' {
	interface FieldMapping {
		relatedState?: RelatedConfigState;
	}
}
export interface RelatedSnapshotV1 {
	schemaVersion: 1;
	policyRevision: 'related-read-v1';
	sources: Record<
		string,
		| { state: 'ready'; issues: JiraIssue[]; relationsByKey: Record<string, unknown> }
		| { state: 'failed'; reason: RelatedFailureCode }
	>;
}
