import { BooleanValue, ListValue, NullValue, NumberValue, StringValue } from 'obsidian';
import { matchesFieldSearch, type FieldSearch } from './fieldPresentation';
import type { BasesEntry, BasesQueryResult, Value } from 'obsidian';
import type {
	BoardConfigV1,
	BoardConfigV2,
	KanbanPresentationV2,
	HiddenCardSetV2,
	CardSnapshot,
	DisplayValue,
	GroupValue,
	RenderedColumn,
	Scalar,
} from '../interfaces/kanban';
import { NO_VALUE_ID, UNLISTED_ID, normalizeProperty, scalarId } from './boardConfig';
import { jiraOperationConfigV2 } from './config/operationConfig';
import { resolveJiraMembershipV2 } from './config/jiraMembership';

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
export interface BoardModelV2 extends BoardModel {
	hidden: HiddenCardSetV2;
}
/** Project native entries without treating incidental Jira-looking properties as identity. */
export function snapshotResultsV2(
	data: BasesQueryResult,
	config: BoardConfigV2,
	property: string,
	order: string[],
	connectionIds: readonly string[],
	presentation?: KanbanPresentationV2,
): BoardSnapshot {
	const snapshot = snapshotResults(data, jiraOperationConfigV2(config), property, order);
	snapshot.scopedIssues.clear();
	const titleProperty = presentation
		? presentation.cardLayout.titleProperty
		: config.presentation.cardLayout?.titleProperty;
	for (const entry of data.data) {
		const card = snapshot.cards.get(entry.file.path);
		if (!card) continue;
		const membership = resolveJiraMembershipV2(
			config,
			{ path: card.filePath, fileCtime: card.fileCtime, issueKey: card.issueKey },
			connectionIds,
		);
		card.membership = membership;
		card.unboundJiraWarning =
			config.mode === 'jira' &&
			config.showUnboundJiraIndicator !== false &&
			!!card.issueKey &&
			membership.kind !== 'resolved';
		card.issueRef =
			membership.kind === 'resolved'
				? {
						connectionId: membership.binding.connectionId,
						issueKey: membership.binding.issueKey,
						filePath: card.filePath,
					}
				: null;
		card.summary =
			(titleProperty ? displayText(snapshotValue(readValue(entry, titleProperty))).trim() : '') ||
			entry.file.basename;
		card.properties = [...new Set(order.map(normalizeProperty))]
			.filter((id) => id !== titleProperty)
			.map((id) => ({ property: id, value: snapshotValue(readValue(entry, id)) }));
		if (!card.issueRef) delete card.parentKey;
		if (membership.kind === 'unbound' || membership.kind === 'ambiguous')
			card.readOnlyReason = 'note-connection-changed';
		if (card.issueRef) {
			const key = JSON.stringify([card.issueRef.connectionId, card.issueKey]),
				paths = snapshot.scopedIssues.get(key) ?? [];
			if (!paths.includes(card.filePath)) paths.push(card.filePath);
			snapshot.scopedIssues.set(key, paths);
		}
	}
	for (const paths of snapshot.scopedIssues.values())
		if (paths.length > 1)
			for (const path of paths) snapshot.cards.get(path)!.readOnlyReason = 'duplicate-scoped-issue';
	return snapshot;
}

