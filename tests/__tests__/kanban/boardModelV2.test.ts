import { describe, expect, it } from 'vitest';
import {
	App,
	BasesEntry,
	BasesEntryGroup,
	BasesQueryResult,
	StringValue,
	NumberValue,
	BooleanValue,
	NullValue,
	ListValue,
} from '../../__mocks__/obsidian';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { buildBoardV2, snapshotResultsV2 } from '../../../src/kanban/boardModel';

function fixture() {
	const app = new App(),
		config = { ...emptyBoardConfigV2(), viewId: 'v', mode: 'jira' as const };
	config.columnsByProperty = {
		'note.status': [
			{ id: 'todo', representedValues: ['To Do'], label: 'Todo', collapsed: false },
			{ id: 'done', representedValues: ['Done', 0, false], label: 'Done', collapsed: false },
		],
	};
	const entry = (name: string, status: string | number | boolean | null, key = '', parent = '') =>
		new BasesEntry(app.vault.seedFile(`notes/${name}.md`, '', 100), {
			status:
				status === null
					? new NullValue()
					: typeof status === 'number'
						? new NumberValue(status)
						: typeof status === 'boolean'
							? new BooleanValue(status)
							: new StringValue(status),
			key: new StringValue(key),
			parent_key: new StringValue(parent),
			summary: new StringValue(`Summary ${name}`),
		});
	const bind = (item: BasesEntry, connectionId = 'a') =>
		config.jira.connectionBindings.push({
			path: item.file.path,
			fileCtime: 100,
			issueKey: item.values.key.toString(),
			connectionId,
		});
	const snapshot = (entries: BasesEntry[]) =>
		snapshotResultsV2(
			new BasesQueryResult(entries, []),
			config,
			'status',
			['key', 'status', 'summary'],
			['a', 'b'],
		);
	return { app, config, entry, bind, snapshot };
}
const allPaths = (board: ReturnType<typeof buildBoardV2>) => [
	...board.columns.flatMap((column) =>
		column.cardIds.flatMap(function tree(path): string[] {
			return [path, ...board.cards.get(path)!.displayedChildren.flatMap(tree)];
		}),
	),
	...board.hidden.paths,
];

