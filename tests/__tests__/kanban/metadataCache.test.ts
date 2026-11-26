import { describe, expect, it, vi } from 'vitest';
import { MetadataCache } from '../../../src/kanban/metadataCache';
import { captureRequestContext, resolveContextConnection } from '../../../src/tools/kanbanConnection';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';

function setup() {
	const connections = structuredClone(DEFAULT_SETTINGS.connections);
	connections[0].connectionId = 'a';
	connections[0].jiraUrl = 'https://jira.invalid';
	let now = 0;
	const cache = new MetadataCache(
		(context) => {
			resolveContextConnection(connections, context);
		},
		() => now,
		2,
	);
	const context = () => captureRequestContext(connections, 'a');
	return {
		cache,
		connections,
		context,
		tick: (ms: number) => {
			now += ms;
		},
	};
}
describe('session metadata hints', () => {
	it('starts TTL after a slow response, retaining a single in-flight read', async () => {
		const h = setup();
		let release!: (value: string[]) => void;
		const load = vi.fn(
			() =>
				new Promise<string[]>((resolve) => {
					release = resolve;
				}),
		);
		const a = h.cache.read(h.context(), 'slow', load, 10);
		await Promise.resolve();
		h.tick(50);
		const b = h.cache.read(h.context(), 'slow', load, 10);
		release(['ok']);
		await Promise.all([a, b]);
		expect(load).toHaveBeenCalledTimes(1);
		h.tick(9);
		await h.cache.read(h.context(), 'slow', load, 10);
		expect(load).toHaveBeenCalledTimes(1);
	});
	it('deduplicates in-flight requests across captured contexts and isolates returned objects', async () => {
		const h = setup(),
			load = vi.fn(async () => [{ id: 'one' }]);
		const [a, b] = await Promise.all([
			h.cache.read(h.context(), 'types', load),
			h.cache.read(h.context(), 'types', load),
		]);
		a[0].id = 'changed';
		expect(b).toEqual([{ id: 'one' }]);
		expect(load).toHaveBeenCalledTimes(1);
	});
	it('expires, forces fresh reads and evicts oldest resources at capacity', async () => {
		const h = setup(),
			load = vi.fn(async () => load.mock.calls.length);
		await h.cache.read(h.context(), 'a', load, 10);
		h.tick(10);
		await h.cache.read(h.context(), 'a', load, 10);
		await h.cache.read(h.context(), 'a', load, 10, true);
		await h.cache.read(h.context(), 'b', load);
		await h.cache.read(h.context(), 'c', load);
		await h.cache.read(h.context(), 'a', load);
		expect(load).toHaveBeenCalledTimes(6);
	});
	it('does not retain errors or reuse metadata after credentials change', async () => {
		const h = setup(),
			load = vi.fn(async () => ['ok']);
		await expect(
			h.cache.read(h.context(), 'bad', async () => {
				throw Error('failed');
			}),
		).rejects.toThrow('failed');
		expect(await h.cache.read(h.context(), 'bad', load)).toEqual(['ok']);
		const old = h.context();
		h.connections[0].apiToken = 'rotated';
		await expect(h.cache.read(old, 'bad', load)).rejects.toThrow('connection-changed');
		await h.cache.read(h.context(), 'bad', load);
		expect(load).toHaveBeenCalledTimes(2);
	});
	it('rejects late results after account changes or disposal', async () => {
		const h = setup();
		let release!: (value: string[]) => void;
		const pending = h.cache.read(
			h.context(),
			'a',
			() =>
				new Promise<string[]>((resolve) => {
					release = resolve;
				}),
		);
		await Promise.resolve();
		h.connections[0].username = 'other';
		release(['old']);
		await expect(pending).rejects.toThrow('connection-changed');
		h.cache.dispose();
		await expect(h.cache.read(h.context(), 'a', async () => [])).rejects.toThrow('connection-unavailable');
	});
	it('clears cached connection hints explicitly', async () => {
		const h = setup(),
			load = vi.fn(async () => []);
		await h.cache.read(h.context(), 'a', load);
		h.cache.clear(h.context());
		await h.cache.read(h.context(), 'a', load);
		expect(load).toHaveBeenCalledTimes(2);
	});
});
