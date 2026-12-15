import { normalizeMappingSource, validateMappingSyntax } from '../../../tools/mappingSource';
import { previewPolicy, previewPolicyRevision } from './policy';
import { previewHelperRevision } from './embedded';
import type { PreviewRequest, PreviewRun, PreviewResult } from './protocol';
import { copyMappingInput } from '../../../tools/mappingInput';
import { validRelatedSnapshot } from '../../../tools/relatedMappingContext';

type Prepared = { status: 'prepared'; request: PreviewRequest } | PreviewResult;

/** Only own plain JSON data is copied. No getter, toJSON method, App or connection object is transferred. */
export function preparePreviewRun(run: PreviewRun, requestId: string): Prepared {
	const unsupported: PreviewResult = { status: 'unsupported-input', diagnostic: 'input-limit-or-type' };
	const encoder = new TextEncoder();
	if (typeof run.source !== 'string' || encoder.encode(run.source).length > previewPolicy.sourceBytes)
		return unsupported;
	if (!['fromJira', 'toJira'].includes(run.direction) || !['2', '3'].includes(run.apiVersion)) return unsupported;
	try {
		const selected =
			run.direction === 'fromJira'
				? {
						issue: run.issue,
						data_source: run.dataSource ?? {},
						api_version: run.apiVersion,
						...(run.related ? { related: run.related } : {}),
					}
				: { value: run.value, api_version: run.apiVersion, data_source: run.dataSource ?? {} };
		const input = copyMappingInput(selected, previewPolicy) as Record<string, unknown>;
		if (input.related !== undefined && !validRelatedSnapshot(input.related)) return unsupported;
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
