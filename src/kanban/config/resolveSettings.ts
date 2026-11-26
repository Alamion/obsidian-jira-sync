import type {
	BoardConfigV2,
	ColumnPresentationV2,
	KanbanDefaultsV1,
	KanbanPresentationV2,
} from '../../interfaces/kanban';
import { normalizeProperty } from '../boardConfig';
import { validateColumnPresentationV2, validateKanbanDefaultsV1, validatePresentationV2 } from './boardCodec';

export interface ResolvedBoardSettings {
	presentation: KanbanPresentationV2;
	sources: Record<keyof KanbanPresentationV2, 'built-in' | 'global' | 'view'>;
}
/** Resolve display-only data; native order seeds a layout only when both saved layers omit it. */
export function resolveBoardSettings(
	config: BoardConfigV2,
	defaults?: KanbanDefaultsV1,
	options: { nativePropertyOrder?: readonly string[] } = {},
): ResolvedBoardSettings {
	if (defaults !== undefined) validateKanbanDefaultsV1(defaults);
	validatePresentationV2(config.presentation);
	const global = defaults?.presentation ?? {},
		local = config.presentation;
	const properties =
		global.cardLayout === undefined && local.cardLayout === undefined
			? [...new Set((options.nativePropertyOrder ?? []).map(normalizeProperty))]
			: [];
	const builtIn: KanbanPresentationV2 = {
		columnWidth: 280,
		subtaskMode: 'nested',
		fallbackColors: {},
		cardLayout: {
			titleProperty: null,
			blocks: properties.map((property, index) => ({
				id: `native-field-${index}`,
				kind: 'text',
				property,
				showLabel: true,
				empty: 'omit',
			})),
		},
	};
	const presentation: KanbanPresentationV2 = { ...builtIn, ...global, ...local };
	const sources: ResolvedBoardSettings['sources'] = {
		columnWidth: 'built-in',
		cardLayout: 'built-in',
		subtaskMode: 'built-in',
		fallbackColors: 'built-in',
	};
	for (const key of Object.keys(sources) as Array<keyof KanbanPresentationV2>) {
		if (Object.prototype.hasOwnProperty.call(global, key)) sources[key] = 'global';
		if (Object.prototype.hasOwnProperty.call(local, key)) sources[key] = 'view';
	}
	return { presentation: JSON.parse(JSON.stringify(presentation)) as KanbanPresentationV2, sources };
}
export function resolveColumnPresentation(
	config: BoardConfigV2,
	effective: KanbanPresentationV2,
	property: string,
	columnId: string,
): ColumnPresentationV2 & { width: number } {
	const name = normalizeProperty(property);
	if (!config.columnsByProperty[name]?.some((column) => column.id === columnId)) throw new Error('unknown-column');
	validatePresentationV2(effective);
	const overrides = config.columnPresentation[name];
	const column = overrides && Object.prototype.hasOwnProperty.call(overrides, columnId) ? overrides[columnId] : {};
	validateColumnPresentationV2(column);
	return { width: effective.columnWidth, ...column };
}
