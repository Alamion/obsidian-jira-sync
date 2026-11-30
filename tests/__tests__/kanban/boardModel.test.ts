import { describe, expect, it } from 'vitest';
import {
	App,
	BasesEntry,
	BasesEntryGroup,
	BasesQueryResult,
	StringValue,
	NullValue,
	NumberValue,
	BooleanValue,
	ListValue,
} from '../../__mocks__/obsidian';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';
import { buildBoard, snapshotResults } from '../../../src/kanban/boardModel';

function fixture() {
	const app = new App();
	const config = defaultBoardConfig();
	config.columnsByProperty['note.status'] = ['To Do', 'Review', 'Done', 'done', 'null', 1, '1', false].map(
		(value, i) => ({ id: `c${i}`, value, label: String(value), collapsed: i === 0, wipLimit: null }),
	);
	const values = [
		new StringValue('To Do'),
		new StringValue('Blocked'),
		new NullValue(),
		new StringValue(''),
		new StringValue('Done'),
		new StringValue('done'),
		new StringValue('null'),
		new NumberValue(1),
		new StringValue('1'),
		new BooleanValue(false),
		new ListValue([new StringValue('To Do'), new StringValue('Done')]),
	];
	const entries = values.map(
		(status, i) =>
			new BasesEntry(app.vault.seedFile(`issues/${i}.md`), {
				status,
				key: new StringValue(i < 2 ? 'DUP-1' : `KEY-${i}`),
				summary: new StringValue(`Summary ${i}`),
			}),
	);
	return { app, config, entries };
}
describe('board conservation', () => {
	it('keeps empty columns/fallback buckets and exact typed/case identities', () => {
		const { config, entries } = fixture();
		const data = new BasesQueryResult(
			entries,
			entries.map((e) => new BasesEntryGroup(e.values.status, [e])),
		);
		const board = buildBoard(snapshotResults(data, config, 'note.status', []), config);
		expect(board.columns.map((c) => c.label)).toEqual([
			'To Do',
			'Review',
			'Done',
			'done',
			'null',
			'1',
			'1',
			'false',
			'unlisted',
			'no-value',
		]);
		expect(board.columns[1].totalCount).toBe(0);
		expect(board.columns[0]).toMatchObject({ collapsed: true, totalCount: 1, cardIds: ['issues/0.md'] });
		expect(board.columns.find((c) => c.kind === 'unlisted')?.cardIds).toEqual(['issues/1.md', 'issues/10.md']);
		expect(board.columns.find((c) => c.kind === 'no-value')?.cardIds).toEqual(['issues/2.md', 'issues/3.md']);
		expect(board.columns.slice(2, 8).map((c) => c.cardIds)).toEqual([
			['issues/4.md'],
			['issues/5.md'],
			['issues/6.md'],
			['issues/7.md'],
			['issues/8.md'],
			['issues/9.md'],
		]);
	});
	it('covers incomplete groupedData once, preserving native data order when merging', () => {
		const { config, entries } = fixture();
		const ordered = [...entries].reverse();
		const data = new BasesQueryResult(ordered, [
			new BasesEntryGroup(new StringValue('To Do'), [entries[0], entries[10]]),
			new BasesEntryGroup(new StringValue('Done'), [entries[10], entries[4]]),
		]);
		const board = buildBoard(snapshotResults(data, config, 'note.status', []), config);
		const paths = board.columns.flatMap((c) => c.cardIds);
		expect(paths.length).toBe(entries.length);
		expect(new Set(paths)).toEqual(new Set(entries.map((e) => e.file.path)));
		expect(board.columns.find((c) => c.kind === 'unlisted')?.cardIds).toEqual(['issues/10.md', 'issues/1.md']);
	});
	it('does not retain mutable Values/entries, and indexes duplicates without losing cards', () => {
		const { config, entries } = fixture();
		config.connectionBindings = entries
			.slice(0, 2)
			.map((e) => ({ path: e.file.path, issueKey: 'DUP-1', connectionId: 'connection-a' }));
		const snapshot = snapshotResults(new BasesQueryResult(entries), config, 'note.status', ['note.status']);
		entries[0].values.summary.value = 'changed behind snapshot';
		entries[0].values.status.value = 'Done';
		expect(snapshot.cards.get('issues/0.md')?.summary).toBe('Summary 0');
		expect(snapshot.cards.get('issues/0.md')?.actualGroupValue).toEqual({ kind: 'scalar', value: 'To Do' });
		expect([...snapshot.scopedIssues.values()]).toContainEqual(['issues/0.md', 'issues/1.md']);
		expect(snapshot.sourcePaths.size).toBe(entries.length);
	});
	it('keeps missing-key cards visible with basename summary and an empty source still has buckets', () => {
		const { app, config } = fixture();
		const board = buildBoard(
			snapshotResults(
				new BasesQueryResult([new BasesEntry(app.vault.seedFile('unknown.md'))]),
				config,
				'note.status',
				[],
			),
			config,
		);
		expect(board.cards.get('unknown.md')).toMatchObject({ issueKey: '', summary: 'unknown', issueRef: null });
		expect(board.columns.at(-1)?.cardIds).toEqual(['unknown.md']);
		expect(
			buildBoard(snapshotResults(new BasesQueryResult(), config, 'note.status', []), config).columns,
		).toHaveLength(10);
	});
});
