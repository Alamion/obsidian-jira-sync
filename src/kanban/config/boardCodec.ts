import type {
	BoardConfigV1,
	BoardConfigV2,
	CardLayoutV2,
	ColumnPresentationV2,
	KanbanDefaultsV1,
	KanbanPresentationV2,
} from '../../interfaces/kanban';
import { defaultBoardConfig, isRecord, isScalar, normalizeProperty, parseBoardConfig, scalarId } from '../boardConfig';

export type DecodedBoardConfigV2 =
	| { kind: 'absent'; raw: unknown; config: BoardConfigV2; readOnly: false }
	| {
			kind: 'legacy';
			raw: string;
			config: BoardConfigV2;
			legacy: BoardConfigV1;
			unknownFields: string[];
			readOnly: false;
	  }
	| { kind: 'v2'; raw: string; config: BoardConfigV2; readOnly: false }
	| { kind: 'opaque'; raw: unknown; config: null; readOnly: true; reason: 'invalid-config' | 'future-schema' };

export function emptyBoardConfigV2(): BoardConfigV2 {
	const legacy = defaultBoardConfig();
	return {
		schemaVersion: 2,
		viewId: '',
		mode: 'unconfigured',
		columnsByProperty: {},
		unlistedPolicy: 'column',
		fallbackCollapsed: {},
		presentation: {},
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
}

function adaptLegacy(legacy: BoardConfigV1, order: readonly string[], grouping: string): BoardConfigV2 {
	const config = emptyBoardConfigV2();
	config.mode = 'jira';
	config.filters = legacy.filters;
	config.jira = {
		...config.jira,
		fields: legacy.fields,
		meBindings: legacy.meBindings,
		fieldTargets: legacy.fieldTargets,
	};
	const properties = [...new Set(order.map(normalizeProperty))].filter(
		(property) => property !== legacy.fields.summary && property !== legacy.fields.key,
	);
	const layout: CardLayoutV2 = {
		titleProperty: legacy.fields.summary,
		blocks: [
			{ id: 'legacy-key', kind: 'link', property: legacy.fields.key, showLabel: false, empty: 'omit' },
			{
				id: 'legacy-group',
				kind: 'text',
				property: normalizeProperty(grouping),
				showLabel: false,
				empty: 'indicator',
			},
			...properties.map((property, i) => ({
				id: `legacy-field-${i}`,
				kind: 'text' as const,
				property,
				showLabel: true,
				empty: 'omit' as const,
			})),
		],
	};
	config.presentation = {
		columnWidth: 280,
		cardLayout: layout,
		subtaskMode: legacy.subtaskMode,
		fallbackColors: legacy.fallbackColors ?? {},
	};
	for (const [property, columns] of Object.entries(legacy.columnsByProperty)) {
		config.columnsByProperty[property] = columns.map((column) => ({
			id: column.id,
			representedValues: [column.value],
			label: column.label,
			collapsed: column.collapsed,
		}));
		config.columnPresentation[property] = Object.fromEntries(
			columns.filter((column) => column.color).map((column) => [column.id, { color: column.color }]),
		);
	}
	return config;
}

function ensure(condition: unknown): asserts condition {
	if (!condition) throw new Error('invalid-config');
}
function record(value: unknown, allowed?: readonly string[]): asserts value is Record<string, unknown> {
	ensure(isRecord(value));
	if (allowed) ensure(Object.keys(value).every((key) => allowed.includes(key)));
}
function text(value: unknown): value is string {
	return typeof value === 'string' && !!value.trim();
}
function property(value: unknown): asserts value is string {
	ensure(typeof value === 'string' && normalizeProperty(value) === value);
}
function strings(value: unknown): asserts value is string[] {
	ensure(Array.isArray(value) && value.every((item) => typeof item === 'string'));
}
function identity(value: unknown): void {
	record(value);
	ensure(
		text(value.path) && /\.md$/i.test(value.path) && !value.path.startsWith('/') && !/^[a-z]:/i.test(value.path),
	);
	ensure(!value.path.includes('\\') && Array.from(value.path).every((char) => char.charCodeAt(0) >= 32));
	ensure(!value.path.split('/').some((part) => !part || part === '.' || part === '..'));
	ensure(typeof value.fileCtime === 'number' && Number.isFinite(value.fileCtime) && value.fileCtime >= 0);
}
function width(value: unknown): void {
	ensure(typeof value === 'number' && Number.isFinite(value) && value >= 160 && value <= 640);
}
function color(value: unknown): void {
	ensure(typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value));
}
function validateLayout(value: unknown): void {
	record(value, ['titleProperty', 'blocks', 'rows']);
	if (value.titleProperty !== null) property(value.titleProperty);
	ensure(Array.isArray(value.blocks));
	const ids = new Set<string>();
	for (const block of value.blocks) {
		record(block, [
			'id',
			'kind',
			'property',
			'provider',
			'label',
			'showLabel',
			'visible',
			'horizontal',
			'empty',
			'tagSearch',
			'date',
		]);
		ensure(text(block.id) && !ids.has(block.id));
		ids.add(block.id);
		ensure(
			['auto', 'text', 'link', 'tags', 'date', 'integration'].includes(String(block.kind)) &&
				typeof block.showLabel === 'boolean' &&
				['omit', 'indicator'].includes(String(block.empty)),
		);
		if (block.property !== undefined) property(block.property);
		if (block.kind === 'integration') ensure(['jira-link', 'timekeep'].includes(String(block.provider)));
		else ensure(block.property !== undefined && block.provider === undefined);
		ensure(block.label === undefined || typeof block.label === 'string');
		ensure(block.visible === undefined || typeof block.visible === 'boolean');
		ensure(block.horizontal === undefined || typeof block.horizontal === 'boolean');
		if (block.tagSearch !== undefined) {
			ensure(['auto', 'tags'].includes(String(block.kind)));
			ensure(['none', 'board', 'vault'].includes(String(block.tagSearch)));
		}
		if (block.date !== undefined) {
			ensure(['auto', 'date'].includes(String(block.kind)));
			record(block.date, ['format', 'overdue', 'overduePrefix', 'overdueColor', 'completedProperty']);
			if (block.date.format !== undefined)
				ensure(['iso', 'local', 'relative'].includes(String(block.date.format)));
			ensure(block.date.overdue === undefined || typeof block.date.overdue === 'boolean');
			ensure(block.date.overduePrefix === undefined || typeof block.date.overduePrefix === 'string');
			if (block.date.overdueColor !== undefined) color(block.date.overdueColor);
			if (block.date.completedProperty !== undefined) property(block.date.completedProperty);
		}
	}
	if (value.rows !== undefined) {
		ensure(Array.isArray(value.rows));
		const rows = new Set<string>(),
			placed = new Set<string>();
		for (const row of value.rows) {
			record(row, ['id', 'blockIds']);
			ensure(text(row.id) && !rows.has(row.id));
			rows.add(row.id);
			strings(row.blockIds);
			ensure(row.blockIds.length >= 1 && row.blockIds.length <= 3);
			for (const id of row.blockIds) {
				ensure(ids.has(id) && !placed.has(id));
				placed.add(id);
			}
		}
		ensure(placed.size === ids.size);
	}
}

