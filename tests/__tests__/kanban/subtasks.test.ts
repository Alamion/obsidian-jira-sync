import { describe, expect, it } from 'vitest';
import { App, BasesEntry, BasesQueryResult, StringValue } from '../../__mocks__/obsidian';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';
import { buildBoard, snapshotResults } from '../../../src/kanban/boardModel';
import type { BoardModel } from '../../../src/kanban/boardModel';

type Note = { path: string; key: string; parent?: string; status?: string; connection?: string | null };
function fixture(notes: Note[]) {
	const app = new App();
	const config = defaultBoardConfig();
	config.columnsByProperty['note.status'] = ['To Do', 'Done'].map((value) => ({
		id: value,
		value,
		label: value,
		collapsed: false,
		wipLimit: null,
	}));
	config.connectionBindings = notes
		.filter((note) => note.connection !== null)
		.map((note) => ({ path: note.path, issueKey: note.key, connectionId: note.connection ?? 'a' }));
	const entries = notes.map(
		(note) =>
			new BasesEntry(app.vault.seedFile(note.path), {
				key: new StringValue(note.key),
				status: new StringValue(note.status ?? 'To Do'),
				...(note.parent ? { parent_key: new StringValue(note.parent) } : {}),
			}),
	);
	const snapshot = snapshotResults(new BasesQueryResult(entries), config, 'note.status', []);
	return { config, snapshot };
}
function represented(board: BoardModel): string[] {
	const paths = board.columns.flatMap((column) => column.cardIds);
	for (let index = 0; index < paths.length; index++) paths.push(...board.cards.get(paths[index])!.displayedChildren);
	return paths;
}

