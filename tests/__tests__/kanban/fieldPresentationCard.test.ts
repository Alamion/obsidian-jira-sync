import { afterEach, describe, expect, it, vi } from 'vitest';
import { BooleanValue, DateValue, ListValue, StringValue } from 'obsidian';
import type { CardLayoutV2 } from '../../../src/interfaces/kanban';
import { KanbanCard } from '../../../src/kanban/cardRenderer';
import { CardLayoutEditor } from '../../../src/kanban/settings/CardLayoutEditor';
import { fixture } from './cardFixtures';

afterEach(() => {
	vi.useRealTimers();
	document.body.replaceChildren();
});
describe('field presentation rendering and event ownership', () => {
	it('keeps automatic date preview consistent using primitive native type evidence rather than guessing from text', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 10, 26));
		const h = fixture({ duedate: new StringValue('2026-11-25') });
		const editor = new CardLayoutEditor(h.app as any, {
			value: {
				titleProperty: null,
				blocks: [
					{
						id: 'due',
						kind: 'auto',
						property: 'note.duedate',
						date: { overdue: true },
						showLabel: false,
						empty: 'omit',
					},
				],
			},
			properties: ['note.duedate'],
			sample: h.card,
			propertyKinds: new Map([['note.duedate', 'date']]),
			onChange: vi.fn(),
		});
		expect(editor.el.querySelector('.jira-kanban-layout-preview time.is-overdue')).not.toBeNull();
		expect(editor.el.querySelector('select[aria-label="Tag appearance and action"]')).toBeNull();
		editor.unload();
	});
	it('preserves legacy inert chips and makes opt-in tags search without opening a note', () => {
		const h = fixture({ labels: new ListValue([new StringValue('backend')]) });
		const open = vi.fn(),
			search = vi.fn();
		const layout: CardLayoutV2 = {
			titleProperty: null,
			blocks: [{ id: 'labels', kind: 'tags', property: 'note.labels', showLabel: false, empty: 'omit' }],
		};
		const context = { ...h.context, noteFirst: true, layout, searchField: search };
		const card = new KanbanCard(h.card, open, context);
		document.body.append(card.el);
		expect(card.el.querySelector('.jira-kanban-layout-tag')?.textContent).toBe('backend');
		expect(card.el.querySelector('a.tag')).toBeNull();
		layout.blocks[0].tagSearch = 'board';
		card.update(h.card, context);
		const tag = card.el.querySelector<HTMLAnchorElement>('a.tag')!;
		tag.click();
		expect(search).toHaveBeenCalledWith({ property: 'note.labels', value: 'backend' }, 'board');
		expect(open).not.toHaveBeenCalled();
		card.unload();
		tag.click();
		expect(search).toHaveBeenCalledTimes(1);
	});
	it('uses actual tags for hashtag labels and disables unsupported computed-property vault search', () => {
		const h = fixture({ tags: new ListValue([new StringValue('team/child')]) });
		const layout: CardLayoutV2 = {
			titleProperty: null,
			blocks: [
				{
					id: 'tags',
					kind: 'auto',
					property: 'note.tags',
					tagSearch: 'vault',
					showLabel: false,
					empty: 'omit',
				},
			],
		};
		const context = { ...h.context, noteFirst: true, layout, searchField: vi.fn() };
		const card = new KanbanCard(h.card, vi.fn(), context);
		expect(card.el.querySelector('a.tag')?.textContent).toBe('#team/child');
		layout.blocks[0].property = 'formula.tags';
		card.update(h.card, {
			...context,
			values: new Map([['formula.tags', new ListValue([new StringValue('team')])]]),
		});
		expect(card.el.querySelector('a.tag')?.getAttribute('aria-disabled')).toBe('true');
		card.unload();
	});
	it('renders overdue dates with an explicit label/color, suppresses only boolean completion and refreshes without rebuilding', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 10, 26, 10));
		const h = fixture({ duedate: DateValue.parseFromString('2026-11-25')!, completed: new BooleanValue(false) });
		const layout: CardLayoutV2 = {
			titleProperty: null,
			blocks: [
				{
					id: 'due',
					kind: 'auto',
					property: 'note.duedate',
					date: { overdue: true, overdueColor: '#aa3344', completedProperty: 'note.completed' },
					showLabel: false,
					empty: 'omit',
				},
			],
		};
		const card = new KanbanCard(h.card, vi.fn(), { ...h.context, noteFirst: true, layout });
		const time = card.el.querySelector('time')!;
		expect(time.classList.contains('is-overdue')).toBe(true);
		expect(time.textContent).toContain('Overdue');
		expect(time.style.getPropertyValue('--jira-kanban-overdue-color')).toBe('#aa3344');
		for (const [prefix, expected] of [
			['Срок истёк:', 'Срок истёк: 2026-11-25'],
			['', '2026-11-25'],
		]) {
			layout.blocks[0].date!.overduePrefix = prefix;
			card.update(h.card, { ...h.context, noteFirst: true, layout });
			const date = card.el.querySelector('time')!;
			expect(date.textContent).toBe(expected);
			expect(date.classList.contains('is-overdue')).toBe(true);
			expect(date.style.getPropertyValue('--jira-kanban-overdue-color')).toBe('#aa3344');
		}
		delete layout.blocks[0].date!.overduePrefix;
		card.update(h.card, { ...h.context, noteFirst: true, layout });
		const refreshedTime = card.el.querySelector('time')!;
		card.refreshDateFields(new Date(2026, 10, 25, 23));
		expect(card.el.querySelector('time')).toBe(refreshedTime);
		expect(refreshedTime.classList.contains('is-overdue')).toBe(false);
		const values = new Map(h.context.values);
		values.set('note.completed', new BooleanValue(true));
		card.update(h.card, { ...h.context, values, noteFirst: true, layout });
		expect(card.el.querySelector('.is-overdue')).toBeNull();
		values.set('note.completed', new StringValue('true'));
		card.update(h.card, { ...h.context, values, noteFirst: true, layout });
		expect(card.el.querySelector('.is-overdue')).not.toBeNull();
		card.unload();
		expect(card.hasDateFields).toBe(false);
	});
	it('keeps malformed dates as escaped text without datetime or overdue flags', () => {
		const h = fixture({ duedate: new StringValue('<img src=x>') });
		const card = new KanbanCard(h.card, vi.fn(), {
			...h.context,
			noteFirst: true,
			layout: {
				titleProperty: null,
				blocks: [
					{
						id: 'due',
						kind: 'date',
						property: 'note.duedate',
						date: { overdue: true },
						showLabel: false,
						empty: 'omit',
					},
				],
			},
		});
		expect(card.el.querySelector('dd')?.textContent).toBe('<img src=x>');
		expect(card.el.querySelector('img,time,.is-overdue')).toBeNull();
		card.unload();
	});
	it('keeps editor changes draft-only, including kind cleanup, native color reset and boolean-property choice', () => {
		const h = fixture({ duedate: new StringValue('2026-11-25') });
		const layout: CardLayoutV2 = {
			titleProperty: null,
			blocks: [
				{
					id: 'due',
					kind: 'date',
					property: 'note.duedate',
					date: { overdue: true, overdueColor: '#aa3344' },
					showLabel: false,
					empty: 'omit',
				},
			],
		};
		const original = JSON.stringify(layout),
			change = vi.fn();
		const editor = new CardLayoutEditor(h.app as any, {
			value: layout,
			properties: ['note.duedate', 'note.completed'],
			sample: h.card,
			onChange: change,
		});
		document.body.append(editor.el);
		const completion = editor.el.querySelector<HTMLInputElement>('input[aria-label^="Completion property"]')!;
		completion.value = 'completed';
		completion.dispatchEvent(new Event('change'));
		expect(change.mock.calls.at(-1)![0].blocks[0].date.completedProperty).toBe('note.completed');
		const staleColor = editor.el.querySelector<HTMLInputElement>('input[type="color"]')!;
		editor.el.querySelector<HTMLButtonElement>('button[aria-label="Reset Overdue color"]')!.click();
		expect(change.mock.calls.at(-1)![0].blocks[0].date.overdueColor).toBeUndefined();
		const kind =
			editor.el.querySelector<HTMLSelectElement>('select[aria-label="Display type for due"]') ??
			[...editor.el.querySelectorAll('select')].find((el) =>
				[...el.options].some((option) => option.value === 'text'),
			)!;
		kind.value = 'text';
		kind.dispatchEvent(new Event('change'));
		expect(change.mock.calls.at(-1)![0].blocks[0].date).toBeUndefined();
		expect(JSON.stringify(layout)).toBe(original);
		editor.unload();
		const count = change.mock.calls.length;
		staleColor.value = '#ffffff';
		staleColor.dispatchEvent(new Event('input'));
		expect(change).toHaveBeenCalledTimes(count);
	});
});