export function validatePresentationV2(value: unknown): asserts value is Partial<KanbanPresentationV2> {
	record(value, ['columnWidth', 'cardLayout', 'subtaskMode', 'fallbackColors']);
	ensure(Object.values(value).every((setting) => setting !== undefined));
	if (value.columnWidth !== undefined) width(value.columnWidth);
	if (value.cardLayout !== undefined) validateLayout(value.cardLayout);
	if (value.subtaskMode !== undefined) ensure(['nested', 'flat'].includes(String(value.subtaskMode)));
	if (value.fallbackColors !== undefined) {
		record(value.fallbackColors, ['unlisted', 'noValue']);
		for (const candidate of Object.values(value.fallbackColors)) color(candidate);
	}
}

export function validateKanbanDefaultsV1(value: unknown): asserts value is KanbanDefaultsV1 {
	record(value, ['schemaVersion', 'presentation', 'creation']);
	ensure(value.schemaVersion === 1);
	validatePresentationV2(value.presentation);
	if (value.creation !== undefined) validateCreationSettingsV2(value.creation);
}

export function validateCreationSettingsV2(value: unknown): void {
	record(value, ['templatePath', 'folder']);
	for (const [key, path] of Object.entries(value)) {
		ensure(typeof path === 'string' && path.length <= 1024);
		ensure(!path.startsWith('/') && !path.includes('\\') && !/^[a-z]:/i.test(path));
		ensure(Array.from(path).every((char) => char.charCodeAt(0) >= 32));
		ensure(path === '' || !path.split('/').some((part) => !part || part === '.' || part === '..'));
		if (key === 'templatePath') ensure(path === '' || path.endsWith('.md'));
	}
}

export function validateColumnPresentationV2(value: unknown): asserts value is ColumnPresentationV2 {
	record(value, ['width', 'color', 'backgroundColor', 'titleColor']);
	for (const [key, setting] of Object.entries(value)) {
		if (key === 'width') width(setting);
		else color(setting);
	}
}