describe('V2 note-first board projection and conservation', () => {
	it('starts fallback columns collapsed without saving, while explicit false stays expanded', () => {
		const h = fixture(),
			before = JSON.stringify(h.config);
		expect(
			buildBoardV2(h.snapshot([]), h.config)
				.columns.filter((column) => column.kind !== 'configured')
				.every((column) => column.collapsed),
		).toBe(true);
		expect(JSON.stringify(h.config)).toBe(before);
		h.config.fallbackCollapsed = { unlisted: false, noValue: false };
		expect(
			buildBoardV2(h.snapshot([]), h.config)
				.columns.filter((column) => column.kind !== 'configured')
				.every((column) => !column.collapsed),
		).toBe(true);
	});
	it('persists independent fallback collapse for empty and populated columns without changing membership', () => {
		const h = fixture();
		h.config.fallbackCollapsed = { unlisted: true, noValue: true };
		const empty = buildBoardV2(h.snapshot([]), h.config);
		expect(
			empty.columns
				.filter((column) => column.kind !== 'configured')
				.map((column) => [column.kind, column.collapsed, column.totalCount]),
		).toEqual([
			['unlisted', true, 0],
			['no-value', true, 0],
		]);
		const notes = [h.entry('other', 'Other'), h.entry('none', null)],
			populated = buildBoardV2(h.snapshot(notes), h.config);
		expect(
			populated.columns
				.filter((column) => column.kind !== 'configured')
				.map((column) => [column.kind, column.collapsed, column.totalCount]),
		).toEqual([
			['unlisted', true, 1],
			['no-value', true, 1],
		]);
		h.config.fallbackCollapsed.noValue = false;
		expect(
			buildBoardV2(h.snapshot(notes), h.config).columns.find((column) => column.kind === 'no-value')?.collapsed,
		).toBe(false);
		expect(allPaths(populated)).toHaveLength(2);
	});
	it('counts all 429 mixed cards once with typed aggregated columns and independent connection identities', () => {
		const h = fixture(),
			entries = Array.from({ length: 429 }, (_, index) =>
				h.entry(
					String(index),
					index % 20 === 0 ? 'To Do' : index % 20 === 1 ? 'Done' : `Other ${index % 20}`,
					index < 3 ? 'SAME-1' : '',
				),
			);
		h.bind(entries[0]);
		h.bind(entries[1], 'b');
		const snapshot = h.snapshot(entries),
			board = buildBoardV2(snapshot, h.config);
		expect(allPaths(board)).toHaveLength(429);
		expect(new Set(allPaths(board)).size).toBe(429);
		expect(snapshot.cards.get(entries[2].file.path)?.membership?.kind).toBe('ordinary');
		expect(snapshot.scopedIssues.get(JSON.stringify(['a', 'SAME-1']))).toEqual([entries[0].file.path]);
		expect(snapshot.scopedIssues.get(JSON.stringify(['b', 'SAME-1']))).toEqual([entries[1].file.path]);
		expect(board.columns.find((column) => column.id === 'done')?.cardIds).toContain(entries[1].file.path);
	});
	it('uses view-local assignments for genuine ordinary notes, but never for stale or newly confirmed bindings', () => {
		const h = fixture(),
			ordinary = h.entry('ordinary', 'To Do', 'A-1'),
			bound = h.entry('bound', 'To Do', 'B-1'),
			stale = h.entry('stale', 'To Do', 'C-1');
		h.bind(bound);
		h.bind(stale);
		h.config.jira.connectionBindings[1].fileCtime = 99;
		h.config.cardPlacement = {
			'note.status': {
				ordinaryColumns: [ordinary, bound, stale].map((item) => ({
					path: item.file.path,
					fileCtime: 100,
					columnId: 'done',
				})),
				manualOrder: {},
			},
		};
		const board = buildBoardV2(h.snapshot([ordinary, bound, stale]), h.config);
		expect(board.columns.find((column) => column.id === 'done')?.cardIds).toEqual([ordinary.file.path]);
		expect(board.columns.find((column) => column.id === 'todo')?.cardIds).toEqual([
			bound.file.path,
			stale.file.path,
		]);
		h.bind(ordinary);
		const rebound = buildBoardV2(h.snapshot([ordinary, bound, stale]), h.config);
		expect(rebound.columns.find((column) => column.id === 'done')?.cardIds).toEqual([]);
	});
	it('ignores ordinary assignment/rank stamps for replaced files and never mutates saved placement', () => {
		const h = fixture(),
			a = h.entry('a', 'To Do'),
			b = h.entry('b', 'To Do');
		h.config.cardPlacement = {
			'note.status': {
				ordinaryColumns: [{ path: a.file.path, fileCtime: 99, columnId: 'done' }],
				manualOrder: { todo: [{ path: b.file.path, fileCtime: 99 }] },
			},
		};
		const before = JSON.stringify(h.config);
		const board = buildBoardV2(h.snapshot([a, b]), h.config);
		expect(board.columns.find((column) => column.id === 'todo')?.cardIds).toEqual([a.file.path, b.file.path]);
		expect(JSON.stringify(h.config)).toBe(before);
	});
	it('partitions hidden before nesting and retains empty configured and no-value columns', () => {
		const h = fixture(),
			parent = h.entry('parent', 'To Do', 'P-1'),
			child = h.entry('child', 'Other', 'C-1', 'P-1'),
			grandchild = h.entry('grandchild', 'Done', 'G-1', 'C-1'),
			empty = h.entry('empty', null);
		[parent, child, grandchild].forEach((item) => h.bind(item));
		h.config.unlistedPolicy = 'hidden';
		const board = buildBoardV2(h.snapshot([parent, child, grandchild, empty]), h.config);
		expect(board.hidden).toEqual({ paths: [child.file.path], count: 1 });
		expect(board.cards.get(parent.file.path)?.displayedChildren).toEqual([]);
		expect(board.columns.map((column) => column.id)).toEqual(['todo', 'done', '__jira_no_value']);
		expect(board.columns.find((column) => column.id === 'done')?.cardIds).toEqual([grandchild.file.path]);
		expect(new Set(allPaths(board))).toEqual(
			new Set([parent, child, grandchild, empty].map((item) => item.file.path)),
		);
	});
	it('separates only the exact current child-parent edge without unlinking its own descendants', () => {
		const h = fixture(),
			parent = h.entry('parent', 'To Do', 'P-1'),
			child = h.entry('child', 'Done', 'C-1', 'P-1'),
			other = h.entry('other', 'Done', 'C-2', 'P-1'),
			grandchild = h.entry('grandchild', 'Done', 'G-1', 'C-1');
		const entries = [parent, child, other, grandchild];
		entries.forEach((item) => h.bind(item));
		h.config.separatedSubtasks = [
			{
				child: { path: child.file.path, fileCtime: child.file.stat.ctime },
				parent: { path: parent.file.path, fileCtime: parent.file.stat.ctime },
			},
		];
		const snapshot = h.snapshot(entries);
		const board = buildBoardV2(snapshot, h.config);
		expect(board.columns.find((c) => c.id === 'done')?.cardIds).toEqual([child.file.path]);
		expect(board.cards.get(child.file.path)).toMatchObject({
			parentKey: 'P-1',
			parentRef: { filePath: parent.file.path },
			displayedChildren: [grandchild.file.path],
		});
		expect(board.cards.get(parent.file.path)?.displayedChildren).toEqual([other.file.path]);
		h.config.separatedSubtasks[0].parent.fileCtime++;
		expect(buildBoardV2(snapshot, h.config).cards.get(parent.file.path)?.displayedChildren).toEqual([
			child.file.path,
			other.file.path,
		]);
	});
	it('overlays exact-note manual order on native sort without discarding hidden neighbours or other-view order', () => {
		const h = fixture(),
			entries = ['a', 'b', 'c', 'd'].map((name) => h.entry(name, 'To Do'));
		h.config.cardPlacement = {
			'note.status': {
				ordinaryColumns: [],
				manualOrder: {
					todo: [
						{ path: entries[2].file.path, fileCtime: 100 },
						{ path: 'excluded.md', fileCtime: 100 },
						{ path: entries[0].file.path, fileCtime: 100 },
					],
				},
			},
		};
		const snapshot = h.snapshot(entries),
			before = JSON.stringify(h.config),
			board = buildBoardV2(snapshot, h.config);
		expect(board.columns.find((column) => column.id === 'todo')?.cardIds).toEqual([
			'notes/c.md',
			'notes/a.md',
			'notes/b.md',
			'notes/d.md',
		]);
		expect(JSON.stringify(h.config)).toBe(before);
		const other = structuredClone(h.config);
		other.cardPlacement = {};
		expect(buildBoardV2(snapshot, other).columns.find((column) => column.id === 'todo')?.cardIds).toEqual(
			entries.map((item) => item.file.path),
		);
	});
	it('preserves zero/false and no-value versus multi-value buckets; title is optional and note-first', () => {
		const h = fixture(),
			entries = [h.entry('zero', 0), h.entry('false', false), h.entry('none', null), h.entry('multi', 'Done')];
		entries[3].values.status = new ListValue([new StringValue('Done'), new StringValue('To Do')]);
		const snapshot = h.snapshot(entries),
			board = buildBoardV2(snapshot, h.config);
		expect(snapshot.cards.get(entries[0].file.path)?.summary).toBe('zero');
		expect(board.columns.find((column) => column.id === 'done')?.cardIds).toEqual([
			entries[0].file.path,
			entries[1].file.path,
		]);
		expect(board.columns.find((column) => column.id === '__jira_no_value')?.cardIds).toEqual([
			entries[2].file.path,
		]);
		expect(board.columns.find((column) => column.id === '__jira_unlisted')?.cardIds).toEqual([
			entries[3].file.path,
		]);
	});
});
