import { BooleanValue, ListValue, NullValue, NumberValue, StringValue } from 'obsidian';
import type { BasesEntry, BasesQueryResult, Value } from 'obsidian';
import type {
	BoardConfigV1,
	CardSnapshot,
	DisplayValue,
	GroupValue,
	RenderedColumn,
	Scalar,
} from '../interfaces/kanban';
import { NO_VALUE_ID, UNLISTED_ID, normalizeProperty, scalarId } from './boardConfig';

export interface NativeGroupSnapshot {
	value: GroupValue;
	paths: string[];
}
export interface BoardSnapshot {
	property: string;
	cards: Map<string, CardSnapshot>;
	sourcePaths: Set<string>;
	scopedIssues: Map<string, string[]>;
	nativeGroups: NativeGroupSnapshot[];
	nativeOrder: string[];
}
export interface BoardModel extends BoardSnapshot {
	columns: RenderedColumn[];
}

export function snapshotValue(value: Value | null | undefined): DisplayValue {
	if (value == null || value instanceof NullValue) return null;
	if (value instanceof ListValue)
		return Array.from({ length: value.length() }, (_, i) => snapshotValue(value.get(i)));
	if (value instanceof NumberValue) {
		const number = Number(value.toString());
		return Number.isFinite(number) ? number : value.toString();
	}
	if (value instanceof BooleanValue) return value.toString() === 'true';
	return value.toString();
}
export function groupValue(value: Value | null | undefined): GroupValue {
	const primitive = snapshotValue(value);
	if (primitive === null || (typeof primitive === 'string' && !primitive.trim())) return { kind: 'no-value' };
	if (Array.isArray(primitive)) {
		const values: Scalar[] = [];
		const collect = (item: DisplayValue): void => {
			if (Array.isArray(item)) item.forEach(collect);
			else if (item !== null) values.push(item);
		};
		primitive.forEach(collect);
		return { kind: 'multi-value', values };
	}
	if (!(value instanceof StringValue || value instanceof NumberValue || value instanceof BooleanValue))
		return { kind: 'multi-value', values: [primitive] };
	return { kind: 'scalar', value: primitive };
}
export function displayText(value: DisplayValue): string {
	return Array.isArray(value)
		? value.map(displayText).filter(Boolean).join(', ')
		: value === null
			? ''
			: String(value);
}
export function groupLabel(value: GroupValue): string {
	return value.kind === 'scalar'
		? String(value.value)
		: value.kind === 'multi-value'
			? value.values.map(String).join(', ')
			: '';
}
function readValue(entry: BasesEntry, property: string): Value | null {
	try {
		return entry.getValue(normalizeProperty(property));
	} catch {
		return null;
	}
}