function validateV2(value: unknown): BoardConfigV2 {
	record(value, [...Object.keys(emptyBoardConfigV2()), 'creation', 'separatedSubtasks', 'showUnboundJiraIndicator']);
	if (value.showUnboundJiraIndicator !== undefined) ensure(typeof value.showUnboundJiraIndicator === 'boolean');
	if (value.creation !== undefined) validateCreationSettingsV2(value.creation);
	ensure(
		value.schemaVersion === 2 &&
			text(value.viewId) &&
			['unconfigured', 'local', 'jira'].includes(String(value.mode)),
	);
	ensure(['column', 'hidden'].includes(String(value.unlistedPolicy)));
	if (value.fallbackCollapsed !== undefined) {
		record(value.fallbackCollapsed, ['unlisted', 'noValue']);
		ensure(Object.values(value.fallbackCollapsed).every((state) => typeof state === 'boolean'));
	}
	record(value.columnsByProperty);
	const columns = new Map<string, Set<string>>();
	for (const [name, list] of Object.entries(value.columnsByProperty)) {
		property(name);
		ensure(Array.isArray(list));
		const ids = new Set<string>(),
			values = new Set<string>();
		for (const column of list) {
			record(column, ['id', 'representedValues', 'label', 'collapsed']);
			ensure(text(column.id) && !column.id.startsWith('__jira_') && !ids.has(column.id));
			ids.add(column.id);
			ensure(
				typeof column.label === 'string' &&
					typeof column.collapsed === 'boolean' &&
					Array.isArray(column.representedValues) &&
					column.representedValues.length > 0,
			);
			for (const scalar of column.representedValues) {
				ensure(isScalar(scalar) && (typeof scalar !== 'string' || !!scalar.trim()));
				const key = scalarId(scalar);
				ensure(!values.has(key));
				values.add(key);
			}
		}
		columns.set(name, ids);
	}
	validatePresentationV2(value.presentation);
	record(value.columnPresentation);
	for (const [name, overrides] of Object.entries(value.columnPresentation)) {
		property(name);
		record(overrides);
		for (const [id, settings] of Object.entries(overrides)) {
			ensure(columns.get(name)?.has(id));
			validateColumnPresentationV2(settings);
		}
	}
	record(value.cardPlacement);
	if (value.separatedSubtasks !== undefined) {
		ensure(Array.isArray(value.separatedSubtasks));
		const seen = new Set<string>();
		for (const edge of value.separatedSubtasks) {
			record(edge, ['child', 'parent']);
			for (const endpoint of [edge.child, edge.parent]) {
				record(endpoint, ['path', 'fileCtime']);
				identity(endpoint);
			}
			const child = edge.child as { path: string },
				parent = edge.parent as { path: string };
			ensure(child.path !== parent.path && !seen.has(child.path));
			seen.add(child.path);
		}
	}
	for (const [name, placement] of Object.entries(value.cardPlacement)) {
		property(name);
		record(placement, ['ordinaryColumns', 'manualOrder']);
		ensure(Array.isArray(placement.ordinaryColumns));
		const assigned = new Set<string>();
		const known = (id: unknown): boolean =>
			typeof id === 'string' &&
			(!!columns.get(name)?.has(id) || ['__jira_unlisted', '__jira_no_value'].includes(id));
		for (const entry of placement.ordinaryColumns) {
			record(entry, ['path', 'fileCtime', 'columnId']);
			identity(entry);
			ensure(typeof entry.path === 'string' && !assigned.has(entry.path) && known(entry.columnId));
			assigned.add(entry.path);
		}
		record(placement.manualOrder);
		const ordered = new Set<string>();
		for (const [id, entries] of Object.entries(placement.manualOrder)) {
			ensure(known(id) && Array.isArray(entries));
			for (const entry of entries) {
				record(entry, ['path', 'fileCtime']);
				identity(entry);
				ensure(typeof entry.path === 'string' && !ordered.has(entry.path));
				ordered.add(entry.path);
			}
		}
	}
	record(value.jira, [
		'fields',
		'connectionBindings',
		'meBindings',
		'fieldTargets',
		'statusBindings',
		'routing',
		'creationInitialStatuses',
	]);
	const jira = value.jira;
	if (jira.creationInitialStatuses !== undefined) {
		ensure(Array.isArray(jira.creationInitialStatuses));
		const seen = new Set<string>();
		for (const policy of jira.creationInitialStatuses) {
			record(policy, ['connectionId', 'projectId', 'issueTypeId', 'statusId']);
			ensure(text(policy.connectionId));
			for (const key of ['projectId', 'issueTypeId', 'statusId'])
				ensure(typeof policy[key] === 'string' && /^\d+$/.test(policy[key] as string));
			const key = JSON.stringify([policy.connectionId, policy.projectId, policy.issueTypeId]);
			ensure(!seen.has(key));
			seen.add(key);
		}
	}
	record(jira.fields, Object.keys(defaultBoardConfig().fields));
	for (const name of Object.keys(defaultBoardConfig().fields)) property(jira.fields[name]);
	ensure(Array.isArray(jira.connectionBindings));
	for (const binding of jira.connectionBindings) {
		record(binding, ['path', 'fileCtime', 'issueKey', 'connectionId']);
		identity(binding);
		ensure(text(binding.issueKey) && /^[A-Z][A-Z0-9_]*-\d+$/.test(binding.issueKey) && text(binding.connectionId));
	}
	ensure(Array.isArray(jira.meBindings) && Array.isArray(jira.fieldTargets));
	for (const binding of jira.meBindings) {
		record(binding, ['connectionId', 'property', 'aliases']);
		ensure(text(binding.connectionId));
		property(binding.property);
		strings(binding.aliases);
	}
	for (const binding of jira.fieldTargets) {
		record(binding, ['connectionId', 'property', 'localValue', 'jiraField', 'jiraValue']);
		ensure(
			text(binding.connectionId) &&
				text(binding.jiraField) &&
				isScalar(binding.localValue) &&
				Object.prototype.hasOwnProperty.call(binding, 'jiraValue'),
		);
		property(binding.property);
	}
	ensure(Array.isArray(jira.statusBindings) && Array.isArray(jira.routing));
	const statusKeys = new Set<string>();
	for (const binding of jira.statusBindings) {
		record(binding, ['connectionId', 'localValue', 'statusId']);
		ensure(text(binding.connectionId) && isScalar(binding.localValue) && text(binding.statusId));
		const key = JSON.stringify([binding.connectionId, scalarId(binding.localValue)]);
		ensure(!statusKeys.has(key));
		statusKeys.add(key);
	}
	const routingKeys = new Set<string>();
	for (const rule of jira.routing) {
		record(rule, ['columnId', 'connectionId', 'issueTypeId', 'statusId', 'transitionId']);
		ensure(
			text(rule.columnId) &&
				text(rule.connectionId) &&
				columns.get(String(jira.fields.status))?.has(rule.columnId),
		);
		for (const key of ['issueTypeId', 'statusId', 'transitionId'])
			ensure(rule[key] === undefined || text(rule[key]));
		ensure(rule.statusId !== undefined || rule.transitionId !== undefined);
		const key = JSON.stringify([rule.columnId, rule.connectionId, rule.issueTypeId ?? null]);
		ensure(!routingKeys.has(key));
		routingKeys.add(key);
	}
	record(value.filters, ['assignee', 'types', 'labels', 'text']);
	record(value.filters.assignee, ['mode', 'values']);
	ensure(
		['any', 'me', 'values'].includes(String(value.filters.assignee.mode)) && typeof value.filters.text === 'string',
	);
	strings(value.filters.assignee.values);
	strings(value.filters.types);
	strings(value.filters.labels);
	return value as unknown as BoardConfigV2;
}

