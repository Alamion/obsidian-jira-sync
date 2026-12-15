import { describe, expect, it, vi } from 'vitest';
import { relatedCompletionIndex, mappingCompletionMatches } from '../../../src/settings/mappings/completions';

describe('related data-only completions', () => {
	const ready = (issues: unknown[]) => ({ state: 'ready', issues });
	it('inserts real unnamed/named paths and never advertises a fake runtime root', () => {
		const snapshot = { sources: { source: ready([{ key: 'SRC-1', fields: { 'odd key': false } }]) } };
		const one = relatedCompletionIndex(snapshot, ['source']);
		expect(one.options.map((row) => row.label)).toContain('related.all()[0].fields["odd key"]');
		expect(one.options.map((row) => row.label)).toContain('related.one().fields');
		expect(mappingCompletionMatches(one, 'related').map((row) => row.label)).toEqual([
			'related.one()',
			'related.all()',
		]);
		expect(mappingCompletionMatches(one, 'related.all()').map((row) => row.label)).toEqual(['related.all()[0]']);
		const multi = relatedCompletionIndex(snapshot, ['source', 'parent']);
		expect(multi.options.map((row) => row.label)).toContain('related.all("source")[0].key');
		expect(multi.options.some((row) => row.label.startsWith('related_data'))).toBe(false);
	});
	it('never calls accessors/getters and drops fields from missing/failed snapshots', () => {
		const getter = vi.fn(() => 'forbidden');
		const fields = Object.defineProperty({ summary: 'ok' }, 'secret', { enumerable: true, get: getter });
		const index = relatedCompletionIndex(
			{ sources: { a: ready([{ fields }]), b: { state: 'failed', issues: [{ fields: { stale: 'no' } }] } } },
			['a', 'b'],
		);
		expect(index.options.some((row) => row.label.endsWith('.summary'))).toBe(true);
		expect(index.options.some((row) => row.label.includes('secret') || row.label.includes('stale'))).toBe(false);
		expect(getter).not.toHaveBeenCalled();
		expect(relatedCompletionIndex(undefined, []).options).toEqual([]);
	});
	it('reports depth and total option limits honestly', () => {
		const deep: Record<string, unknown> = {};
		let cursor = deep;
		for (let i = 0; i < 40; i++) cursor = cursor.child = {};
		const index = relatedCompletionIndex({ sources: { a: ready([{ fields: deep }]) } }, ['a']);
		expect(index.partial).toBe(true);
		const wide = relatedCompletionIndex(
			{
				sources: {
					a: ready([{ fields: Object.fromEntries(Array.from({ length: 50001 }, (_, i) => [`k${i}`, i])) }]),
				},
			},
			['a'],
		);
		expect(wide.options.length).toBeLessThanOrEqual(50000);
		expect(wide.partial).toBe(true);
	});
});
