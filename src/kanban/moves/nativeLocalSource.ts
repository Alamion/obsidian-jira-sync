import type { BoardConfigV2, GroupValue } from '../../interfaces/kanban';
import { scalarId, getGrouping, isRecord } from '../boardConfig';
import { jiraOperationConfigV2 } from '../config/operationConfig';
import type { SavedBoardOriginV2 } from '../kanbanRuntime';
import { localSourceValue, type LocalSourceValue } from '../../file_operations/localKanbanMove';

export function savedLocalGrouping(origin: SavedBoardOriginV2, config: BoardConfigV2): string | null {
	try {
		const parts: unknown = JSON.parse(origin.sourceRevision);
		if (!Array.isArray(parts) || parts.length !== 2 || !isRecord(parts[1])) return null;
		const view = parts[1];
		return getGrouping({ get: (key) => view[key] }, jiraOperationConfigV2(config)).property;
	} catch {
		return null;
	}
}

/** Native grouping and tagged frontmatter must agree; a lagging cache cannot grant a newer source. */
export function nativeLocalExpected(
	frontmatter: Readonly<Record<string, unknown>>,
	property: string,
	group: GroupValue,
): LocalSourceValue | null {
	try {
		const expected = localSourceValue(frontmatter, property);
		if (group.kind === 'multi-value') return null;
		if (expected.kind === 'scalar')
			return group.kind === 'scalar' && scalarId(group.value) === scalarId(expected.value) ? expected : null;
		return group.kind === 'no-value' ? expected : null;
	} catch {
		return null;
	}
}
