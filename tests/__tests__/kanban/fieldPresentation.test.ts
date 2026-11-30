import { describe, expect, it, vi } from 'vitest';
import { DateValue, ListValue, StringValue } from 'obsidian';
import type { Workspace } from 'obsidian';
import type { CardLayoutBlockV2 } from '../../../src/interfaces/kanban';
import {
	calendarDate,
	fieldKind,
	fieldSearchQuery,
	matchesFieldSearch,
	presentDate,
} from '../../../src/kanban/fieldPresentation';
import { openFieldSearch } from '../../../src/kanban/fieldSearch';
import { emptyBoardConfigV2, validatePresentationV2 } from '../../../src/kanban/config/boardCodec';
import { buildBoardV2 } from '../../../src/kanban/boardModel';
import { fixture } from './cardFixtures';

const block: CardLayoutBlockV2 = {
	id: 'field',
	kind: 'auto',
	property: 'note.labels',
	showLabel: false,
	empty: 'omit',
};
const today = new Date(2026, 10, 26, 23, 59);
describe('typed field presentation contracts', () => {
	it('keeps explicit display kinds and uses native date/list type evidence for auto', () => {
		expect(fieldKind(block, new StringValue('2026-11-25'))).toBe('text');
		expect(fieldKind(block, DateValue.parseFromString('2026-11-25'))).toBe('date');
		expect(fieldKind(block, new ListValue([new StringValue('backend')]))).toBe('tags');
		expect(fieldKind({ ...block, property: 'note.tags' }, null)).toBe('tags');
		expect(fieldKind({ ...block, kind: 'text' }, new ListValue([]))).toBe('text');
	});
	it('matches label memberships exactly, but real tags also include nested child tags', () => {
		expect(matchesFieldSearch(['Backend', 'other'], { property: 'note.labels', value: 'backend' })).toBe(true);
		expect(matchesFieldSearch(['backendish'], { property: 'note.labels', value: 'backend' })).toBe(false);
		expect(matchesFieldSearch(['#Team/child'], { property: 'note.tags', value: 'team' })).toBe(true);
		expect(matchesFieldSearch(['teamwork'], { property: 'file.tags', value: '#team' })).toBe(false);
		expect(matchesFieldSearch(false, { property: 'note.labels', value: 'false' })).toBe(false);
	});
	it('builds property-correct native queries without interpolating label values as operators', () => {
		expect(fieldSearchQuery({ property: 'note.tags', value: '#team/child' })).toBe('tag:#team/child');
		expect(fieldSearchQuery({ property: 'note.tags', value: 'alpha OR beta' })).toBeNull();
		expect(fieldSearchQuery({ property: 'note.labels', value: 'C++/core' })).toBe('["labels":/^C\\+\\+\\/core$/]');
		expect(fieldSearchQuery({ property: 'formula.labels', value: 'backend' })).toBeNull();
		expect(fieldSearchQuery({ property: 'note.labels', value: 'a\nb' })).toBeNull();
	});
	it('filters the selected property rather than borrowing matching summary text', () => {
		const h = fixture({
			labels: new ListValue([new StringValue('frontend')]),
			summary: new StringValue('backend'),
		});
		const before = JSON.stringify(h.snapshot.cards.get(h.card.filePath));
		const config = emptyBoardConfigV2();
		expect(
			buildBoardV2(h.snapshot, config, undefined, { property: 'note.labels', value: 'backend' }).cards.size,
		).toBe(0);
		expect(
			buildBoardV2(h.snapshot, config, undefined, { property: 'note.labels', value: 'frontend' }).cards.size,
		).toBe(1);
		expect(JSON.stringify(h.snapshot.cards.get(h.card.filePath))).toBe(before);
	});
	it('accepts legacy layout defaults and roundtrips strict opt-in tag/date settings', () => {
		const layout = {
			titleProperty: null,
			blocks: [
				{
					...block,
					tagSearch: 'board',
					date: {
						format: 'iso',
						overdue: true,
						overduePrefix: '',
						overdueColor: '#cc4444',
						completedProperty: 'note.completed',
					},
				},
			],
		};
		expect(() => validatePresentationV2({ cardLayout: layout })).not.toThrow();
		expect(() =>
			validatePresentationV2({ cardLayout: { titleProperty: null, blocks: [{ ...block, kind: 'tags' }] } }),
		).not.toThrow();
		for (const value of [
			{ ...block, tagSearch: 'url' },
			{ ...block, kind: 'text', tagSearch: 'board' },
			{ ...block, date: { overdueColor: 'red;display:none' } },
			{ ...block, date: { format: 'eval' } },
			{ ...block, date: { overduePrefix: false } },
		])
			expect(() => validatePresentationV2({ cardLayout: { titleProperty: null, blocks: [value] } })).toThrow();
	});
});
describe('calendar dates and overdue emphasis', () => {
	it.each(['2026-02-29', '2026-02-30', '2026-13-01', '2026-00-01', '0000-01-01', 'bad', '2026-11-25T12:00:00Z'])(
		'does not fabricate a valid day for %s',
		(value) => {
			expect(calendarDate(value)).toBeNull();
			expect(presentDate(value, { overdue: true }, false, today).overdue).toBe(false);
		},
	);
	it('recognizes leap days and compares local calendar dates without flagging today', () => {
		expect(calendarDate('2024-02-29')?.iso).toBe('2024-02-29');
		expect(presentDate('2026-11-25', { overdue: true }, false, today).overdue).toBe(true);
		expect(presentDate('2026-11-26', { overdue: true }, false, today).overdue).toBe(false);
		expect(presentDate('2026-11-27', { overdue: true }, false, today).overdue).toBe(false);
		expect(presentDate('2026-11-25', {}, false, today).overdue).toBe(false);
		expect(presentDate('2026-11-25', { overdue: true }, true, today).overdue).toBe(false);
	});
	it('keeps DST-boundary calendar arithmetic and relative text in whole days', () => {
		expect(presentDate('2026-03-07', { format: 'relative' }, false, new Date(2026, 2, 8, 23), 'en').text).toBe(
			'yesterday',
		);
		expect(presentDate('2026-11-26', { format: 'relative' }, false, today, 'ru').text).toBe('сегодня');
		expect(presentDate('2026-11-26', { format: 'local' }, false, today, 'bad_locale').text).toBe('2026-11-26');
	});
	it('retains missing, false and zero without flagging them or inventing an epoch date', () => {
		for (const value of [null, false, 0, ''])
			expect(presentDate(value, { overdue: true }, false, today).iso).toBeNull();
	});
});
describe('native workspace search boundary', () => {
	it('uses the existing Search leaf and verifies the query readback before revealing it', async () => {
		let state: any = { type: 'search', state: { query: 'old query', extraContext: true, sortOrder: 'byModified' } };
		const leaf = {
			setViewState: vi.fn(async (value) => {
				state = value;
			}),
			getViewState: () => state,
		};
		const workspace = {
			getLeavesOfType: vi.fn(() => [leaf]),
			getLeftLeaf: vi.fn(),
			revealLeaf: vi.fn(async () => {}),
		};
		expect(
			await openFieldSearch(workspace as unknown as Workspace, { property: 'note.labels', value: 'backend' }),
		).toBe(true);
		expect(state).toMatchObject({
			type: 'search',
			state: { query: '["labels":/^backend$/]', extraContext: true, sortOrder: 'byModified' },
		});
		expect(workspace.getLeftLeaf).not.toHaveBeenCalled();
		expect(workspace.revealLeaf).toHaveBeenCalledWith(leaf);
	});
	it('does not fall back to private plugin APIs, external links or an unconfirmed search view', async () => {
		const leaf = { setViewState: vi.fn(async () => {}), getViewState: () => ({ type: 'empty' }) };
		const workspace = { getLeavesOfType: () => [], getLeftLeaf: () => leaf, revealLeaf: vi.fn() };
		expect(await openFieldSearch(workspace as unknown as Workspace, { property: 'note.tags', value: 'team' })).toBe(
			false,
		);
		expect(workspace.revealLeaf).not.toHaveBeenCalled();
		expect(
			await openFieldSearch(workspace as unknown as Workspace, { property: 'formula.tags', value: 'team' }),
		).toBe(false);
		expect(leaf.setViewState).toHaveBeenCalledTimes(1);
	});
	it('allocates a new sidebar leaf instead of replacing File explorer when Search is not open', async () => {
		let state: any = { type: 'empty' };
		const leaf = {
			setViewState: vi.fn(async (value: any) => {
				state = value;
			}),
			getViewState: () => state,
		};
		const workspace = { getLeavesOfType: () => [], getLeftLeaf: vi.fn(() => leaf), revealLeaf: vi.fn() };
		expect(await openFieldSearch(workspace as unknown as Workspace, { property: 'note.tags', value: 'team' })).toBe(
			true,
		);
		expect(workspace.getLeftLeaf).toHaveBeenCalledExactlyOnceWith(true);
	});
});
