import { describe, expect, it } from 'vitest';
import { BasesViewConfig } from '../../__mocks__/obsidian';
import {
	defaultBoardConfig,
	parseBoardConfig,
	normalizeProperty,
	getGrouping,
	getPropertyOrder,
	patchBoardConfig,
	resetLegacyGroupOrder,
	setGrouping,
} from '../../../src/kanban/boardConfig';

const column = (id: string, value: string | number | boolean) => ({
	id,
	value,
	label: String(value),
	collapsed: false,
	wipLimit: null,
});
describe('saved board contract', () => {
	it('provides isolated defaults, normalized status and the tags role alias', () => {
		const a = defaultBoardConfig();
		expect(a.fields).toEqual({
			key: 'note.key',
			summary: 'note.summary',
			status: 'note.status',
			parent: 'note.parent_key',
			assignee: 'note.assignee',
			type: 'note.issuetype',
			labels: 'note.labels',
		});
		expect(parseBoardConfig(undefined).readOnly).toBe(false);
		expect(normalizeProperty('status')).toBe('note.status');
		expect(normalizeProperty('note.status')).toBe('note.status');
		expect(normalizeProperty('file.name')).toBe('file.name');
		a.fields.labels = 'tags';
		expect(parseBoardConfig(JSON.stringify(a)).config.fields.labels).toBe('note.tags');
		expect(defaultBoardConfig().fields.labels).toBe('note.labels');
	});
	it('adapts native grouping/order without changing native configuration', () => {
		const native = new BasesViewConfig({
			groupBy: { property: 'status', direction: 'DESC' },
			order: ['summary', 'key', 'priority', 'priority', 'status'],
			sort: ['native'],
			filters: ['source'],
			other: 42,
		});
		expect(native.get('groupBy')).toBeUndefined();
		expect(getGrouping(native, defaultBoardConfig())).toEqual({ property: 'note.status', direction: 'DESC' });
		setGrouping(native, 'assignee', defaultBoardConfig());
		expect(getGrouping(native, defaultBoardConfig())).toEqual({ property: 'note.assignee', direction: 'DESC' });
		expect(getPropertyOrder(native, defaultBoardConfig())).toEqual(['note.priority', 'note.status']);
		patchBoardConfig(native, (board) => {
			board.fields.labels = 'note.tags';
		});
		expect(native.get('filters')).toEqual(['source']);
		expect(native.get('order')).toEqual(['summary', 'key', 'priority', 'priority', 'status']);
		expect(native.get('sort')).toEqual(['native']);
		expect(native.get('other')).toBe(42);
		expect(typeof native.get('jiraKanban')).toBe('string');
	});
	it('warns on malformed/invalid config and never overwrites future or invalid data', () => {
		for (const value of ['{', '{}', JSON.stringify({ ...defaultBoardConfig(), fields: { key: 8 } })]) {
			expect(parseBoardConfig(value)).toMatchObject({ readOnly: true, warning: 'invalid-config' });
		}
		const future = JSON.stringify({ schemaVersion: 99, newSetting: true });
		const native = new BasesViewConfig({ jiraKanban: future });
		expect(parseBoardConfig(future)).toMatchObject({ readOnly: true, warning: 'future-schema' });
		expect(() => patchBoardConfig(native, () => {})).toThrow();
		expect(native.get('jiraKanban')).toBe(future);
	});
	it('rejects duplicate/reserved IDs and empty values, distinguishing typed scalars', () => {
		for (const columns of [
			[column('same', 1), column('same', '1')],
			[column('__jira_unlisted', 'x')],
			[column('empty', '')],
			[column('a', 'x'), column('b', 'x')],
		]) {
			expect(
				parseBoardConfig(JSON.stringify({ ...defaultBoardConfig(), columnsByProperty: { status: columns } }))
					.readOnly,
			).toBe(true);
		}
		expect(
			parseBoardConfig(
				JSON.stringify({
					...defaultBoardConfig(),
					columnsByProperty: { status: [column('n', 1), column('s', '1'), column('b', false)] },
				}),
			).readOnly,
		).toBe(false);
	});
	it('patches the latest config and retains independent property definitions', () => {
		const native = new BasesViewConfig();
		patchBoardConfig(native, (b) => {
			b.columnsByProperty['note.status'] = [column('todo', 'To Do')];
		});
		patchBoardConfig(native, (b) => {
			b.fields.labels = 'note.tags';
			b.columnsByProperty['note.assignee'] = [column('alice', 'Alice')];
		});
		patchBoardConfig(native, (b) => {
			b.columnsByProperty['note.status'][0].collapsed = true;
		});
		const saved = parseBoardConfig(native.get('jiraKanban')).config;
		expect(saved.fields.labels).toBe('note.tags');
		expect(saved.columnsByProperty['note.assignee'][0].value).toBe('Alice');
		expect(saved.columnsByProperty['note.status'][0].collapsed).toBe(true);
	});
	it('clears only legacy groupOrder and signals that fresh query data is required', () => {
		const native = new BasesViewConfig({ groupOrder: ['Done'], filters: 'source' });
		expect(resetLegacyGroupOrder(native)).toBe(true);
		expect(native.get('groupOrder')).toBeUndefined();
		expect(resetLegacyGroupOrder(native)).toBe(false);
		expect(native.get('filters')).toBe('source');
	});
	it('resets the separate native groupOrder on modern hosts without rewriting unrelated options', () => {
		const options = new BasesViewConfig({ filters: 'source', jiraKanban: 'saved' });
		const native = {
			get: options.get.bind(options),
			set: options.set.bind(options),
			groupOrder: ['Done'] as string[] | null,
			setGroupOrder(order: null) {
				this.groupOrder = order;
			},
		};
		expect(resetLegacyGroupOrder(native)).toBe(true);
		expect(native.groupOrder).toBeNull();
		expect(resetLegacyGroupOrder(native)).toBe(false);
		expect(options.get('filters')).toBe('source');
		expect(options.get('jiraKanban')).toBe('saved');
	});
});