/** Partition omission before parent projection, preserving every eligible note and its canonical value. */
export function buildBoardV2(
	snapshot: BoardSnapshot,
	config: BoardConfigV2,
	presentation?: KanbanPresentationV2,
	fieldSearch?: FieldSearch | null,
): BoardModelV2 {
	const property = snapshot.property,
		definitions = config.columnsByProperty[property] ?? [];
	const byValue = new Map(
		definitions.flatMap((column) => column.representedValues.map((value) => [scalarId(value), column] as const)),
	);
	const byId = new Map(definitions.map((column) => [column.id, column]));
	const placements = config.cardPlacement[property];
	const assignments = new Map((placements?.ordinaryColumns ?? []).map((entry) => [entry.path, entry]));
	const hiddenPaths: string[] = [],
		included = new Map<string, CardSnapshot>();
	const text = config.filters.text.trim().toLowerCase();
	for (const path of snapshot.sourcePaths) {
		const card = snapshot.cards.get(path);
		if (!card) continue;
		if (fieldSearch) {
			const value =
				fieldSearch.property === config.jira.fields.summary
					? card.summary
					: fieldSearch.property === config.jira.fields.key
						? card.issueKey
						: (card.properties.find((item) => item.property === fieldSearch.property)?.value ?? null);
			if (!matchesFieldSearch(value, fieldSearch)) continue;
		}
		if (
			text &&
			![card.issueKey, card.summary, ...card.properties.map(({ value }) => displayText(value))]
				.join('\n')
				.toLowerCase()
				.includes(text)
		)
			continue;
		let value = card.actualGroupValue;
		const assignment = assignments.get(path);
		if (
			config.mode === 'jira' &&
			card.membership?.kind === 'ordinary' &&
			assignment?.fileCtime === card.fileCtime
		) {
			const assigned = byId.get(assignment.columnId);
			if (assigned) value = { kind: 'scalar', value: assigned.representedValues[0] };
			else if (assignment.columnId === NO_VALUE_ID) value = { kind: 'no-value' };
			else if (assignment.columnId === UNLISTED_ID) value = { kind: 'multi-value', values: [] };
		}
		const column = value.kind === 'scalar' ? byValue.get(scalarId(value.value)) : undefined;
		const unlisted = value.kind !== 'no-value' && !column;
		if (unlisted && config.unlistedPolicy === 'hidden') {
			hiddenPaths.push(path);
			continue;
		}
		included.set(path, {
			...card,
			actualGroupValue: column ? { kind: 'scalar', value: column.representedValues[0] } : value,
			displayedChildren: [],
		});
	}
	const legacy = jiraOperationConfigV2(config);
	legacy.columnsByProperty[property] = definitions.map((column) => ({
		id: column.id,
		value: column.representedValues[0],
		label: column.label,
		collapsed: column.collapsed,
		wipLimit: null,
	}));
	legacy.filters = { ...legacy.filters, text: '' };
	legacy.subtaskMode = presentation?.subtaskMode ?? config.presentation.subtaskMode ?? 'nested';
	legacy.fallbackColors = presentation?.fallbackColors ?? config.presentation.fallbackColors;
	const separated = new Map(config.separatedSubtasks?.map((edge) => [edge.child.path, edge]));
	const visible = buildBoard(
		{ ...snapshot, cards: included, sourcePaths: new Set(included.keys()), nativeGroups: [] },
		legacy,
		[],
		snapshot.nativeOrder,
		(child, parent) => {
			const edge = separated.get(child.filePath);
			return (
				!!edge &&
				edge.child.fileCtime === child.fileCtime &&
				edge.parent.path === parent.filePath &&
				edge.parent.fileCtime === parent.fileCtime
			);
		},
	);
	if (config.unlistedPolicy === 'hidden')
		visible.columns = visible.columns.filter((column) => column.id !== UNLISTED_ID);
	const nativeIndex = new Map(snapshot.nativeOrder.map((path, index) => [path, index]));
	for (const column of visible.columns) {
		if (column.kind !== 'configured')
			column.collapsed = config.fallbackCollapsed?.[column.kind === 'unlisted' ? 'unlisted' : 'noValue'] ?? true;
		const ranks = new Map(
			(placements?.manualOrder[column.id] ?? [])
				.filter((entry) => snapshot.cards.get(entry.path)?.fileCtime === entry.fileCtime)
				.map((entry, index) => [entry.path, index]),
		);
		const sort = (paths: string[]): void => {
			paths.sort(
				(a, b) =>
					(ranks.get(a) ?? Infinity) - (ranks.get(b) ?? Infinity) ||
					(nativeIndex.get(a) ?? Infinity) - (nativeIndex.get(b) ?? Infinity),
			);
		};
		sort(column.cardIds);
		const pending = [...column.cardIds];
		for (let index = 0; index < pending.length; index++) {
			const card = visible.cards.get(pending[index])!;
			sort(card.displayedChildren);
			pending.push(...card.displayedChildren);
		}
	}
	for (const [path, card] of visible.cards) card.actualGroupValue = snapshot.cards.get(path)!.actualGroupValue;
	for (const path of hiddenPaths) visible.cards.set(path, { ...snapshot.cards.get(path)!, displayedChildren: [] });
	visible.sourcePaths = new Set(visible.cards.keys());
	return { ...visible, hidden: { paths: hiddenPaths, count: hiddenPaths.length } };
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
	isSeparated?: (child: CardSnapshot, parent: CardSnapshot) => boolean,
): BoardModel {
	// Clone display relations so rebuilding another mode never mutates the query snapshot.
	const cards = new Map<string, CardSnapshot>();
	const text = config.filters.text.trim().toLowerCase();
	for (const path of snapshot.sourcePaths) {
		const source = snapshot.cards.get(path);
		if (!source) continue;
		if (
			text &&
			![source.issueKey, source.summary, ...source.properties.map(({ value }) => displayText(value))]
				.join('\n')
				.toLowerCase()
				.includes(text)
		)
			continue;
		const card = { ...source, displayedChildren: [] as string[] };
		delete card.parentRef;
		delete card.parentWarning;
		delete card.displayedParentPath;
		cards.set(path, card);
	}
	const parents = resolveParents(cards);
	if (config.subtaskMode !== 'flat') {
		for (const [childPath, parentPath] of parents) {
			const child = cards.get(childPath)!;
			if (!isSeparated?.(child, cards.get(parentPath)!)) child.displayedParentPath = parentPath;
		}
	}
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
	const ownColumns = new Map<string, RenderedColumn>();
	for (const path of [...nativeOrder, ...snapshot.sourcePaths]) {
		const card = cards.get(path);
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
		ownColumns.set(path, column);
		if (card.displayedParentPath) cards.get(card.displayedParentPath)!.displayedChildren.push(path);
		else column.cardIds.push(path);
	}
	// Accumulate subtree sizes from leaves without recursion or repeated ancestor walks.
	const sizes = new Map([...cards.keys()].map((path) => [path, 1]));
	const remaining = new Map([...cards].map(([path, card]) => [path, card.displayedChildren.length]));
	const leaves = [...cards.keys()].filter((path) => remaining.get(path) === 0);
	for (let index = 0; index < leaves.length; index++) {
		const path = leaves[index];
		const parent = cards.get(path)!.displayedParentPath;
		if (!parent) continue;
		sizes.set(parent, sizes.get(parent)! + sizes.get(path)!);
		remaining.set(parent, remaining.get(parent)! - 1);
		if (remaining.get(parent) === 0) leaves.push(parent);
	}
	for (const [path, card] of cards) {
		if (card.displayedParentPath) continue;
		const column = ownColumns.get(path)!;
		column.totalCount += sizes.get(path)!;
		column.nestedCount += sizes.get(path)! - 1;
	}
	const scopedIssues = new Map<string, string[]>();
	for (const [identity, paths] of snapshot.scopedIssues) {
		const visible = paths.filter((path) => cards.has(path));
		if (visible.length) scopedIssues.set(identity, visible);
	}
	return { ...snapshot, cards, sourcePaths: new Set(cards.keys()), scopedIssues, columns };
}

