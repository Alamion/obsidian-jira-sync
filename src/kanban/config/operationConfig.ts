import type { BoardConfigV1, BoardConfigV2 } from '../../interfaces/kanban';
import { defaultBoardConfig } from '../boardConfig';

/** Narrow compatibility projection only; callers must separately validate V2 exact-note membership. */
export function jiraOperationConfigV2(config: BoardConfigV2): BoardConfigV1 {
	const legacy = defaultBoardConfig();
	legacy.fields = { ...config.jira.fields };
	legacy.filters = structuredClone(config.filters);
	legacy.subtaskMode = config.presentation.subtaskMode ?? 'nested';
	legacy.connectionBindings = config.jira.connectionBindings.map(({ path, issueKey, connectionId }) => ({
		path,
		issueKey,
		connectionId,
	}));
	legacy.meBindings = structuredClone(config.jira.meBindings);
	legacy.fieldTargets = structuredClone(config.jira.fieldTargets);
	legacy.columnsByProperty = Object.fromEntries(
		Object.entries(config.columnsByProperty).map(([property, columns]) => [
			property,
			columns
				.filter((column) => column.representedValues.length === 1)
				.map((column) => ({
					id: column.id,
					value: column.representedValues[0],
					label: column.label,
					collapsed: column.collapsed,
					wipLimit: null,
				})),
		]),
	);
	return legacy;
}

export function boardRevisionsV2(config: BoardConfigV2): {
	operational: string;
	presentation: string;
	placement: string;
} {
	const {
		presentation,
		columnPresentation,
		cardPlacement,
		separatedSubtasks,
		columnsByProperty,
		fallbackCollapsed,
		...operational
	} = config;
	return {
		operational: JSON.stringify({
			...operational,
			columnsByProperty: Object.fromEntries(
				Object.entries(columnsByProperty).map(([property, columns]) => [
					property,
					columns.map(({ id, representedValues }) => ({ id, representedValues })),
				]),
			),
		}),
		presentation: JSON.stringify({
			fallbackCollapsed,
			presentation,
			columnPresentation,
			columnsByProperty: Object.fromEntries(
				Object.entries(columnsByProperty).map(([property, columns]) => [
					property,
					columns.map(({ id, label, collapsed }) => ({ id, label, collapsed })),
				]),
			),
		}),
		placement: JSON.stringify([cardPlacement, separatedSubtasks ?? []]),
	};
}
