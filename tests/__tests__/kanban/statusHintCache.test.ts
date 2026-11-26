import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchStatusHints } from '../../../src/api/issues';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { invalidateMetadata, metadataCache } from '../../../src/kanban/metadataCache';
import { moveHarness } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
afterEach(() => vi.restoreAllMocks());
function setup() {
	const h = moveHarness();
	for (const [key, value] of [
		['BOARD-1', 'filled-A'],
		['BOARD-2', null],
		['BOARD-3', 'filled-C'],
	] as const)
		h.remote.set(key, {
			project: { id: '100' },
			issuetype: { id: 'task' },
			status: { id: '1', name: 'To Do' },
			customfield_10001: value,
		});
	const original = h.http.getMockImplementation()!;
	h.http.mockImplementation(async (request) => {
		const response = await original(request);
		if (request.url.includes('/transitions')) {
			const detailed = new URL(request.url).searchParams.get('expand') === 'transitions.fields';
			return {
				...response,
				json: {
					transitions: [
						{
							id: 'finish',
							name: 'Finish',
							to: { id: '4', name: 'Done' },
							hasScreen: true,
							...(detailed
								? {
										fields: {
											customfield_10001: {
												required: true,
												name: 'Commit',
												schema: { type: 'string' },
												operations: ['set'],
											},
										},
									}
								: {}),
						},
					],
				},
			};
		}
		return response;
	});
	const context = () => captureRequestContext(h.plugin.settings.connections, 'a');
	const reads = () => h.ledger.filter((row) => row.url.includes('/transitions'));
	return { ...h, context, reads };
}
describe('project/type transition schemas and per-issue facts', () => {
	it('coalesces a cold shared metadata read across two different issues', async () => {
		const h = setup();
		await Promise.all(['BOARD-1', 'BOARD-2'].map((key) => fetchStatusHints(h.plugin, key, h.context(), 1)));
		expect(h.reads().filter((r) => new URL(r.url).searchParams.has('expand'))).toHaveLength(1);
		expect(h.reads().filter((r) => !new URL(r.url).searchParams.has('expand'))).toHaveLength(1);
	});
	it('shares expanded metadata, but keeps the second issue identity, availability and values distinct', async () => {
		const h = setup();
		const a = await fetchStatusHints(h.plugin, 'BOARD-1', h.context(), 1);
		const b = await fetchStatusHints(h.plugin, 'BOARD-2', h.context(), 9);
		expect(h.reads().map((r) => new URL(r.url).searchParams.get('expand'))).toEqual(['transitions.fields', null]);
		expect(a.issue.fields.customfield_10001).toBe('filled-A');
		expect(b.issue.fields.customfield_10001).toBeNull();
		expect(b.offers[0]).toMatchObject({
			issueKey: 'BOARD-2',
			generation: 9,
			fields: { customfield_10001: { required: true } },
		});
		const schema = await metadataCache(h.plugin).peek(
			h.context(),
			'transition-schema:' + JSON.stringify(['100', 'task', '1']),
		);
		expect(JSON.stringify(schema)).not.toContain('filled-A');
		const before = h.ledger.length;
		await fetchStatusHints(h.plugin, 'BOARD-2', h.context(), 10);
		expect(h.ledger).toHaveLength(before);
		await fetchStatusHints(h.plugin, 'BOARD-2', h.context(), 11, true);
		expect(new URL(h.reads().at(-1)!.url).searchParams.get('expand')).toBe('transitions.fields');
	});
	it('does not share schemas across issue types, projects, source statuses or accounts', async () => {
		const h = setup();
		await fetchStatusHints(h.plugin, 'BOARD-1', h.context(), 1);
		h.remote.get('BOARD-2')!.issuetype = { id: 'bug' };
		await fetchStatusHints(h.plugin, 'BOARD-2', h.context(), 1);
		h.remote.get('BOARD-3')!.project = { id: 'other' };
		await fetchStatusHints(h.plugin, 'BOARD-3', h.context(), 1);
		h.remote.set('BOARD-4', {
			project: { id: '100' },
			issuetype: { id: 'task' },
			status: { id: '2', name: 'In Progress' },
		});
		await fetchStatusHints(h.plugin, 'BOARD-4', h.context(), 1);
		await fetchStatusHints(h.plugin, 'BOARD-1', captureRequestContext(h.plugin.settings.connections, 'b'), 1);
		expect(h.reads().every((r) => new URL(r.url).searchParams.get('expand') === 'transitions.fields')).toBe(true);
	});
	it('keeps hints for 180 seconds, and expires both issue facts and shared metadata', async () => {
		const h = setup();
		let now = 0;
		vi.spyOn(Date, 'now').mockImplementation(() => now);
		await fetchStatusHints(h.plugin, 'BOARD-1', h.context(), 1);
		now = 179999;
		await fetchStatusHints(h.plugin, 'BOARD-1', h.context(), 2);
		expect(h.reads()).toHaveLength(1);
		now = 180000;
		await fetchStatusHints(h.plugin, 'BOARD-1', h.context(), 3);
		expect(h.reads()).toHaveLength(2);
		expect(h.reads().every((r) => new URL(r.url).searchParams.has('expand'))).toBe(true);
	});
	it('invalidates only changed issue facts, preserving shared definitions for other tasks', async () => {
		const h = setup(),
			context = h.context();
		await fetchStatusHints(h.plugin, 'BOARD-1', context, 1);
		invalidateMetadata(h.plugin, context, 'BOARD-1');
		await fetchStatusHints(h.plugin, 'BOARD-2', h.context(), 1);
		expect(new URL(h.reads()[1].url).searchParams.has('expand')).toBe(false);
		await fetchStatusHints(h.plugin, 'BOARD-1', context, 2);
		expect(new URL(h.reads()[2].url).searchParams.has('expand')).toBe(false);
	});
	it('never borrows an unavailable action from the other issue', async () => {
		const h = setup();
		await fetchStatusHints(h.plugin, 'BOARD-1', h.context(), 1);
		const original = h.http.getMockImplementation()!;
		h.http.mockImplementation(async (request) => {
			const response = await original(request);
			return request.url.includes('/issue/BOARD-2/transitions')
				? { ...response, json: { transitions: [] } }
				: response;
		});
		expect((await fetchStatusHints(h.plugin, 'BOARD-2', h.context(), 1)).offers).toEqual([]);
		expect(new URL(h.reads()[1].url).searchParams.has('expand')).toBe(false);
	});
});
