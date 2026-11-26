import {
	ConnectionSettingsInterface,
	FieldMappingSettingsInterface,
	GlobalSettingsInterface,
	TimekeepSettingsInterface,
} from '../settings/default';
import type { KanbanStoreV1 } from '../interfaces/kanban';

let fallbackIdSequence = 0;

export function createConnectionId(existingIds: ReadonlySet<string> = new Set()): string {
	for (let attempt = 0; attempt < 8; attempt++) {
		const id = globalThis.crypto?.randomUUID?.();
		if (id && !existingIds.has(id)) return id;
		if (!id) break;
	}
	let id: string;
	do {
		const random = globalThis.crypto?.getRandomValues
			? Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16)).join('-')
			: `${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
		id = `connection-${Date.now().toString(36)}-${(++fallbackIdSequence).toString(36)}-${random}`;
	} while (existingIds.has(id));
	return id;
}

export function isSupportedKanbanStore<T>(store: unknown): store is KanbanStoreV1<T> {
	if (!store || typeof store !== 'object') return false;
	return 'schemaVersion' in store && store.schemaVersion === 1 && 'entries' in store && Array.isArray(store.entries);
}

export function checkMigrateSettings(data: any): { result: any; changed: boolean } {
	if (!data || typeof data !== 'object') return { result: data, changed: false };

	const result = { ...data };
	for (const key of ['connection', 'global', 'fieldMapping', 'timekeep']) {
		if (result[key] && typeof result[key] === 'object') result[key] = { ...result[key] };
	}
	let data_changed = false;

	// Migrate root-level connection fields
	const connectionFields: (keyof ConnectionSettingsInterface)[] = [
		'jiraUrl',
		'apiVersion',
		'authMethod',
		'apiToken',
		'username',
		'email',
		'password',
	];
	for (const field of connectionFields) {
		if (field in result) {
			if (!result.connection) result.connection = {};
			result.connection[field] = result[field];
			delete result[field];
			data_changed = true;
		}
	}

	// Migrate root-level global fields
	const globalFields: (keyof GlobalSettingsInterface)[] = ['issuesFolder', 'templatePath'];
	for (const field of globalFields) {
		if (field in result) {
			if (!result.global) result.global = {};
			result.global[field] = result[field];
			delete result[field];
			data_changed = true;
		}
	}

	// Migrate root-level field mapping fields
	const fieldMappingFields: (keyof FieldMappingSettingsInterface)[] = [
		'fieldMappings',
		'fieldMappingsStrings',
		'enableFieldValidation',
	];
	for (const field of fieldMappingFields) {
		if (field in result) {
			if (!result.fieldMapping) result.fieldMapping = {};
			result.fieldMapping[field] = result[field];
			delete result[field];
			data_changed = true;
		}
	}

	// Migrate root-level timekeep fields
	const timekeepFields: (keyof TimekeepSettingsInterface)[] = [
		'sendComments',
		'statisticsTimeType',
		'maxItemsToShow',
		'customDateRange',
	];
	for (const field of timekeepFields) {
		if (field in result) {
			if (!result.timekeep) result.timekeep = {};
			result.timekeep[field] = result[field];
			delete result[field];
			data_changed = true;
		}
	}

	// Migrate old single connection to new connections array
	if (result.connection && !result.connections) {
		result.connections = [
			{
				...result.connection,
				name: result.connection.name || 'Connection 1',
				jiraUrl: result.connection.jiraUrl || '',
				apiVersion: result.connection.apiVersion || '2',
				authMethod: result.connection.authMethod || 'bearer',
				apiToken: result.connection.apiToken || '',
				username: result.connection.username || '',
				email: result.connection.email || '',
				password: result.connection.password || '',
				jqlPresets: result.connection.jqlPresets || [],
				lastJqlQuery: result.connection.lastJqlQuery || '',
			},
		];
		result.currentConnectionIndex = 0;
		delete result.connection;
		data_changed = true;
	}

	// Ensure all connections have jqlPresets and lastJqlQuery
	if (result.connections && Array.isArray(result.connections)) {
		result.connections = result.connections.map((connection: ConnectionSettingsInterface) => ({ ...connection }));
		const reservedIds = new Set<string>(
			result.connections
				.map((connection: ConnectionSettingsInterface) => connection.connectionId)
				.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0),
		);
		const seenIds = new Set<string>();
		for (const conn of result.connections) {
			if (typeof conn.connectionId !== 'string' || !conn.connectionId.trim() || seenIds.has(conn.connectionId)) {
				conn.connectionId = createConnectionId(reservedIds);
				reservedIds.add(conn.connectionId);
				data_changed = true;
			}
			seenIds.add(conn.connectionId);
			if (!('jqlPresets' in conn)) {
				conn.jqlPresets = [];
				data_changed = true;
			}
			if (!('lastJqlQuery' in conn)) {
				conn.lastJqlQuery = '';
				data_changed = true;
			}
		}
	}
	for (const key of ['pendingKanbanSync', 'outdatedKanbanStatus']) {
		if (result[key] === undefined) {
			result[key] = { schemaVersion: 1, entries: [] };
			data_changed = true;
		}
	}
	for (const [key, value] of Object.entries({
		kanbanDefaults: { schemaVersion: 1, presentation: {} },
		localStageProperties: { schemaVersion: 1, properties: {} },
		kanbanViewBackups: { schemaVersion: 1, entries: [] },
	})) {
		if (!Object.prototype.hasOwnProperty.call(result, key)) {
			result[key] = value;
			data_changed = true;
		}
	}

	if (data_changed) {
		return { result, changed: true };
	}

	return { result, changed: false };
}
