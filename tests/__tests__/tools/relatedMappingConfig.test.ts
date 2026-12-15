import { describe, expect, it } from 'vitest';
import { relatedConfigState } from '../../../src/tools/relatedMappingConfig';

const link = (alias = 'source') => ({
	alias,
	selector: { kind: 'link', typeName: 'Relates', direction: 'outward' },
});
const config = (...sources: unknown[]) => ({ schemaVersion: 1, sources });

describe('related metadata', () => {
	it('distinguishes absent from malformed present payloads without normalizing', () => {
		expect(relatedConfigState()).toEqual({ state: 'legacy' });
		for (const raw of [null, {}, false, { schemaVersion: 2, sources: [link()] }, config()]) {
			const state = relatedConfigState(raw);
			expect(state.state).toBe('unavailable');
			if (state.state === 'unavailable') expect(state.raw).toBe(raw);
		}
	});
	it('accepts all declared selectors and exactly four sources', () => {
		const raw = config(
			link(),
			{ alias: 'incoming', selector: { kind: 'link', typeName: 'Relates', direction: 'inward' } },
			{ alias: 'parent', selector: { kind: 'parent' } },
			{ alias: 'children', selector: { kind: 'subtasks' } },
		);
		expect(relatedConfigState(raw).state).toBe('ready');
		expect(relatedConfigState(config(...raw.sources, link('fifth'))).state).toBe('unavailable');
	});
	it('rejects unknown keys, unsafe/duplicate aliases, bad types and directions', () => {
		for (const raw of [
			{ ...config(link()), extra: 1 },
			config({ ...link(), extra: true }),
			config({ alias: 'a', selector: { kind: 'parent', typeName: 'x' } }),
			...['constructor', '__proto__', 'prototype', '1alias', 'a.b', 'a'.repeat(33)].map((a) => config(link(a))),
			config(link(), link()),
			config({ alias: 'a', selector: { kind: 'link', typeName: '', direction: 'outward' } }),
			config({ alias: 'a', selector: { kind: 'link', typeName: 'x'.repeat(129), direction: 'outward' } }),
			config({ alias: 'a', selector: { kind: 'link', typeName: 'Relates', direction: 'both' } }),
		])
			expect(relatedConfigState(raw).state).toBe('unavailable');
	});
	it('has deterministic signatures without changing exact authored strings or source order', () => {
		const raw = config(link());
		const reversedKeys = {
			sources: [{ selector: { direction: 'outward', typeName: 'Relates', kind: 'link' }, alias: 'source' }],
			schemaVersion: 1,
		};
		const a = relatedConfigState(raw),
			b = relatedConfigState(reversedKeys);
		expect(a).toEqual(b);
		expect(raw.sources[0]).toEqual(link());
		expect(
			relatedConfigState(
				config({ alias: 'a', selector: { kind: 'link', typeName: ' Relates ', direction: 'outward' } }),
			).state,
		).toBe('ready');
	});
});
