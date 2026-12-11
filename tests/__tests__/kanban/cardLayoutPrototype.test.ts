// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
	DEFAULT_LAYOUT,
	moveLayoutField,
	toggleLayoutField,
	compactLayout,
} from '../../../specs/001-kanban-board/prototype/card-layout.mjs';

describe('row-based prototype card layout', () => {
	it('separates assignee from status visibility without destroying their saved placement', () => {
		const result = toggleLayoutField(DEFAULT_LAYOUT, 'person', false);
		expect(result.enabled).not.toContain('person');
		expect(result.enabled).toContain('status');
		expect(result.rows).toContainEqual(['person', 'status']);
		expect(DEFAULT_LAYOUT.enabled).toContain('person');
	});
	it('moves a field beside another field without mutating the source or duplicating it', () => {
		const result = moveLayoutField(DEFAULT_LAYOUT, 'priority', 1, 'status');
		expect(result.rows[1]).toEqual(['person', 'priority', 'status']);
		expect(result.rows.flat().filter((f) => f === 'priority')).toHaveLength(1);
		expect(DEFAULT_LAYOUT.rows[1]).toEqual(['person', 'status']);
	});
	it('supports a separate new row and preserves hidden field positions on apply', () => {
		const moved = moveLayoutField(DEFAULT_LAYOUT, 'status', DEFAULT_LAYOUT.rows.length);
		expect(moved.rows.at(-1)).toEqual(['status']);
		const hidden = toggleLayoutField(moved, 'person', false);
		expect(compactLayout(hidden).rows.flat()).toContain('person');
		expect(toggleLayoutField(hidden, 'description', true).rows.at(-1)).toEqual(['description']);
	});
	it('rejects full-row overflow, invalid fields, stale anchors and invalid destinations', () => {
		const full = moveLayoutField(DEFAULT_LAYOUT, 'priority', 1);
		expect(moveLayoutField(full, 'timer', 1)).toBeNull();
		expect(moveLayoutField(DEFAULT_LAYOUT, 'unknown', 0)).toBeNull();
		expect(moveLayoutField(DEFAULT_LAYOUT, 'status', -1)).toBeNull();
		expect(moveLayoutField(DEFAULT_LAYOUT, 'status', 0, 'missing')).toBeNull();
		expect(compactLayout({ ...DEFAULT_LAYOUT, rows: [[], ['person', 'status'], []] }).rows).toEqual([
			['person', 'status'],
		]);
	});
});
