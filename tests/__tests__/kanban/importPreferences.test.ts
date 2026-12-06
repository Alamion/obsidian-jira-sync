import { describe, expect, it, vi } from 'vitest';
import { preferredImportConnection, rememberImportConnection } from '../../../src/kanban/creation/importPreferences';
import { moveHarness } from './moveFixtures';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));

describe('import-only connection preference', () => {
	it('prefills the first captured available connection and then the submitted one', async () => {
		const h = moveHarness();
		expect(preferredImportConnection(h.plugin)).toBe('a');
		await rememberImportConnection(h.plugin, 'b');
		expect(preferredImportConnection(h.plugin)).toBe('b');
		h.settings.currentConnectionIndex = 0;
		expect(preferredImportConnection(h.plugin)).toBe('b');
		h.settings.connections = h.settings.connections.slice(0, 1);
		expect(preferredImportConnection(h.plugin)).toBe('a');
	});
	it('preserves opaque preferences and refuses to overwrite a future schema', async () => {
		const h = moveHarness();
		h.settings.kanbanImportPreferences = { schemaVersion: 99, private: 'keep' };
		await expect(rememberImportConnection(h.plugin, 'a')).rejects.toThrow('import-preferences-unavailable');
		expect(h.settings.kanbanImportPreferences).toEqual({ schemaVersion: 99, private: 'keep' });
	});
	it('does not remember an unavailable connection or publish a failed save', async () => {
		const h = moveHarness();
		await expect(rememberImportConnection(h.plugin, 'missing')).rejects.toThrow('connection-unavailable');
		h.failSave(() => true);
		await expect(rememberImportConnection(h.plugin, 'b')).rejects.toThrow();
		expect(preferredImportConnection(h.plugin)).toBe('a');
	});
});
