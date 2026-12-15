import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestUrl } from 'obsidian';
import { moveHarness } from '../kanban/moveFixtures';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { fetchIssue } from '../../../src/api/issues';
import { prepareRelatedIssues } from '../../../src/sync/relatedIssueResolver';
import { copyMappingInput } from '../../../src/tools/mappingInput';
import { previewPolicy } from '../../../src/settings/mappings/preview/policy';
import type { RelatedMappingConfigV1 } from '../../../src/interfaces/relatedIssueMapping';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const config: RelatedMappingConfigV1 = {
	schemaVersion: 1,
	sources: [{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } }],
};
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
});
function fixture() {
	const h = moveHarness();
	owned.push(h.dispose);
	const context = captureRequestContext(h.settings.connections, 'a');
	return { ...h, context };
}
describe('related issue preparation', () => {
	it('accepts 100 relations across 20 keys, deduplicates per operation only', async () => {
		const h = fixture();
		h.remote.set('MAIN-1', {
			issuelinks: Array.from({ length: 100 }, (_, i) => ({
				type: { id: '1', name: 'Relates' },
				outwardIssue: { key: `ITEM-${(i % 20) + 1}` },
			})),
		});
		const main = await fetchIssue(h.plugin, 'MAIN-1', h.context, ['*all']);
		for (const value of ['one', 'two']) {
			h.remote.set('ITEM-1', { summary: value });
			const prepared = await prepareRelatedIssues(h.plugin, main, { a: config, b: config }, h.context);
			const source = prepared.snapshots.a.sources.source;
			expect(source.state === 'ready' && source.issues.length).toBe(20);
			expect(source.state === 'ready' && source.issues[0].fields.summary).toBe(value);
		}
		expect(h.ledger).toHaveLength(41);
	});
	it('rejects inputs beyond each evaluation budget', () => {
		const deep = Array.from({ length: previewPolicy.inputDepth + 1 }).reduce<unknown>((value) => [value], null);
		for (const value of [deep, Array(previewPolicy.inputNodes).fill(null), 'x'.repeat(previewPolicy.inputBytes)])
			expect(() => copyMappingInput(value, previewPolicy)).toThrow('input-limit');
	});
	it('does not resume queued operations or session authentication after unload', async () => {
		const h = fixture();
		h.settings.connections[0].authMethod = 'session';
		h.settings.connections[0].sessionCookie = 'temporary';
		h.settings.connections[0].password = 'fixture';
		const context = captureRequestContext(h.settings.connections, 'a');
		h.remote.set('MAIN-1', {
			issuelinks: [1, 2, 3].map((i) => ({
				type: { id: '1', name: 'Relates' },
				outwardIssue: { key: `ITEM-${i}` },
			})),
		});
		const main = await fetchIssue(h.plugin, 'MAIN-1', context, ['*all']);
		let calls = 0;
		h.http.mockImplementation(async () => {
			calls++;
			h.dispose();
			return { status: 401, json: {} } as never;
		});
		await expect(prepareRelatedIssues(h.plugin, main, { a: config }, context)).rejects.toThrow('stale-context');
		expect(calls).toBeLessThanOrEqual(2);
	});
	it('fails closed on operation-wide source/relation budgets without partial GETs', async () => {
		const h = fixture();
		for (const count of [21, 101]) {
			h.remote.set('ENG-101', {
				issuelinks: Array.from({ length: count }, (_, n) => ({
					type: { id: '1', name: 'Relates' },
					outwardIssue: { key: `ANA-${n + 1}` },
				})),
			});
			const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
			const offset = h.ledger.length;
			const result = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context);
			expect(result.snapshots.a.sources.source).toMatchObject({ state: 'failed', reason: 'source-limit' });
			expect(h.ledger).toHaveLength(offset);
		}
	});
	it('treats a self link as the original full main, without recursive fetch', async () => {
		const h = fixture();
		h.remote.set('ENG-101', {
			issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ENG-101' } }],
		});
		const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
		const result = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context);
		expect(result.snapshots.a.sources.source).toMatchObject({ state: 'ready', issues: [{ key: 'ENG-101' }] });
		expect(h.ledger).toHaveLength(1);
	});
	it('halts queued issue dispatches after authentication failure and rejects mismatched identities', async () => {
		const h = fixture();
		h.remote.set('ENG-101', {
			issuelinks: [1, 2, 3].map((n) => ({
				type: { id: '1', name: 'Relates' },
				outwardIssue: { key: `ANA-${n}` },
			})),
		});
		const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
		const http = vi.mocked(requestUrl);
		http.mockResolvedValue({ status: 401, json: {} } as never);
		const result = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context);
		expect(result.snapshots.a.sources.source).toMatchObject({ state: 'failed', reason: 'auth-failed' });
		expect(http.mock.calls.filter(([p]) => p.url.includes('/issue/ANA'))).toHaveLength(2);
		http.mockResolvedValue({ status: 200, json: { key: 'FOREIGN-1', fields: {} } } as never);
		const mismatch = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context);
		expect(mismatch.snapshots.a.sources.source).toMatchObject({ state: 'failed', reason: 'identity-mismatch' });
	});
	it('upgrades unproven main and deduplicates reads across records in the captured scope', async () => {
		const h = fixture();
		h.remote.set('ENG-101', {
			issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ANA-201' } }],
		});
		const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['summary']);
		const result = await prepareRelatedIssues(h.plugin, main, { a: config, b: config }, h.context);
		expect(h.ledger.filter((r) => r.key === 'ENG-101')).toHaveLength(2);
		expect(h.ledger.filter((r) => r.key === 'ANA-201')).toHaveLength(1);
		expect(result.snapshots.a.sources.source).toMatchObject({ state: 'ready', issues: [{ key: 'ANA-201' }] });
		expect(h.ledger.every((r) => r.method === 'get' && r.url.startsWith(h.context.expectedBaseUrl))).toBe(true);
	});
	it('distinguishes confirmed empty links from missing fields on proven full GET', async () => {
		const h = fixture();
		for (const [fields, expected] of [
			[{ issuelinks: [] }, 'ready'],
			[{ summary: 'no links field' }, 'failed'],
		] as const) {
			h.remote.set('ENG-101', fields);
			const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
			const result = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context);
			expect(result.snapshots.a.sources.source.state).toBe(expected);
		}
	});
	it('retains physical permits after logical deadline and dispatches no stale queued reads', async () => {
		const h = fixture();
		h.remote.set('ENG-101', {
			issuelinks: [1, 2, 3].map((n) => ({
				type: { id: '1', name: 'Relates' },
				outwardIssue: { key: `ANA-${n}` },
			})),
		});
		const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
		let release!: () => void;
		const pending = new Promise<void>((r) => {
			release = r;
		});
		h.delay(() => pending);
		const first = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context, { deadlineMs: 15 });
		expect(first.snapshots.a.sources.source).toMatchObject({ state: 'failed', reason: 'deadline' });
		expect(h.ledger.filter((r) => r.key.startsWith('ANA'))).toHaveLength(2);
		const second = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context, { deadlineMs: 15 });
		expect(second.snapshots.a.sources.source).toMatchObject({ state: 'failed', reason: 'deadline' });
		expect(h.ledger.filter((r) => r.key.startsWith('ANA'))).toHaveLength(2);
		release();
		await new Promise((r) => setTimeout(r, 10));
		expect(h.ledger.filter((r) => r.key.startsWith('ANA'))).toHaveLength(2);
	});
	it('keeps bounded HTTP observations separate from failed collection', async () => {
		const h = fixture();
		h.remote.set('ENG-101', {
			issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ANA-1' } }],
		});
		const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
		vi.mocked(requestUrl).mockResolvedValue({ status: 429, json: {}, headers: { 'Retry-After': '10' } } as never);
		const observe = vi.fn();
		const result = await prepareRelatedIssues(h.plugin, main, { a: config }, h.context, { observe });
		expect(result.snapshots.a.sources.source).toMatchObject({ state: 'failed', reason: 'http-failed' });
		expect(observe).toHaveBeenCalledWith(expect.objectContaining({ status: 429 }));
	});
});
