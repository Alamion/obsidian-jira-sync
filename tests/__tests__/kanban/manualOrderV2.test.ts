import { describe, expect, it } from 'vitest';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { boardRevisionsV2 } from '../../../src/kanban/config/operationConfig';
import { placeOrdinaryCardV2, positionCardV2 } from '../../../src/kanban/moves/manualOrder';
import { encodeBoardConfigV2 } from '../../../src/kanban/config/boardCodec';

const a = { path: 'a.md', fileCtime: 1 };
const b = { path: 'b.md', fileCtime: 2 };
const c = { path: 'c.md', fileCtime: 3 };
const hidden = { path: 'hidden.md', fileCtime: 4 };
const config = () => {
	const result = emptyBoardConfigV2();
	result.viewId = 'manual-order-test';
	result.mode = 'jira';
	result.columnsByProperty['note.status'] = [
		{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
	];
	return result;
};

describe('exact-anchor view-local manual order', () => {
	it('reconciles stale destination-sibling ranks after Jira regrouping before ordinary Backlog insertion', () => {
		const original = config();
		original.columnsByProperty['note.status'].push({
			id: 'done',
			label: 'Done',
			representedValues: ['Done'],
			collapsed: false,
		});
		original.cardPlacement['note.status'] = {
			ordinaryColumns: [],
			manualOrder: { todo: [a], done: [b, hidden] },
		};
		const result = placeOrdinaryCardV2(original, {
			property: 'note.status',
			columnId: 'todo',
			source: c,
			visibleSiblings: [a, b],
			insertion: { anchor: b, side: 'after' },
		});
		expect(result.cardPlacement['note.status'].manualOrder).toEqual({ todo: [a, b, c], done: [hidden] });
		expect(() => encodeBoardConfigV2(result)).not.toThrow();
		expect(original.cardPlacement['note.status'].manualOrder.done).toEqual([b, hidden]);
	});
	it.each(['before', 'after'] as const)(
		'atomically places an ordinary card %s a destination sibling, dropping stale ranks',
		(side) => {
			const original = config();
			original.cardPlacement['note.status'] = {
				ordinaryColumns: [{ ...c, columnId: 'old' }],
				manualOrder: { old: [c, hidden], todo: [a, c, b] },
			};
			const before = JSON.stringify(original);
			const result = placeOrdinaryCardV2(original, {
				property: 'note.status',
				columnId: 'todo',
				source: c,
				visibleSiblings: [a, b],
				insertion: { anchor: b, side },
			});
			expect(result.cardPlacement['note.status'].ordinaryColumns).toEqual([{ ...c, columnId: 'todo' }]);
			expect(result.cardPlacement['note.status'].manualOrder.old).toEqual([hidden]);
			expect(result.cardPlacement['note.status'].manualOrder.todo).toEqual(
				side === 'before' ? [a, c, b] : [a, b, c],
			);
			expect(boardRevisionsV2(result).operational).toBe(boardRevisionsV2(original).operational);
			expect(JSON.stringify(original)).toBe(before);
		},
	);
	it('appends a menu move after visible destination cards rather than reusing an old rank', () => {
		const original = config();
		original.cardPlacement['note.status'] = { ordinaryColumns: [], manualOrder: { todo: [c, a, b] } };
		const result = placeOrdinaryCardV2(original, {
			property: 'note.status',
			columnId: 'todo',
			source: c,
			visibleSiblings: [a, b],
		});
		expect(result.cardPlacement['note.status'].manualOrder.todo).toEqual([a, b, c]);
	});
	it('does not substitute an absent destination anchor', () => {
		expect(() =>
			placeOrdinaryCardV2(config(), {
				property: 'note.status',
				columnId: 'todo',
				source: c,
				visibleSiblings: [a],
				insertion: { anchor: b, side: 'before' },
			}),
		).toThrow('stale-source');
	});
	it.each([
		['before', c, a, ['c.md', 'a.md', 'b.md']],
		['after', a, c, ['b.md', 'c.md', 'a.md']],
		['before', b, c, ['a.md', 'b.md', 'c.md']],
	] as const)(
		'positions %s an exact sibling without changing operational settings',
		(side, source, anchor, expected) => {
			const original = config(),
				before = JSON.stringify(original);
			const result = positionCardV2(original, {
				property: 'note.status',
				columnId: 'todo',
				source,
				visibleSiblings: [a, b, c],
				anchor,
				side,
			});
			expect(result.cardPlacement['note.status'].manualOrder.todo.map((entry) => entry.path)).toEqual(expected);
			expect(JSON.stringify(original)).toBe(before);
			expect(boardRevisionsV2(result).operational).toBe(boardRevisionsV2(original).operational);
			expect(boardRevisionsV2(result).presentation).toBe(boardRevisionsV2(original).presentation);
		},
	);
	it('retains hidden records and ordinary assignments when moving visible siblings', () => {
		const original = config();
		original.cardPlacement['note.status'] = {
			ordinaryColumns: [{ ...hidden, columnId: 'todo' }],
			manualOrder: { todo: [a, hidden, b, c] },
		};
		const result = positionCardV2(original, {
			property: 'note.status',
			columnId: 'todo',
			source: c,
			visibleSiblings: [a, b, c],
			anchor: b,
			side: 'before',
		});
		expect(result.cardPlacement['note.status'].manualOrder.todo).toEqual([a, hidden, c, b]);
		expect(result.cardPlacement['note.status'].ordinaryColumns).toEqual(
			original.cardPlacement['note.status'].ordinaryColumns,
		);
	});
	it('does not lend a replaced file the old creation identity', () => {
		const original = config(),
			replacement = { ...a, fileCtime: 50 };
		original.cardPlacement['note.status'] = { ordinaryColumns: [], manualOrder: { todo: [a, b, c] } };
		const result = positionCardV2(original, {
			property: 'note.status',
			columnId: 'todo',
			source: replacement,
			visibleSiblings: [replacement, b, c],
			anchor: c,
			side: 'after',
		});
		expect(result.cardPlacement['note.status'].manualOrder.todo).toEqual([b, c, replacement]);
	});
	it('leaves an explicit self-anchor unchanged without allocating a placement record', () => {
		const original = config();
		expect(
			positionCardV2(original, {
				property: 'note.status',
				columnId: 'todo',
				source: a,
				visibleSiblings: [a, b],
				anchor: a,
				side: 'before',
			}),
		).toEqual(original);
	});
	it.each([
		'source-outside',
		'anchor-outside',
		'source-replaced',
		'anchor-replaced',
		'duplicate-sibling',
		'unknown-column',
	] as const)('rejects %s without substituting a different source or anchor', (change) => {
		const request = {
			property: 'note.status',
			columnId: change === 'unknown-column' ? 'foreign' : 'todo',
			source: change === 'source-outside' ? hidden : change === 'source-replaced' ? { ...a, fileCtime: 99 } : a,
			visibleSiblings: change === 'duplicate-sibling' ? [a, a, b] : [a, b, c],
			anchor: change === 'anchor-outside' ? hidden : change === 'anchor-replaced' ? { ...b, fileCtime: 99 } : b,
			side: 'after' as const,
		};
		expect(() => positionCardV2(config(), request)).toThrow();
	});
});
