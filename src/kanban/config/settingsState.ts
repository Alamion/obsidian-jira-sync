import type { KanbanDefaultsV1, LocalStageRegistryStateV2 } from '../../interfaces/kanban';
import { isRecord, normalizeProperty } from '../boardConfig';
import { decodeBoardConfig, validateKanbanDefaultsV1 } from './boardCodec';

export interface MigrationBackupV1 {
	basePath: string;
	viewName: string;
	sourceDigest: string;
	raw: string;
	createdAt: number;
}
export interface MigrationBackupStoreV1 {
	schemaVersion: 1;
	entries: MigrationBackupV1[];
}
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
export function sourceConfigDigest(raw: string): string {
	let hash = 2166136261;
	for (let index = 0; index < raw.length; index++) hash = Math.imul(hash ^ raw.charCodeAt(index), 16777619);
	return `v1-${(hash >>> 0).toString(16)}`;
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
export function readMigrationBackups(raw: unknown, present: boolean): PersistedState<MigrationBackupStoreV1> {
	if (!present) return { kind: 'ready', value: { schemaVersion: 1, entries: [] } };
	try {
		if (
			!isRecord(raw) ||
			!ownKeys(raw, ['schemaVersion', 'entries']) ||
			raw.schemaVersion !== 1 ||
			!Array.isArray(raw.entries)
		)
			throw new Error();
		const ids = new Set<string>();
		for (const entry of raw.entries) {
			if (
				!isRecord(entry) ||
				!ownKeys(entry, ['basePath', 'viewName', 'sourceDigest', 'raw', 'createdAt']) ||
				!validBasePath(entry.basePath) ||
				!text(entry.viewName) ||
				typeof entry.raw !== 'string' ||
				decodeBoardConfig(entry.raw).kind !== 'legacy' ||
				entry.sourceDigest !== sourceConfigDigest(entry.raw) ||
				typeof entry.createdAt !== 'number' ||
				!Number.isFinite(entry.createdAt) ||
				entry.createdAt < 0
			)
				throw new Error();
			// Digest is diagnostic, not an identity/security boundary; compare exact raw bytes as well.
			const id = JSON.stringify([entry.basePath, entry.viewName, entry.raw]);
			if (ids.has(id)) throw new Error();
			ids.add(id);
		}
		return { kind: 'ready', value: copy(raw) as unknown as MigrationBackupStoreV1 };
	} catch {
		return { kind: 'unavailable', raw, reason: 'unsupported-kanban-backups' };
	}
}
