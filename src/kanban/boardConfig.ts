import { parsePropertyId } from 'obsidian';
import type { BasesPropertyId, BasesViewConfig } from 'obsidian';
import type { BoardConfigV1, ColumnDefinition, Scalar } from '../interfaces/kanban';

export const UNLISTED_ID = '__jira_unlisted';
export const NO_VALUE_ID = '__jira_no_value';
export type ConfigWarning = 'invalid-config' | 'future-schema';
export interface ParsedBoardConfig {
	config: BoardConfigV1;
	readOnly: boolean;
	warning?: ConfigWarning;
}
type ConfigAccess = Pick<BasesViewConfig, 'get' | 'set' | 'getOrder'>;
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function isScalar(value: unknown): value is Scalar {
	return (
		typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
	);
}
export function scalarId(value: Scalar): string {
	return JSON.stringify([typeof value, value]);
}
export function normalizeProperty(value: string): BasesPropertyId {
	if (!value.trim() || /[\r\n]/.test(value)) throw new Error('invalid-config');
	const parsed = parsePropertyId(value.trim() as BasesPropertyId);
	if (!parsed.name || !['note', 'file', 'formula'].includes(parsed.type)) throw new Error('invalid-config');
	return `${parsed.type}.${parsed.name}` as BasesPropertyId;
}
export function defaultBoardConfig(): BoardConfigV1 {
	return {
		schemaVersion: 1,
		fields: {
			key: 'note.key',
			summary: 'note.summary',
			status: 'note.status',
			parent: 'note.parent_key',
			assignee: 'note.assignee',
			type: 'note.issuetype',
			labels: 'note.labels',
		},
		columnsByProperty: {},
		subtaskMode: 'nested',
		filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
		connectionBindings: [],
		meBindings: [],
		fieldTargets: [],
	};
}
function strings(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((v) => typeof v === 'string');
}
function requiredString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}
function color(value: unknown): boolean {
	return value === undefined || (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value));
}

