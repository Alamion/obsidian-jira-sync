// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
	createPlacement,
	placeCard,
	orderedCards,
	isCollapsed,
	duplicateNote,
} from '../../../specs/001-kanban-board/prototype/board-state.mjs';

const cards = [
	{ id: 'a', column: 'inbox', title: 'A', kind: 'jira', key: 'DEMO-1', status: 'Open', timer: true },
	{ id: 'b', column: 'inbox', title: 'B', kind: 'note' },
	{ id: 'c', column: 'inbox', title: 'C', kind: 'note' },
	{ id: 'd', column: 'done', title: 'D', kind: 'note' },
];
describe('reviewed prototype placement contract', () => {
	it('inserts at an exact position without changing another view or any note field', () => {
		const first = createPlacement(cards),
			second = createPlacement(cards);
		const before = structuredClone(cards);
		expect(placeCard(first, cards, 'd', 'inbox', 'b')).toBe(true);
		expect(orderedCards(cards, first, 'inbox').map((c) => c.id)).toEqual(['a', 'd', 'b', 'c']);
		expect(orderedCards(cards, second, 'inbox').map((c) => c.id)).toEqual(['a', 'b', 'c']);
		expect(cards).toEqual(before);
	});
	it('reorders within a column, preserves hidden neighbours, rejects stale anchors', () => {
		const placement = createPlacement(cards);
		expect(placeCard(placement, cards, 'c', 'inbox', 'a')).toBe(true);
		expect(orderedCards(cards, placement, 'inbox').map((c) => c.id)).toEqual(['c', 'a', 'b']);
		const before = structuredClone(placement);
		expect(placeCard(placement, cards, 'a', 'inbox', 'missing')).toBe(false);
		expect(placement).toEqual(before);
		expect(placeCard(placement, cards, 'a', 'inbox', 'a')).toBe(false);
	});
	it('search collapse is transient and never expands manually collapsed columns', () => {
		expect(isCollapsed({ collapsed: false }, 0, 'query')).toBe(true);
		expect(isCollapsed({ collapsed: false }, 0, '')).toBe(false);
		expect(isCollapsed({ collapsed: true }, 10, 'query')).toBe(true);
		expect(isCollapsed({ collapsed: true }, 10, '')).toBe(true);
	});
	it('duplicates a Jira card as an unbound local note without remote or running timer identity', () => {
		const copy = duplicateNote(cards[0], 'new');
		expect(copy).toMatchObject({ id: 'new', kind: 'note', title: 'A — копия' });
		expect(copy).not.toHaveProperty('key');
		expect(copy).not.toHaveProperty('status');
		expect(copy).not.toHaveProperty('timer');
	});
});