/** Resolve post-filter scoped parents and break every cyclic edge in linear time. */
function resolveParents(cards: Map<string, CardSnapshot>): Map<string, string> {
	const scoped = new Map<string, string[]>();
	for (const [path, card] of cards) {
		if (!card.issueRef) continue;
		const identity = JSON.stringify([card.issueRef.connectionId, card.issueKey]);
		const paths = scoped.get(identity) ?? [];
		paths.push(path);
		scoped.set(identity, paths);
	}
	const parents = new Map<string, string>();
	for (const [path, card] of cards) {
		if (!card.parentKey) continue;
		if (!card.issueRef) {
			card.parentWarning = 'unresolved-parent';
			continue;
		}
		const candidates = scoped.get(JSON.stringify([card.issueRef.connectionId, card.parentKey])) ?? [];
		if (candidates.length !== 1) card.parentWarning = candidates.length ? 'ambiguous-parent' : 'missing-parent';
		else if (candidates[0] === path) card.parentWarning = 'self-parent';
		else {
			parents.set(path, candidates[0]);
			card.parentRef = cards.get(candidates[0])!.issueRef!;
		}
	}
	const visited = new Set<string>();
	for (const start of cards.keys()) {
		if (visited.has(start)) continue;
		const chain: string[] = [];
		const positions = new Map<string, number>();
		let path: string | undefined = start;
		while (path !== undefined && !visited.has(path) && !positions.has(path)) {
			positions.set(path, chain.length);
			chain.push(path);
			path = parents.get(path);
		}
		if (path !== undefined && positions.has(path)) {
			for (let index = positions.get(path)!; index < chain.length; index++) {
				const member = chain[index];
				parents.delete(member);
				delete cards.get(member)!.parentRef;
				cards.get(member)!.parentWarning = 'cyclic-parent';
			}
		}
		for (const member of chain) visited.add(member);
	}
	return parents;
}