describe('post-filter parent graph', () => {
	it('defaults to nested, preserves own values and native sibling order, counts every descendant in the root column', () => {
		const { config, snapshot } = fixture([
			{ path: 'second.md', key: 'A-3', parent: 'A-1', status: 'Done' },
			{ path: 'grandchild.md', key: 'A-4', parent: 'A-3' },
			{ path: 'parent.md', key: 'A-1' },
			{ path: 'first.md', key: 'A-2', parent: 'A-1' },
		]);
		const board = buildBoard(snapshot, config);
		expect(board.columns[0]).toMatchObject({ cardIds: ['parent.md'], totalCount: 4, nestedCount: 3 });
		expect(board.columns[1].totalCount).toBe(0);
		expect(board.cards.get('parent.md')!.displayedChildren).toEqual(['second.md', 'first.md']);
		expect(board.cards.get('second.md')).toMatchObject({
			displayedParentPath: 'parent.md',
			displayedChildren: ['grandchild.md'],
			actualGroupValue: { kind: 'scalar', value: 'Done' },
			status: 'Done',
		});
		expect(represented(board)).toHaveLength(snapshot.sourcePaths.size);
		expect(new Set(represented(board))).toEqual(snapshot.sourcePaths);
		expect(snapshot.cards.get('parent.md')!.displayedChildren).toEqual([]);
		snapshot.cards.get('second.md')!.status = 'To Do';
		snapshot.cards.get('second.md')!.actualGroupValue = { kind: 'scalar', value: 'To Do' };
		expect(buildBoard(snapshot, config).cards.get('second.md')!.displayedParentPath).toBe('parent.md');
	});
	it('flat mode gives every card its own column and retains parent identity without mutating nested results', () => {
		const { config, snapshot } = fixture([
			{ path: 'parent.md', key: 'A-1' },
			{ path: 'child.md', key: 'A-2', parent: 'A-1', status: 'Done' },
		]);
		const nested = buildBoard(snapshot, config);
		config.subtaskMode = 'flat';
		const flat = buildBoard(snapshot, config);
		expect(flat.columns.slice(0, 2).map((column) => column.cardIds)).toEqual([['parent.md'], ['child.md']]);
		expect(flat.cards.get('child.md')).toMatchObject({ parentKey: 'A-1', parentRef: { filePath: 'parent.md' } });
		expect(flat.cards.get('child.md')!.displayedParentPath).toBeUndefined();
		expect(flat.columns.every((column) => column.nestedCount === 0)).toBe(true);
		expect(nested.cards.get('parent.md')!.displayedChildren).toEqual(['child.md']);
	});
	it('resolves identical keys only within the same connection and never guesses among duplicate parents', () => {
		const { config, snapshot } = fixture([
			{ path: 'a.md', key: 'P-1' },
			{ path: 'b.md', key: 'P-1', connection: 'b' },
			{ path: 'b-child.md', key: 'C-1', parent: 'P-1', connection: 'b' },
			{ path: 'a-duplicate.md', key: 'P-1' },
			{ path: 'a-child.md', key: 'C-2', parent: 'P-1' },
			{ path: 'unknown.md', key: 'C-3', parent: 'P-1', connection: null },
		]);
		const board = buildBoard(snapshot, config);
		expect(board.cards.get('b.md')!.displayedChildren).toEqual(['b-child.md']);
		expect(board.cards.get('a-child.md')!.parentWarning).toBe('ambiguous-parent');
		expect(board.cards.get('unknown.md')!.parentWarning).toBe('unresolved-parent');
		expect(new Set(represented(board))).toEqual(snapshot.sourcePaths);
		expect(represented(board)).toHaveLength(snapshot.sourcePaths.size);
	});
	it('uses current membership rather than a stale scoped index, keeping orphans/self/cycles as explained roots', () => {
		const { config, snapshot } = fixture([
			{ path: 'filtered.md', key: 'P-1' },
			{ path: 'orphan.md', key: 'C-1', parent: 'P-1' },
			{ path: 'self.md', key: 'S-1', parent: 'S-1' },
			{ path: 'cycle-a.md', key: 'A-1', parent: 'B-1' },
			{ path: 'cycle-b.md', key: 'B-1', parent: 'A-1' },
			{ path: 'descendant.md', key: 'D-1', parent: 'A-1' },
		]);
		snapshot.sourcePaths.delete('filtered.md');
		const board = buildBoard(snapshot, config);
		expect(board.cards.has('filtered.md')).toBe(false);
		expect(board.cards.get('orphan.md')!.parentWarning).toBe('missing-parent');
		expect(board.cards.get('self.md')!.parentWarning).toBe('self-parent');
		for (const path of ['cycle-a.md', 'cycle-b.md']) {
			expect(board.cards.get(path)!.parentWarning).toBe('cyclic-parent');
			expect(board.cards.get(path)!.displayedParentPath).toBeUndefined();
		}
		expect(board.cards.get('cycle-a.md')!.displayedChildren).toEqual(['descendant.md']);
		expect(represented(board)).toHaveLength(snapshot.sourcePaths.size);
		expect(new Set(represented(board))).toEqual(snapshot.sourcePaths);
	});
	it('handles a deep chain without recursive graph traversal', () => {
		const { config, snapshot } = fixture(
			Array.from({ length: 4000 }, (_, index) => ({
				path: `${index}.md`,
				key: `A-${index + 1}`,
				...(index ? { parent: `A-${index}` } : {}),
			})),
		);
		const board = buildBoard(snapshot, config);
		expect(board.columns[0]).toMatchObject({ cardIds: ['0.md'], totalCount: 4000, nestedCount: 3999 });
		expect(represented(board)).toHaveLength(4000);
	});
	it('projects persisted text before parent lookup without changing recovery membership or retaining filtered pending cards', () => {
		const { config, snapshot } = fixture([
			{ path: 'parent.md', key: 'P-1' },
			{ path: 'child.md', key: 'C-1', parent: 'P-1' },
		]);
		const parent = snapshot.cards.get('parent.md')!;
		Object.assign(parent, { pending: { reason: 'outcome-unknown' } });
		const child = snapshot.cards.get('child.md')!;
		child.summary = 'Searchable child';
		child.properties = [{ property: 'note.labels', value: ['SpecificTag', 'Other'] }];
		for (const text of [' c-1 ', 'SEARCHABLE', 'specifictag']) {
			config.filters.text = text;
			const board = buildBoard(snapshot, config);
			expect(represented(board)).toEqual(['child.md']);
			expect(board.cards.get('child.md')!.parentWarning).toBe('missing-parent');
			expect(board.sourcePaths).toEqual(new Set(['child.md']));
			expect([...board.scopedIssues.values()]).toEqual([['child.md']]);
		}
		expect(snapshot.sourcePaths).toEqual(new Set(['parent.md', 'child.md']));
		expect(snapshot.cards.get('parent.md')!.pending).not.toBeNull();
		expect(snapshot.cards.get('child.md')!.parentWarning).toBeUndefined();
		config.filters.text = '';
		expect(buildBoard(snapshot, config).cards.get('parent.md')!.displayedChildren).toEqual(['child.md']);
	});
});
