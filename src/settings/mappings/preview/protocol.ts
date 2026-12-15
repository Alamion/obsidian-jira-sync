import { previewPolicy } from './policy';
import type { MappingDirection } from '../../../tools/mappingSource';
import type { RelatedFailureCode, RelatedSnapshotV1 } from '../../../interfaces/relatedIssueMapping';
import type { RelatedTrace } from '../../../tools/relatedMappingContext';

export interface PreviewIntent {
	sessionId: string;
	generation: number;
	expressionRevision: number;
	sourceRevision: number;
}
export interface PreviewCorrelation extends PreviewIntent {
	policyRevision: string;
	helperRevision: string;
}
export interface PreviewRun {
	source: string;
	direction: MappingDirection;
	apiVersion: '2' | '3';
	issue?: unknown;
	dataSource?: unknown;
	value?: unknown;
	related?: RelatedSnapshotV1;
	intent: PreviewIntent;
}
export interface PreviewRequest {
	requestId: string;
	intent: PreviewCorrelation;
	normalizedSource: string;
	direction: MappingDirection;
	input: Record<string, unknown>;
}
export type TaggedValue =
	| { kind: 'undefined' }
	| { kind: 'null' }
	| { kind: 'string'; value: string }
	| { kind: 'number'; value: number }
	| { kind: 'boolean'; value: boolean }
	| { kind: 'array' | 'object'; value: [string, TaggedValue][] };
export type PreviewStatus =
	| 'success'
	| 'expression-error'
	| 'related-error'
	| 'timeout'
	| 'memory-limit'
	| 'output-limit'
	| 'unsupported-input'
	| 'unsupported-output'
	| 'cancelled'
	| 'unavailable';
export interface PreviewResult {
	status: PreviewStatus;
	intent?: PreviewCorrelation;
	output?: TaggedValue;
	diagnostic?: string;
	elapsedMs?: number;
	relatedFailure?: RelatedFailureCode;
	trace?: RelatedTrace;
}

export function validTaggedValue(value: unknown): value is TaggedValue {
	let nodes = 0;
	const seen = new Set<object>();
	const visit = (item: unknown, depth: number): boolean => {
		if (
			!item ||
			typeof item !== 'object' ||
			seen.has(item) ||
			++nodes > previewPolicy.outputNodes ||
			depth > previewPolicy.outputDepth
		)
			return false;
		seen.add(item);
		const tag = item as Record<string, unknown>;
		switch (tag.kind) {
			case 'undefined':
			case 'null':
				return true;
			case 'string':
				return typeof tag.value === 'string';
			case 'number':
				return typeof tag.value === 'number' && Number.isFinite(tag.value);
			case 'boolean':
				return typeof tag.value === 'boolean';
			case 'object':
			case 'array':
				return (
					Array.isArray(tag.value) &&
					tag.value.length <= previewPolicy.outputNodes &&
					tag.value.every(
						(entry: unknown, i: number) =>
							Array.isArray(entry) &&
							entry.length === 2 &&
							typeof entry[0] === 'string' &&
							(tag.kind !== 'array' || entry[0] === String(i)) &&
							visit(entry[1], depth + 1),
					)
				);
			default:
				return false;
		}
	};
	if (!visit(value, 0)) return false;
	try {
		return new TextEncoder().encode(JSON.stringify(value)).length <= previewPolicy.outputBytes;
	} catch {
		return false;
	}
}

/** Render the bounded tagged value without dropping nested undefined or allocating sparse arrays. */
export function formatPreviewValue(tag: TaggedValue): string {
	if (tag.kind === 'undefined') return 'undefined';
	if (tag.kind === 'null') return 'null';
	if (tag.kind === 'array') return `[${tag.value.map(([, value]) => formatPreviewValue(value)).join(', ')}]`;
	if (tag.kind === 'object')
		return `{${tag.value.map(([key, value]) => `${JSON.stringify(key)}: ${formatPreviewValue(value)}`).join(', ')}}`;
	return JSON.stringify(tag.value);
}

/** Main and temporary previews share bounded diagnostic/trace wording. */
export function formatPreviewResult(response: PreviewResult, t: (key: string) => string): string {
	let text =
		response.status === 'success' && response.output
			? formatPreviewValue(response.output)
			: `${t(response.status)}${response.diagnostic ? `\n${response.diagnostic}` : ''}`;
	if (response.trace) {
		text += `\n${t('related_trace')}: ${response.trace.consideredKeys.join(', ')}`;
		if (response.relatedFailure)
			text += `\n${t(
				['ambiguous-selection', 'ambiguous-source', 'ambiguous-type', 'unknown-alias'].includes(
					response.relatedFailure,
				)
					? `related_${response.relatedFailure}`
					: 'related_failed',
			)}`;
	}
	return text;
}
