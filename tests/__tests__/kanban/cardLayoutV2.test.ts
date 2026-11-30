import { describe, expect, it } from 'vitest';
import type { CardLayoutV2 } from '../../../src/interfaces/kanban';
import {
	moveLayoutBlock,
	projectCardLayout,
	toggleLayoutBlock,
	removeLayoutBlock,
} from '../../../src/kanban/cardLayout';

function layout(): CardLayoutV2 {
	return {
		titleProperty: 'formula.title',
		blocks: ['assignee', 'status', 'priority', 'labels'].map((id) => ({
			id,
			kind: 'text',
			property: `note.${id}`,
			showLabel: true,
			empty: 'omit',
		})),
		rows: [
			{ id: 'people', blockIds: ['assignee', 'status'] },
			{ id: 'other', blockIds: ['priority', 'labels'] },
		],
	};
}
describe('native V2 card layout projection and draft operations', () => {
	it('reads per-note formula titles and preserves zero/false with independently hidden cells', () => {
		const source = layout();
		source.blocks[0].visible = false;
		const result = projectCardLayout(
			source,
			new Map([
				['formula.title', 'Current formula'],
				['note.status', false],
				['note.priority', 0],
				['note.labels', null],
			]),
			'note',
		);
		expect(result.title).toBe('Current formula');
		expect(result.rows.map((row) => row.cells.map((cell) => cell.block.id))).toEqual([['status'], ['priority']]);
		expect(result.rows[0].cells[0].value).toBe(false);
		expect(result.rows[1].cells[0].value).toBe(0);
		expect(source.rows![0].blockIds).toEqual(['assignee', 'status']);
	});
	it('falls back to basename on null/empty title and retains explicit empty indicators', () => {
		const source = layout();
		source.blocks[0].empty = 'indicator';
		expect(projectCardLayout(source, new Map(), 'Fallback').title).toBe('Fallback');
		const result = projectCardLayout(source, new Map([['formula.title', '  ']]), 'Fallback');
		expect(result.rows[0].cells[0]).toMatchObject({ empty: true, block: { id: 'assignee' } });
		expect(result.rows).toHaveLength(1);
	});
	it('adapts legacy ordered blocks to separate rows without changing saved config', () => {
		const source = layout();
		delete source.rows;
		const before = JSON.stringify(source);
		expect(
			projectCardLayout(source, new Map(source.blocks.map((block) => [block.property!, block.id])), 'note').rows,
		).toHaveLength(4);
		expect(JSON.stringify(source)).toBe(before);
	});
	it('moves by stable row/anchor identity, keeps hidden positions and rejects a fourth cell atomically', () => {
		const source = layout(),
			before = JSON.stringify(source);
		const moved = moveLayoutBlock(source, 'priority', 'people', 'status');
		expect(moved.rows![0].blockIds).toEqual(['assignee', 'priority', 'status']);
		expect(() => moveLayoutBlock(moved, 'labels', 'people')).toThrow('layout-row-full');
		expect(() => moveLayoutBlock(source, 'priority', 'people', 'missing')).toThrow('layout-target-changed');
		expect(JSON.stringify(source)).toBe(before);
		const hidden = toggleLayoutBlock(moved, 'assignee', false),
			shown = toggleLayoutBlock(hidden, 'assignee', true);
		expect(shown.rows).toEqual(moved.rows);
		expect(hidden.blocks[0].visible).toBe(false);
	});
	it('can move to a new row, reorder within a full row, and remove all references of a deleted block', () => {
		const source = moveLayoutBlock(layout(), 'priority', 'people', 'status');
		expect(moveLayoutBlock(source, 'status', 'people', 'assignee').rows![0].blockIds).toEqual([
			'status',
			'assignee',
			'priority',
		]);
		const separate = moveLayoutBlock(source, 'assignee', null);
		expect(separate.rows!.at(-1)?.blockIds).toEqual(['assignee']);
		const removed = removeLayoutBlock(separate, 'assignee');
		expect(removed.blocks.some((block) => block.id === 'assignee')).toBe(false);
		expect(removed.rows!.some((row) => row.blockIds.includes('assignee'))).toBe(false);
	});
});