/** Validate the complete saved schema before allowing any board-key mutation. */
function validateConfig(value: unknown): BoardConfigV1 {
	if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.fields) || !isRecord(value.columnsByProperty))
		throw new Error('invalid-config');
	const board = defaultBoardConfig();
	for (const role of Object.keys(board.fields) as Array<keyof BoardConfigV1['fields']>) {
		const property = value.fields[role];
		if (typeof property !== 'string') throw new Error('invalid-config');
		board.fields[role] = normalizeProperty(property);
	}
	for (const [property, columns] of Object.entries(value.columnsByProperty)) {
		const normalized = normalizeProperty(property);
		if (Object.prototype.hasOwnProperty.call(board.columnsByProperty, normalized) || !Array.isArray(columns))
			throw new Error('invalid-config');
		const ids = new Set<string>();
		const values = new Set<string>();
		const definitions: ColumnDefinition[] = [];
		for (const column of columns as unknown[]) {
			if (
				!isRecord(column) ||
				!requiredString(column.id) ||
				column.id.startsWith('__jira_') ||
				ids.has(column.id) ||
				!isScalar(column.value) ||
				(typeof column.value === 'string' && !column.value.trim()) ||
				typeof column.label !== 'string' ||
				typeof column.collapsed !== 'boolean' ||
				column.wipLimit !== null ||
				!color(column.color)
			)
				throw new Error('invalid-config');
			if (values.has(scalarId(column.value))) throw new Error('invalid-config');
			ids.add(column.id);
			values.add(scalarId(column.value));
			definitions.push({
				id: column.id,
				value: column.value,
				label: column.label,
				collapsed: column.collapsed,
				wipLimit: null,
				...(column.color ? { color: String(column.color) } : {}),
			});
		}
		Object.defineProperty(board.columnsByProperty, normalized, {
			value: definitions,
			enumerable: true,
			writable: true,
			configurable: true,
		});
	}
	if (value.subtaskMode !== 'nested' && value.subtaskMode !== 'flat') throw new Error('invalid-config');
	board.subtaskMode = value.subtaskMode;
	const filters = value.filters;
	if (
		!isRecord(filters) ||
		!isRecord(filters.assignee) ||
		!['any', 'me', 'values'].includes(String(filters.assignee.mode)) ||
		!strings(filters.assignee.values) ||
		!strings(filters.types) ||
		!strings(filters.labels) ||
		typeof filters.text !== 'string'
	)
		throw new Error('invalid-config');
	board.filters = {
		assignee: { mode: filters.assignee.mode as 'any' | 'me' | 'values', values: [...filters.assignee.values] },
		types: [...filters.types],
		labels: [...filters.labels],
		text: filters.text,
	};
	if (
		!Array.isArray(value.connectionBindings) ||
		!Array.isArray(value.meBindings) ||
		!Array.isArray(value.fieldTargets)
	)
		throw new Error('invalid-config');
	board.connectionBindings = value.connectionBindings.map((binding: unknown) => {
		if (
			!isRecord(binding) ||
			!requiredString(binding.path) ||
			!requiredString(binding.issueKey) ||
			!requiredString(binding.connectionId)
		)
			throw new Error('invalid-config');
		return { path: binding.path, issueKey: binding.issueKey, connectionId: binding.connectionId };
	});
	board.meBindings = value.meBindings.map((binding: unknown) => {
		if (
			!isRecord(binding) ||
			!requiredString(binding.connectionId) ||
			!requiredString(binding.property) ||
			!strings(binding.aliases)
		)
			throw new Error('invalid-config');
		return {
			connectionId: binding.connectionId,
			property: normalizeProperty(binding.property),
			aliases: [...binding.aliases],
		};
	});
	board.fieldTargets = value.fieldTargets.map((binding: unknown) => {
		if (
			!isRecord(binding) ||
			!requiredString(binding.connectionId) ||
			!requiredString(binding.property) ||
			!isScalar(binding.localValue) ||
			!requiredString(binding.jiraField) ||
			!Object.prototype.hasOwnProperty.call(binding, 'jiraValue')
		)
			throw new Error('invalid-config');
		return {
			connectionId: binding.connectionId,
			property: normalizeProperty(binding.property),
			localValue: binding.localValue,
			jiraField: binding.jiraField,
			jiraValue: binding.jiraValue,
		};
	});
	if (value.fallbackColors !== undefined) {
		if (
			!isRecord(value.fallbackColors) ||
			!color(value.fallbackColors.unlisted) ||
			!color(value.fallbackColors.noValue)
		)
			throw new Error('invalid-config');
		board.fallbackColors = {
			unlisted: value.fallbackColors.unlisted as string | undefined,
			noValue: value.fallbackColors.noValue as string | undefined,
		};
	}
	return board;
}
export function parseBoardConfig(raw: unknown): ParsedBoardConfig {
	if (raw === undefined || raw === null) return { config: defaultBoardConfig(), readOnly: false };
	try {
		if (typeof raw !== 'string') throw new Error('invalid-config');
		const value: unknown = JSON.parse(raw);
		if (isRecord(value) && typeof value.schemaVersion === 'number' && value.schemaVersion !== 1)
			return { config: defaultBoardConfig(), readOnly: true, warning: 'future-schema' };
		return { config: validateConfig(value), readOnly: false };
	} catch {
		return { config: defaultBoardConfig(), readOnly: true, warning: 'invalid-config' };
	}
}
export function getGrouping(
	config: Pick<ConfigAccess, 'get'>,
	board: BoardConfigV1,
): { property: BasesPropertyId; direction: 'ASC' | 'DESC' } {
	const native = (config as { groupBy?: unknown }).groupBy ?? config.get('groupBy');
	if (isRecord(native) && typeof native.property === 'string') {
		try {
			return {
				property: normalizeProperty(native.property),
				direction: native.direction === 'DESC' ? 'DESC' : 'ASC',
			};
		} catch {
			/* Use the mapped status for an unusable native property. */
		}
	}
	return { property: normalizeProperty(board.fields.status), direction: 'ASC' };
}
export function getPropertyOrder(config: Pick<ConfigAccess, 'getOrder'>, board: BoardConfigV1): BasesPropertyId[] {
	return [...new Set(config.getOrder().map(normalizeProperty))].filter(
		(property) => property !== board.fields.key && property !== board.fields.summary,
	);
}
export function patchBoardConfig(
	config: Pick<ConfigAccess, 'get' | 'set'>,
	patch: (board: BoardConfigV1) => void,
): BoardConfigV1 {
	const latest = parseBoardConfig(config.get('jiraKanban'));
	if (latest.readOnly) throw new Error(latest.warning);
	patch(latest.config);
	const validated = validateConfig(latest.config);
	config.set('jiraKanban', JSON.stringify(validated));
	return validated;
}
export function resetLegacyGroupOrder(config: Pick<ConfigAccess, 'get' | 'set'>): boolean {
	// Newer hosts separate native grouping from plugin option data. Reset through
	// the native setter so the next query restores excluded groups, not just data.
	const native = config as {
		groupOrder?: unknown;
		setGroupOrder?: (order: null) => void;
	};
	const nativeOrder = native.groupOrder != null && typeof native.setGroupOrder === 'function';
	const optionOrder = config.get('groupOrder') != null;
	if (nativeOrder) native.setGroupOrder!(null);
	if (optionOrder) config.set('groupOrder', null);
	return nativeOrder || optionOrder;
}

/** Native grouping is stored outside plugin option data on current Bases hosts. */
export function setGrouping(config: Pick<ConfigAccess, 'get' | 'set'>, property: string, board: BoardConfigV1): void {
	const grouping = { ...getGrouping(config, board), property: normalizeProperty(property) };
	const native = config as {
		setGroupBy?: (grouping: { property: BasesPropertyId; direction: 'ASC' | 'DESC' }) => void;
	};
	if (typeof native.setGroupBy !== 'function') throw new Error('native-grouping-unavailable');
	native.setGroupBy(grouping);
}