export function decodeBoardConfig(
	raw: unknown,
	options: { nativePropertyOrder?: readonly string[]; nativeGroupingProperty?: string } = {},
): DecodedBoardConfigV2 {
	if (raw === undefined || raw === null)
		return { kind: 'absent', raw, config: emptyBoardConfigV2(), readOnly: false };
	try {
		if (typeof raw !== 'string') throw new Error('invalid-config');
		const value: unknown = JSON.parse(raw);
		if (!isRecord(value)) throw new Error('invalid-config');
		if (value.schemaVersion === 1) {
			const parsed = parseBoardConfig(raw);
			if (parsed.readOnly) throw new Error('invalid-config');
			const known = new Set(Object.keys(defaultBoardConfig()).concat('fallbackColors'));
			return {
				kind: 'legacy',
				raw,
				legacy: parsed.config,
				config: adaptLegacy(
					parsed.config,
					options.nativePropertyOrder ?? [],
					options.nativeGroupingProperty ?? parsed.config.fields.status,
				),
				unknownFields: Object.keys(value).filter((key) => !known.has(key)),
				readOnly: false,
			};
		}
		if (value.schemaVersion === 2) return { kind: 'v2', raw, config: validateV2(value), readOnly: false };
		return {
			kind: 'opaque',
			raw,
			config: null,
			readOnly: true,
			reason:
				typeof value.schemaVersion === 'number' &&
				Number.isInteger(value.schemaVersion) &&
				value.schemaVersion > 2
					? 'future-schema'
					: 'invalid-config',
		};
	} catch {
		return { kind: 'opaque', raw, config: null, readOnly: true, reason: 'invalid-config' };
	}
}

export function encodeBoardConfigV2(config: BoardConfigV2): string {
	const raw = JSON.stringify(config);
	if (decodeBoardConfig(raw).kind !== 'v2') throw new Error('invalid-config');
	return raw;
}