/** Copy a single native query generation to primitives and exact file identities. */
export function snapshotResults(
	data: BasesQueryResult,
	config: BoardConfigV1,
	property: string,
	order: string[],
): BoardSnapshot {
	const cards = new Map<string, CardSnapshot>();
	const scopedIssues = new Map<string, string[]>();
	const bindings = new Map<string, BoardConfigV1['connectionBindings']>();
	for (const binding of config.connectionBindings) {
		const bucket = bindings.get(binding.path) ?? [];
		bucket.push(binding);
		bindings.set(binding.path, bucket);
	}
	for (const entry of data.data) {
		const filePath = entry.file.path;
		if (cards.has(filePath)) continue;
		const issueKey = displayText(snapshotValue(readValue(entry, config.fields.key))).trim();
		const matches = (bindings.get(filePath) ?? []).filter((binding) => binding.issueKey === issueKey);
		const connectionIds = new Set(matches.map((binding) => binding.connectionId));
		const issueRef =
			issueKey && connectionIds.size === 1 ? { connectionId: matches[0].connectionId, issueKey, filePath } : null;
		const parent = displayText(snapshotValue(readValue(entry, config.fields.parent))).trim();
		cards.set(filePath, {
			cardId: filePath,
			file: entry.file,
			filePath,
			fileCtime: entry.file.stat.ctime,
			issueKey,
			summary: displayText(snapshotValue(readValue(entry, config.fields.summary))).trim() || entry.file.basename,
			issueRef,
			actualGroupValue: groupValue(readValue(entry, property)),
			status: snapshotValue(readValue(entry, config.fields.status)),
			properties: [...new Set(order.map(normalizeProperty))]
				.filter((id) => id !== config.fields.key && id !== config.fields.summary)
				.map((id) => ({ property: id, value: snapshotValue(readValue(entry, id)) })),
			...(parent && parent !== 'null' && parent !== 'undefined' ? { parentKey: parent } : {}),
			displayedChildren: [],
			pending: null,
		});
		if (issueRef) {
			const identity = JSON.stringify([issueRef.connectionId, issueKey]);
			const paths = scopedIssues.get(identity) ?? [];
			paths.push(filePath);
			scopedIssues.set(identity, paths);
		}
	}
	return {
		property: normalizeProperty(property),
		cards,
		sourcePaths: new Set(cards.keys()),
		scopedIssues,
		nativeOrder: [...cards.keys()],
		nativeGroups: data.groupedData.map((group) => ({
			value: groupValue(group.hasKey() ? group.key : null),
			paths: group.entries.map((entry) => entry.file.path).filter((path) => cards.has(path)),
		})),
	};
}

/** Merge native groups without allowing incomplete or repeated groups to lose a source path. */
export function buildBoard(
	snapshot: BoardSnapshot,
	config: BoardConfigV1,
	nativeGroups: NativeGroupSnapshot[] = snapshot.nativeGroups,
	nativeOrder: string[] = snapshot.nativeOrder,
): BoardModel {
	const definitions = config.columnsByProperty[snapshot.property] ?? [];
	const columns: RenderedColumn[] = definitions.map((definition, order) => ({
		...definition,
		kind: 'configured',
		order,
		cardIds: [],
		nestedCount: 0,
		totalCount: 0,
		permission: { columnId: definition.id, state: 'blocked', reason: 'read-only', actionIds: [] },
	}));
	for (const [id, kind, color] of [
		[UNLISTED_ID, 'unlisted', config.fallbackColors?.unlisted],
		[NO_VALUE_ID, 'no-value', config.fallbackColors?.noValue],
	] as const) {
		columns.push({
			id,
			kind,
			label: kind,
			order: columns.length,
			color,
			cardIds: [],
			nestedCount: 0,
			totalCount: 0,
			collapsed: false,
			permission: { columnId: id, state: 'blocked', reason: 'read-only', actionIds: [] },
		});
	}
	const byValue = new Map(columns.filter((c) => c.kind === 'configured').map((c) => [scalarId(c.value!), c]));
	const groupsByPath = new Map<string, GroupValue[]>();
	for (const group of nativeGroups) {
		for (const path of group.paths) {
			const values = groupsByPath.get(path) ?? [];
			values.push(group.value);
			groupsByPath.set(path, values);
		}
	}
	const seen = new Set<string>();
	for (const path of [...nativeOrder, ...snapshot.sourcePaths]) {
		const card = snapshot.cards.get(path);
		if (!card || seen.has(path)) continue;
		seen.add(path);
		let value = card.actualGroupValue;
		const native = groupsByPath.get(path) ?? [];
		// An ungrouped native result has no key; use the actual field for coverage.
		if (value.kind !== 'multi-value' && native.some((group) => group.kind !== 'no-value')) {
			const identities = new Set(
				native.map((group) => (group.kind === 'scalar' ? scalarId(group.value) : group.kind)),
			);
			value = identities.size === 1 ? native[0] : { kind: 'multi-value', values: [] };
		}
		const column =
			value.kind === 'no-value'
				? columns[columns.length - 1]
				: value.kind === 'scalar'
					? (byValue.get(scalarId(value.value)) ?? columns[columns.length - 2])
					: columns[columns.length - 2];
		column.cardIds.push(path);
		column.totalCount++;
	}
	return { ...snapshot, columns };
}
