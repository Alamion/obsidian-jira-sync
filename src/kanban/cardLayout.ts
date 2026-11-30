import type { CardLayoutBlockV2, CardLayoutV2, DisplayValue } from '../interfaces/kanban';
import { validatePresentationV2 } from './config/boardCodec';

export interface ProjectedLayoutCell {
	block: CardLayoutBlockV2;
	value: DisplayValue;
	empty: boolean;
}
export interface ProjectedCardLayout {
	title: string;
	rows: Array<{ id: string; cells: ProjectedLayoutCell[] }>;
}
export const MAX_LAYOUT_ROW_CELLS = 3;
export const MAX_LAYOUT_EDITOR_ROWS = 8;
export const layoutText = (value: DisplayValue): string =>
	Array.isArray(value) ? value.map(layoutText).filter(Boolean).join(', ') : value === null ? '' : String(value);
const hasValue = (value: DisplayValue): boolean =>
	Array.isArray(value) ? value.some(hasValue) : value !== null && (typeof value !== 'string' || !!value.trim());
export function layoutRows(layout: CardLayoutV2): NonNullable<CardLayoutV2['rows']> {
	return layout.rows ?? layout.blocks.map((block, index) => ({ id: `block-row-${index}`, blockIds: [block.id] }));
}
export function projectCardLayout(
	layout: CardLayoutV2,
	values: ReadonlyMap<string, DisplayValue>,
	basename: string,
): ProjectedCardLayout {
	validatePresentationV2({ cardLayout: layout });
	const blocks = new Map(layout.blocks.map((block) => [block.id, block]));
	return {
		title: (layout.titleProperty ? layoutText(values.get(layout.titleProperty) ?? null).trim() : '') || basename,
		rows: layoutRows(layout)
			.map((row) => ({
				id: row.id,
				cells: row.blockIds.flatMap((id) => {
					const block = blocks.get(id)!;
					if (block.visible === false) return [];
					const value = block.property ? (values.get(block.property) ?? null) : null,
						empty = !hasValue(value);
					if (empty && block.empty === 'omit' && block.kind !== 'integration') return [];
					return [{ block: { ...block }, value, empty }];
				}),
			}))
			.filter((row) => row.cells.length),
	};
}
export function moveLayoutBlock(
	layout: CardLayoutV2,
	blockId: string,
	rowId: string | null,
	before: string | null = null,
): CardLayoutV2 {
	validatePresentationV2({ cardLayout: layout });
	if (!layout.blocks.some((block) => block.id === blockId)) throw new Error('layout-target-changed');
	const next = JSON.parse(JSON.stringify(layout)) as CardLayoutV2;
	next.rows = layoutRows(next).map((row) => ({ ...row, blockIds: [...row.blockIds] }));
	let target = next.rows.find((row) => row.id === rowId);
	if (rowId !== null && !target) throw new Error('layout-target-changed');
	if (before === blockId) return next;
	if (before !== null && !target?.blockIds.includes(before)) throw new Error('layout-target-changed');
	if (!target) {
		if (next.rows.length >= MAX_LAYOUT_EDITOR_ROWS) throw new Error('layout-row-limit');
		let index = 1;
		while (next.rows.some((row) => row.id === `row-${index}`)) index++;
		target = { id: `row-${index}`, blockIds: [] };
		next.rows.push(target);
	}
	for (const row of next.rows) row.blockIds = row.blockIds.filter((id) => id !== blockId);
	if (target.blockIds.length >= MAX_LAYOUT_ROW_CELLS) throw new Error('layout-row-full');
	target.blockIds.splice(before === null ? target.blockIds.length : target.blockIds.indexOf(before), 0, blockId);
	next.rows = next.rows.filter((row) => row.blockIds.length);
	validatePresentationV2({ cardLayout: next });
	return next;
}
export function toggleLayoutBlock(layout: CardLayoutV2, blockId: string, visible: boolean): CardLayoutV2 {
	const next = JSON.parse(JSON.stringify(layout)) as CardLayoutV2;
	const block = next.blocks.find((block) => block.id === blockId);
	if (!block) throw new Error('layout-target-changed');
	block.visible = visible;
	return next;
}
export function removeLayoutBlock(layout: CardLayoutV2, blockId: string): CardLayoutV2 {
	return {
		...layout,
		blocks: layout.blocks.filter((block) => block.id !== blockId).map((block) => ({ ...block })),
		rows: layoutRows(layout)
			.map((row) => ({ ...row, blockIds: row.blockIds.filter((id) => id !== blockId) }))
			.filter((row) => row.blockIds.length),
	};
}
