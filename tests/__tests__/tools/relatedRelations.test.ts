import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverRelatedRelations, relatedRelationCount } from '../../../src/tools/relatedRelations';
import { prepareRelatedIssues } from '../../../src/sync/relatedIssueResolver';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { fetchIssue } from '../../../src/api/issues';
import { moveHarness } from '../kanban/moveFixtures';
import type { RelatedSelector } from '../../../src/interfaces/relatedIssueMapping';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const link = { kind: 'link', typeName: 'Relates', direction: 'outward' } as const;
const relation = (key: string, side = 'outwardIssue', typeId = '1') => ({
	type: { id: typeId, name: 'Relates' },
	[side]: { key },
});
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((fn) => fn());
	vi.restoreAllMocks();
});

describe('one-hop relations', () => {
	it('selects direction/type, deduplicates and sorts without following nested relations', () => {
		const fields = {
			issuelinks: [relation('SRC-2'), relation('SRC-1'), relation('SRC-2'), relation('SRC-3', 'inwardIssue')],
		};
		expect(discoverRelatedRelations(fields, link).keys).toEqual(['SRC-1', 'SRC-2']);
		expect(discoverRelatedRelations(fields, { ...link, direction: 'inward' }).keys).toEqual(['SRC-3']);
		expect(discoverRelatedRelations(fields, link).relationsByKey['SRC-2']).toHaveLength(2);
	});
	it('rejects ambiguous link names even if only one direction has a matching target', () => {
		expect(() =>
			discoverRelatedRelations({ issuelinks: [relation('SRC-1'), relation('SRC-2', 'inwardIssue', '2')] }, link),
		).toThrow('ambiguous-type');
	});
	it('accepts absent/null parent and explicit empty collections, not omitted collections', () => {
		for (const fields of [{}, { parent: null }])
			expect(discoverRelatedRelations(fields, { kind: 'parent' }).keys).toEqual([]);
		expect(discoverRelatedRelations({ subtasks: [] }, { kind: 'subtasks' }).keys).toEqual([]);
		expect(discoverRelatedRelations({ issuelinks: [] }, link).keys).toEqual([]);
		for (const selector of [link, { kind: 'subtasks' } as const])
			expect(() => discoverRelatedRelations({}, selector)).toThrow('incomplete-main');
	});
	it.each([
		[{ parent: {} }, { kind: 'parent' }],
		[{ subtasks: [{}] }, { kind: 'subtasks' }],
		[{ subtasks: [{ key: 'http://foreign.invalid/1' }] }, { kind: 'subtasks' }],
		[{ subtasks: [{ key: 'SRC-1', id: 1 }] }, { kind: 'subtasks' }],
		[{ issuelinks: [{}] }, link],
	] as Array<[Record<string, unknown>, RelatedSelector]>)('rejects malformed entries %j', (fields, selector) => {
		expect(() => discoverRelatedRelations(fields, selector)).toThrow('invalid-relation');
	});
	it('rejects contradictory IDs within a collection', () => {
		expect(() =>
			discoverRelatedRelations(
				{
					subtasks: [
						{ key: 'SRC-1', id: '1' },
						{ key: 'SRC-1', id: '2' },
					],
				},
				{ kind: 'subtasks' },
			),
		).toThrow('identity-mismatch');
	});
	it('counts raw records including duplicate relations', () => {
		const fields = {
			parent: { key: 'SRC-1' },
			subtasks: [{ key: 'SRC-2' }],
			issuelinks: [relation('SRC-1'), relation('SRC-1')],
		};
		expect(
			['link', 'parent', 'subtasks'].map((kind) => relatedRelationCount(fields, kind as RelatedSelector['kind'])),
		).toEqual([2, 1, 1]);
	});
});

describe('shared prepared collections', () => {
	it('unions parent/subtasks/link reads across sources and records without recursion', async () => {
		const h = moveHarness();
		owned.push(h.dispose);
		const context = captureRequestContext(h.settings.connections, 'a');
		h.remote.set('MAIN-1', {
			parent: { key: 'SRC-1' },
			subtasks: [{ key: 'SRC-2' }, { key: 'MAIN-1' }],
			issuelinks: [relation('SRC-1')],
		});
		h.remote.set('SRC-1', { parent: { key: 'NEVER-1' }, subtasks: [{ key: 'NEVER-2' }] });
		const main = await fetchIssue(h.plugin, 'MAIN-1', context, ['*all']);
		const config = {
			schemaVersion: 1 as const,
			sources: [
				{ alias: 'parent', selector: { kind: 'parent' } as const },
				{ alias: 'children', selector: { kind: 'subtasks' } as const },
				{ alias: 'links', selector: link },
			],
		};
		const result = await prepareRelatedIssues(h.plugin, main, { first: config, second: config }, context);
		expect(result.snapshots.first.sources.parent).toMatchObject({ state: 'ready', issues: [{ key: 'SRC-1' }] });
		expect(result.snapshots.second.sources.children).toMatchObject({
			state: 'ready',
			issues: [{ key: 'MAIN-1' }, { key: 'SRC-2' }],
		});
		expect(h.ledger.map((row) => row.key).sort()).toEqual(['MAIN-1', 'SRC-1', 'SRC-2']);
		expect(h.ledger.every((row) => row.method === 'get')).toBe(true);
	});
	it('marks both sources failed on contradictory parent/link identity without reading the disputed issue', async () => {
		const h = moveHarness();
		owned.push(h.dispose);
		const context = captureRequestContext(h.settings.connections, 'a');
		h.remote.set('MAIN-1', {
			parent: { key: 'SRC-1', id: '2' },
			issuelinks: [{ ...relation('SRC-1'), outwardIssue: { key: 'SRC-1', id: '1' } }],
		});
		const main = await fetchIssue(h.plugin, 'MAIN-1', context, ['*all']);
		const result = await prepareRelatedIssues(
			h.plugin,
			main,
			{
				first: {
					schemaVersion: 1,
					sources: [
						{ alias: 'links', selector: link },
						{ alias: 'parent', selector: { kind: 'parent' } },
					],
				},
			},
			context,
		);
		expect(Object.values(result.snapshots.first.sources)).toEqual([
			{ state: 'failed', reason: 'identity-mismatch' },
			{ state: 'failed', reason: 'identity-mismatch' },
		]);
		expect(h.ledger).toHaveLength(1);
	});
});
