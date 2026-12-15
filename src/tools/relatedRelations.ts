import type { RelatedSelector } from '../interfaces/relatedIssueMapping';
import { RelatedMappingFailure } from './relatedMappingContext';

const record = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object' && !Array.isArray(value);

/** Discover only immediate relations in a proven full main response; never follow URLs or recurse. */
export function discoverRelatedRelations(fields: Record<string, unknown>, selector: RelatedSelector) {
	const ids = new Map<string, string | undefined>();
	const relationsByKey: Record<string, unknown[]> = Object.create(null);
	const add = (value: unknown, relation: Record<string, unknown>) => {
		if (
			!record(value) ||
			typeof value.key !== 'string' ||
			!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(value.key) ||
			(value.id !== undefined && (typeof value.id !== 'string' || !value.id))
		)
			throw new RelatedMappingFailure('invalid-relation');
		const id = value.id as string | undefined;
		if (ids.get(value.key) && id && ids.get(value.key) !== id) throw new RelatedMappingFailure('identity-mismatch');
		ids.set(value.key, ids.get(value.key) ?? id);
		(relationsByKey[value.key] ??= []).push(relation);
	};
	if (selector.kind === 'parent') {
		if (fields.parent != null) add(fields.parent, { kind: 'parent' });
	} else if (selector.kind === 'subtasks') {
		if (!Array.isArray(fields.subtasks)) throw new RelatedMappingFailure('incomplete-main');
		for (const child of fields.subtasks) add(child, { kind: 'subtasks' });
	} else {
		if (!Array.isArray(fields.issuelinks)) throw new RelatedMappingFailure('incomplete-main');
		const typeIds = new Set<string>();
		for (const link of fields.issuelinks) {
			if (
				!record(link) ||
				!record(link.type) ||
				typeof link.type.name !== 'string' ||
				typeof link.type.id !== 'string' ||
				!link.type.id
			)
				throw new RelatedMappingFailure('invalid-relation');
			if (link.type.name !== selector.typeName) continue;
			typeIds.add(link.type.id);
			const target = link[selector.direction === 'outward' ? 'outwardIssue' : 'inwardIssue'];
			if (target === undefined) continue;
			add(target, {
				kind: 'link',
				direction: selector.direction,
				typeName: selector.typeName,
				typeId: link.type.id,
				...(typeof link.id === 'string' ? { relationId: link.id } : {}),
			});
		}
		if (typeIds.size > 1) throw new RelatedMappingFailure('ambiguous-type');
	}
	return {
		keys: [...ids.keys()].sort(),
		ids,
		relationsByKey,
	};
}

/** Raw relation records count once per kind, even when several configured sources use that kind. */
export function relatedRelationCount(fields: Record<string, unknown>, kind: RelatedSelector['kind']): number {
	if (kind === 'parent') return fields.parent == null ? 0 : 1;
	const rows = fields[kind === 'link' ? 'issuelinks' : 'subtasks'];
	return Array.isArray(rows) ? rows.length : 0;
}
