import { afterEach, describe, expect, it, vi } from 'vitest';
import { RefreshBaselines, refreshHash, remoteUpdated } from '../../../src/kanban/refreshBaselines';
import { moveHarness } from './moveFixtures';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());
const entry = {
	key: 'exact-identity',
	contract: 'a'.repeat(64),
	contentHash: 'b'.repeat(64),
	updated: '2026-11-27T10:00:00.000Z',
};
describe('private refresh baseline persistence', () => {
	it('uses strong hashes and explicit timezone dates only', async () => {
		expect(await refreshHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
		expect(remoteUpdated('2026-11-27T12:00:00.000+0200')).toBe(entry.updated);
		expect(remoteUpdated('2026-11-27T10:00:00')).toBeNull();
		expect(remoteUpdated('no-date')).toBeNull();
	});
	it('disables digest optimization when Web Crypto is unavailable', async () => {
		vi.stubGlobal('crypto', {});
		expect(await refreshHash('abc')).toBeNull();
	});
	it('serializes concurrent additions without losing unrelated settings or recovery data', async () => {
		const h = moveHarness();
		const store = new RefreshBaselines(h.plugin);
		const before = structuredClone(h.settings.pendingKanbanSync);
		await Promise.all([store.put(entry, () => true), store.put({ ...entry, key: 'second' }, () => true)]);
		expect(store.get(entry.key)).toEqual(entry);
		expect(store.get('second')).toEqual({ ...entry, key: 'second' });
		expect(h.settings.pendingKanbanSync).toEqual(before);
		await store.forget(entry.key);
		expect(store.get(entry.key)).toBeUndefined();
		expect(new RefreshBaselines(h.plugin).get('second')).toBeDefined();
	});
	it.each([
		null,
		{},
		{ schemaVersion: 99, entries: [] },
		{ schemaVersion: 1, entries: [{ ...entry, contentHash: 'weak' }] },
		{ schemaVersion: 1, entries: [entry, entry] },
		{ schemaVersion: 1, entries: [entry], future: 'preserve' },
	])('preserves unknown or corrupt payloads without trusting or overwriting them', async (raw) => {
		const h = moveHarness();
		h.settings.kanbanRefreshBaselines = structuredClone(raw);
		const store = new RefreshBaselines(h.plugin);
		expect(store.get(entry.key)).toBeUndefined();
		await store.forget(entry.key);
		await store.put(entry, () => true);
		expect(h.settings.kanbanRefreshBaselines).toEqual(raw);
		expect(h.plugin.saveSettings).not.toHaveBeenCalled();
	});
	it('rechecks cancellation inside the settings queue', async () => {
		const h = moveHarness();
		const store = new RefreshBaselines(h.plugin);
		await expect(store.put(entry, () => false)).rejects.toThrow('stale-source');
		expect(store.get(entry.key)).toBeUndefined();
	});
	it('checkpoints 1000 optional entries with bounded saves rather than 1000 snapshots', async () => {
		const h = moveHarness(),
			store = new RefreshBaselines(h.plugin);
		const entries = Array.from({ length: 1000 }, (_, i) => ({ ...entry, key: `identity-${i}` }));
		const before = structuredClone(h.settings.pendingKanbanSync);
		const batch = await store.begin(new Set(entries.map((e) => e.key)), () => true);
		for (const value of entries) await batch.put(value, () => true);
		await batch.finish(() => true);
		expect(h.plugin.saveSettings).toHaveBeenCalledTimes(26);
		expect(h.settings.kanbanRefreshBaselines.entries).toHaveLength(1000);
		expect(h.settings.pendingKanbanSync).toEqual(before);
		h.plugin.saveSettings.mockClear();
		const repeat = await store.begin(new Set(entries.map((e) => e.key)), () => true);
		for (const value of entries) {
			await repeat.forget(value.key);
			await repeat.put(value, () => true);
		}
		await repeat.finish(() => true);
		expect(h.plugin.saveSettings).toHaveBeenCalledTimes(26);
		expect(h.settings.pendingKanbanSync).toEqual(before);
	});
	it('durably invalidates first; interruption only loses optional evidence, never journals', async () => {
		const h = moveHarness(),
			store = new RefreshBaselines(h.plugin);
		await store.put(entry, () => true);
		const batch = await store.begin(new Set([entry.key]), () => true);
		expect(batch.get(entry.key)).toEqual(entry);
		expect(new RefreshBaselines(h.plugin).get(entry.key)).toBeUndefined();
		await batch.forget(entry.key);
		await batch.put(entry, () => true);
		await batch.finish(() => false);
		expect(new RefreshBaselines(h.plugin).get(entry.key)).toBeUndefined();
	});
	it('retains verified unchanged evidence at the final checkpoint while preserving concurrent settings', async () => {
		const h = moveHarness(),
			store = new RefreshBaselines(h.plugin);
		await store.put(entry, () => true);
		const batch = await store.begin(new Set([entry.key]), () => true);
		await batch.put(batch.get(entry.key)!, () => true);
		await h.plugin.saveSettings(() => ({ global: { ...h.settings.global, issuesFolder: 'changed' } }));
		await batch.finish(() => true);
		expect(store.get(entry.key)).toEqual(entry);
		expect(h.settings.global.issuesFolder).toBe('changed');
	});
	it('prevents an older overlapping invocation from reintroducing invalidated staged evidence', async () => {
		const h = moveHarness(),
			store = new RefreshBaselines(h.plugin);
		await store.put(entry, () => true);
		const older = await store.begin(new Set([entry.key]), () => true);
		await older.put(entry, () => true);
		const newer = await store.begin(new Set([entry.key]), () => true);
		expect(older.get(entry.key)).toBeUndefined();
		await older.finish(() => true);
		await newer.finish(() => true);
		expect(store.get(entry.key)).toBeUndefined();
	});
	it('preserves future stores during batching and refuses dispatch when invalidation cannot be saved', async () => {
		const h = moveHarness(),
			store = new RefreshBaselines(h.plugin);
		h.settings.kanbanRefreshBaselines = { schemaVersion: 99, entries: [] };
		const batch = await store.begin(new Set([entry.key]), () => true);
		await batch.put(entry, () => true);
		await batch.finish(() => true);
		expect(h.settings.kanbanRefreshBaselines).toEqual({ schemaVersion: 99, entries: [] });
		h.settings.kanbanRefreshBaselines = { schemaVersion: 1, entries: [entry] };
		h.plugin.saveSettings.mockRejectedValueOnce(new Error('disk-full'));
		await expect(store.begin(new Set([entry.key]), () => true)).rejects.toThrow('disk-full');
		expect(store.get(entry.key)).toEqual(entry);
	});
});
