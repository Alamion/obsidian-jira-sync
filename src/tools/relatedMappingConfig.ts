import type { RelatedConfigState, RelatedSourceSpec } from '../interfaces/relatedIssueMapping';

export const relatedPolicy = Object.freeze({
	revision: 'related-read-v1' as const,
	sources: 4,
	issues: 20,
	relations: 100,
	physicalReads: 2,
	deadlineMs: 20000,
});
const object = (value: unknown): value is Record<string, unknown> =>
	!!value &&
	typeof value === 'object' &&
	!Array.isArray(value) &&
	(Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const keys = (value: Record<string, unknown>, expected: string[]) =>
	Object.keys(value).length === expected.length &&
	expected.every((k) => Object.prototype.hasOwnProperty.call(value, k));
export const validRelatedAlias = (alias: unknown): alias is string =>
	typeof alias === 'string' &&
	/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(alias) &&
	!['constructor', 'prototype', '__proto__'].includes(alias);

export function relatedConfigState(raw?: unknown): RelatedConfigState {
	if (raw === undefined) return { state: 'legacy' };
	const fail = (reason: 'schema' | 'shape' | 'limit' = 'shape'): RelatedConfigState => ({
		state: 'unavailable',
		raw,
		reason,
	});
	if (!object(raw) || raw.schemaVersion !== 1) return fail('schema');
	if (!keys(raw, ['schemaVersion', 'sources']) || !Array.isArray(raw.sources)) return fail();
	if (!raw.sources.length || raw.sources.length > relatedPolicy.sources) return fail('limit');
	const aliases = new Set<string>(),
		sources: RelatedSourceSpec[] = [];
	for (const source of raw.sources) {
		if (!object(source) || !keys(source, ['alias', 'selector'])) return fail();
		const { alias, selector } = source;
		if (!validRelatedAlias(alias) || aliases.has(alias)) return fail();
		aliases.add(alias);
		if (!object(selector)) return fail();
		if (selector.kind === 'link') {
			if (
				!keys(selector, ['kind', 'typeName', 'direction']) ||
				typeof selector.typeName !== 'string' ||
				!selector.typeName.trim() ||
				selector.typeName.length > 128 ||
				(selector.direction !== 'inward' && selector.direction !== 'outward')
			)
				return fail();
			sources.push({
				alias,
				selector: { kind: 'link', typeName: selector.typeName, direction: selector.direction },
			});
		} else if ((selector.kind === 'parent' || selector.kind === 'subtasks') && keys(selector, ['kind'])) {
			sources.push({ alias, selector: { kind: selector.kind } });
		} else return fail();
	}
	const config = { schemaVersion: 1 as const, sources };
	return { state: 'ready', config, canonicalSignature: JSON.stringify(config) };
}
