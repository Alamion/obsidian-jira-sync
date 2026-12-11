import { normalizeMappingSource, validateMappingSyntax } from '../../../tools/mappingSource';
import { previewPolicy, previewPolicyRevision } from './policy';
import { previewHelperRevision } from './embedded';
import type { PreviewRequest, PreviewRun, PreviewResult } from './protocol';

type Prepared = { status: 'prepared'; request: PreviewRequest } | PreviewResult;

/** Only own plain JSON data is copied. No getter, toJSON method, App or connection object is transferred. */
export function preparePreviewRun(run: PreviewRun, requestId: string): Prepared {
	const unsupported: PreviewResult = { status: 'unsupported-input', diagnostic: 'input-limit-or-type' };
	const encoder = new TextEncoder();
	if (typeof run.source !== 'string' || encoder.encode(run.source).length > previewPolicy.sourceBytes)
		return unsupported;
	if (!['fromJira', 'toJira'].includes(run.direction) || !['2', '3'].includes(run.apiVersion)) return unsupported;
	let nodes = 0,
		bytes = 0;
	const seen = new Set<object>();
	const copy = (value: unknown, depth: number): unknown => {
		if (++nodes > previewPolicy.inputNodes || depth > previewPolicy.inputDepth) throw new Error();
		if (value === undefined || value === null || typeof value === 'boolean') return value;
		if (typeof value === 'string' || typeof value === 'number') {
			if (typeof value === 'number' && !Number.isFinite(value)) throw new Error();
			bytes += encoder.encode(JSON.stringify(value)).length;
			if (bytes > previewPolicy.inputBytes) throw new Error();
			return value;
		}
		if (typeof value !== 'object' || seen.has(value)) throw new Error();
		const array = Array.isArray(value);
		const prototype = Object.getPrototypeOf(value);
		if (prototype !== null && prototype !== Object.prototype && !(array && prototype === Array.prototype))
			throw new Error();
		seen.add(value);
		const entries: [string, unknown][] = [];
		for (const key of Object.keys(value)) {
			const descriptor = Object.getOwnPropertyDescriptor(value, key);
			if (!descriptor || !('value' in descriptor)) throw new Error();
			bytes += encoder.encode(JSON.stringify(key)).length + 4;
			if (bytes > previewPolicy.inputBytes || (array && key !== String(entries.length))) throw new Error();
			entries.push([key, copy(descriptor.value, depth + 1)]);
		}
		seen.delete(value);
		if (array && entries.length !== value.length) throw new Error();
		return array ? entries.map(([, item]) => item) : Object.fromEntries(entries);
	};
	try {
		const selected =
			run.direction === 'fromJira'
				? { issue: run.issue, data_source: run.dataSource ?? {}, api_version: run.apiVersion }
				: { value: run.value, api_version: run.apiVersion, data_source: run.dataSource ?? {} };
		const input = copy(selected, 0) as Record<string, unknown>;
		if (encoder.encode(JSON.stringify(input)).length > previewPolicy.inputBytes) return unsupported;
		if (!validateMappingSyntax(run.source, run.direction).isValid)
			return { status: 'expression-error', diagnostic: 'invalid-mapping-syntax' };
		const { sessionId, generation, expressionRevision, sourceRevision } = run.intent;
		if (
			!sessionId ||
			sessionId.length > 128 ||
			![generation, expressionRevision, sourceRevision].every((v) => Number.isSafeInteger(v) && v >= 0)
		)
			return unsupported;
		return {
			status: 'prepared',
			request: {
				requestId,
				normalizedSource: normalizeMappingSource(run.source, run.direction).body,
				direction: run.direction,
				input,
				intent: {
					sessionId,
					generation,
					expressionRevision,
					sourceRevision,
					policyRevision: previewPolicyRevision,
					helperRevision: previewHelperRevision,
				},
			},
		};
	} catch {
		return unsupported;
	}
}
