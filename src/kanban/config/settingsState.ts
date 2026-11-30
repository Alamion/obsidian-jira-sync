import type { KanbanDefaultsV1, LocalStageRegistryStateV2 } from '../../interfaces/kanban';
import { isRecord, normalizeProperty } from '../boardConfig';
import { validateKanbanDefaultsV1 } from './boardCodec';

export type PersistedState<T> = { kind: 'ready'; value: T } | { kind: 'unavailable'; raw: unknown; reason: string };
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const ownKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
	Object.keys(value).every((key) => keys.includes(key));
const text = (value: unknown): value is string =>
	typeof value === 'string' && !!value.trim() && Array.from(value).every((char) => char.charCodeAt(0) >= 32);
export function validBasePath(value: unknown): value is string {
	return (
		text(value) &&
		value.endsWith('.base') &&
		!value.startsWith('/') &&
		!/^[a-z]:/i.test(value) &&
		!value.includes('\\') &&
		value.split('/').every((part) => !!part && part !== '.' && part !== '..')
	);
}
export function readKanbanDefaults(raw: unknown, present: boolean): PersistedState<KanbanDefaultsV1> {
	if (!present) return { kind: 'ready', value: { schemaVersion: 1, presentation: {} } };
	try {
		validateKanbanDefaultsV1(raw);
		return { kind: 'ready', value: copy(raw) };
	} catch {
		return { kind: 'unavailable', raw, reason: 'unsupported-kanban-defaults' };
	}
}
export function readLocalStageRegistry(raw: unknown, present: boolean): LocalStageRegistryStateV2 {
	if (!present) return { kind: 'ready', registry: { schemaVersion: 1, properties: {} } };
	try {
		if (
			!isRecord(raw) ||
			!ownKeys(raw, ['schemaVersion', 'properties']) ||
			raw.schemaVersion !== 1 ||
			!isRecord(raw.properties)
		)
			throw new Error();
		for (const [property, owners] of Object.entries(raw.properties)) {
			if (
				normalizeProperty(property) !== property ||
				!property.startsWith('note.') ||
				['__proto__', 'constructor', 'prototype'].includes(property.slice(5)) ||
				!Array.isArray(owners) ||
				!owners.length
			)
				throw new Error();
			const ids = new Set<string>();
			for (const owner of owners) {
				if (
					!isRecord(owner) ||
					!ownKeys(owner, ['basePath', 'viewId']) ||
					!validBasePath(owner.basePath) ||
					!text(owner.viewId)
				)
					throw new Error();
				const id = JSON.stringify([owner.basePath, owner.viewId]);
				if (ids.has(id)) throw new Error();
				ids.add(id);
			}
		}
		return {
			kind: 'ready',
			registry: copy(raw) as unknown as Extract<LocalStageRegistryStateV2, { kind: 'ready' }>['registry'],
		};
	} catch {
		return { kind: 'unavailable', raw, reason: 'local-stage-registry-unavailable' };
	}
}
