import { describe, expect, it, vi } from 'vitest';
import {
	tableRefreshPreferences,
	rememberTableRefresh,
	moveTableRefreshPreferences,
} from '../../../src/kanban/refreshPreferences';
import { captureJqlAddition } from '../../../src/sync/jqlAddition';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { moveHarness } from './moveFixtures';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));

describe('manual board refresh preference', () => {
	it('keeps queries and mode independent for exact tables and survives reloading serialized settings', async () => {
		const h = moveHarness();
		const file = h.plugin.app.vault.seedFile('First.base', '', 100);
		h.plugin.app.vault.seedFile('Second.base', '', 101);
		const a = { basePath: file.path, baseCtime: file.stat.ctime, viewName: 'Board' },
			b = { basePath: 'Second.base', baseCtime: 101, viewName: 'Board' };
		const additions = {
			enabled: true,
			rows: [
				{ connectionId: 'a', jql: 'key = TEST-1', context: captureRequestContext(h.settings.connections, 'a') },
			],
		};
		const origin = { ...a, raw: 'not preference data', sourceRevision: 'native source' };
		await rememberTableRefresh(h.plugin, origin, { onlyChanged: true, additions });
		h.settings.kanbanRefreshPreferences = JSON.parse(JSON.stringify(h.settings.kanbanRefreshPreferences));
		expect(tableRefreshPreferences(h.plugin, a)).toMatchObject({ onlyChanged: true, additions });
		expect(tableRefreshPreferences(h.plugin, b)).toMatchObject({
			onlyChanged: false,
			additions: { enabled: false, rows: [] },
		});
		await rememberTableRefresh(h.plugin, b, { onlyChanged: false });
		expect(tableRefreshPreferences(h.plugin, a).onlyChanged).toBe(true);
		h.settings.connections[0].jiraUrl = 'https://other.invalid';
		expect(() => captureJqlAddition(h.plugin, tableRefreshPreferences(h.plugin, a).additions)).toThrow(
			'connection-changed',
		);
	});
	it('retains exact preferences across a verified rename but never lends them to a replacement', async () => {
		const h = moveHarness(),
			file = h.plugin.app.vault.seedFile('First.base', '', 100);
		const scope = { basePath: file.path, baseCtime: file.stat.ctime, viewName: 'Board' };
		await rememberTableRefresh(h.plugin, scope, { onlyChanged: true });
		await h.plugin.app.vault.rename(file, 'Moved.base');
		await moveTableRefreshPreferences(h.plugin, 'First.base', 'Moved.base');
		expect(tableRefreshPreferences(h.plugin, { ...scope, basePath: 'Moved.base' }).onlyChanged).toBe(true);
		expect(
			tableRefreshPreferences(h.plugin, { ...scope, basePath: 'Moved.base', baseCtime: 200 }).onlyChanged,
		).toBe(false);
		await moveTableRefreshPreferences(h.plugin, 'Moved.base');
		expect(tableRefreshPreferences(h.plugin, { ...scope, basePath: 'Moved.base' }).onlyChanged).toBe(false);
	});
	it('refuses writes for a replaced table and preserves opaque preference payloads', async () => {
		const h = moveHarness();
		h.plugin.app.vault.seedFile('First.base', '', 100);
		await expect(
			rememberTableRefresh(
				h.plugin,
				{ basePath: 'First.base', baseCtime: 200, viewName: 'Board' },
				{ onlyChanged: true },
			),
		).rejects.toThrow('refresh-table-changed');
		h.settings.kanbanRefreshPreferences = { schemaVersion: 99, opaque: 'keep' };
		await expect(
			rememberTableRefresh(
				h.plugin,
				{ basePath: 'First.base', baseCtime: 100, viewName: 'Board' },
				{ onlyChanged: true },
			),
		).rejects.toThrow('refresh-preferences-unavailable');
		expect(h.settings.kanbanRefreshPreferences).toEqual({ schemaVersion: 99, opaque: 'keep' });
	});
	it('defaults to full reconciliation and remembers both toggle values independently of account', async () => {
		const h = moveHarness();
		const file = h.app.vault.seedFile('Board.base', '', 100);
		const scope = { basePath: file.path, baseCtime: file.stat.ctime, viewName: 'Board' };
		expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(false);
		await rememberTableRefresh(h.plugin, scope, { onlyChanged: true });
		h.settings.currentConnectionIndex = 1;
		expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(true);
		await rememberTableRefresh(h.plugin, scope, { onlyChanged: false });
		expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(false);
	});
	it('retains the old vault choice as a read-only fallback for tables without preferences', async () => {
		const h = moveHarness();
		h.settings.kanbanRefreshPreferences = { schemaVersion: 1, onlyChanged: true };
		const file = h.app.vault.seedFile('Board.base', '', 100);
		const scope = { basePath: file.path, baseCtime: file.stat.ctime, viewName: 'Board' };
		expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(true);
		await rememberTableRefresh(h.plugin, scope, { onlyChanged: false });
		expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(false);
		expect(tableRefreshPreferences(h.plugin, { ...scope, viewName: 'Other' }).onlyChanged).toBe(true);
		expect(h.settings.kanbanRefreshPreferences).toMatchObject({ onlyChanged: true });
	});
	it('preserves future or malformed optional preferences', async () => {
		for (const raw of [
			{ schemaVersion: 99, private: 'keep' },
			{ schemaVersion: 1, onlyChanged: 'yes' },
		]) {
			const h = moveHarness();
			const file = h.app.vault.seedFile('Board.base', '', 100);
			const scope = { basePath: file.path, baseCtime: file.stat.ctime, viewName: 'Board' };
			h.settings.kanbanRefreshPreferences = raw;
			expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(false);
			await expect(rememberTableRefresh(h.plugin, scope, { onlyChanged: true })).rejects.toThrow(
				'refresh-preferences-unavailable',
			);
			expect(h.settings.kanbanRefreshPreferences).toEqual(raw);
		}
	});
	it('does not publish a failed save', async () => {
		const h = moveHarness();
		const file = h.app.vault.seedFile('Board.base', '', 100);
		const scope = { basePath: file.path, baseCtime: file.stat.ctime, viewName: 'Board' };
		h.failSave(() => true);
		await expect(rememberTableRefresh(h.plugin, scope, { onlyChanged: true })).rejects.toThrow();
		expect(tableRefreshPreferences(h.plugin, scope).onlyChanged).toBe(false);
	});
});
