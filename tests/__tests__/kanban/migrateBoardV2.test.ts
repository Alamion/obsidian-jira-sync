import { describe, expect, it, vi } from 'vitest';
import type JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';
import { decodeBoardConfig } from '../../../src/kanban/config/boardCodec';
import {
	migrateBoardV2,
	refreshBoardMigrationV2,
	type MigrationHostV2,
	type MigrationSnapshotV2,
} from '../../../src/kanban/config/migrateBoard';

function harness() {
	const raw = JSON.stringify({ ...defaultBoardConfig(), opaqueLegacy: { keep: 42 } });
	const binding = { path: 'A.md', fileCtime: 123, issueKey: 'A-1', connectionId: 'a' };
	let snapshot: MigrationSnapshotV2 = {
		basePath: 'board.base',
		baseCtime: 100,
		viewName: 'Board',
		raw,
		sourceRevision: 'query-1',
		uniqueOrigin: true,
		currentNotes: [binding],
		candidates: [binding],
		connectionIds: ['a'],
	};
	const decoded = decodeBoardConfig(raw);
	if (decoded.kind !== 'legacy') throw new Error('fixture');
	const draft = { ...decoded.config, viewId: 'view-1' };
	const events: string[] = [];
	const plugin: Pick<JiraPlugin, 'settings' | 'saveSettings'> = {
		settings: structuredClone(DEFAULT_SETTINGS),
		saveSettings: vi.fn(async (update) => {
			events.push('backup');
			const changes = update?.(plugin.settings);
			Object.assign(plugin.settings, structuredClone(changes));
		}),
	};
	const host: MigrationHostV2 = {
		read: vi.fn(async () => structuredClone(snapshot)),
		setRaw: vi.fn((value) => {
			events.push('set');
			snapshot.raw = value;
		}),
		verify: vi.fn(async (value) => {
			events.push('verify');
			return snapshot.raw === value;
		}),
	};
	const request = {
		expected: { basePath: snapshot.basePath, baseCtime: 100, viewName: 'Board', raw, sourceRevision: 'query-1' },
		draft,
		selected: [binding],
		now: 456,
	};
	return {
		plugin,
		host,
		request,
		events,
		binding,
		raw,
		snapshot: () => snapshot,
		change: (changes: Partial<MigrationSnapshotV2>) => {
			snapshot = { ...snapshot, ...changes };
		},
	};
}

describe('explicit V1 migration durability boundary', () => {
	it('saves exact original V1 before replacing only the board raw and verifying persistence', async () => {
		const h = harness(),
			settings = structuredClone(h.plugin.settings);
		const result = await migrateBoardV2(h.plugin, h.host, h.request);
		expect(result.kind).toBe('confirmed');
		expect(h.events).toEqual(['backup', 'set', 'verify']);
		expect(h.plugin.settings.kanbanViewBackups).toMatchObject({
			schemaVersion: 1,
			entries: [{ basePath: 'board.base', viewName: 'Board', raw: h.raw, createdAt: 456 }],
		});
		expect({ ...h.plugin.settings, kanbanViewBackups: settings.kanbanViewBackups }).toEqual(settings);
		const decoded = decodeBoardConfig(result.raw);
		expect(decoded.config?.jira.connectionBindings).toEqual([h.binding]);
		expect(h.request.draft.jira.connectionBindings).toEqual([]);
	});
	it('does not call config.set if backup persistence fails', async () => {
		const h = harness();
		vi.mocked(h.plugin.saveSettings).mockRejectedValueOnce(new Error('disk failure'));
		await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow('migration-backup-failed');
		expect(h.host.setRaw).not.toHaveBeenCalled();
	});
	it('keeps opaque backups untouched and blocks replacement', async () => {
		const h = harness(),
			opaque = { schemaVersion: 99, entries: [{ opaque: true }] };
		h.plugin.settings.kanbanViewBackups = opaque;
		await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow('unsupported-kanban-backups');
		expect(h.plugin.settings.kanbanViewBackups).toEqual(opaque);
		expect(h.host.setRaw).not.toHaveBeenCalled();
	});
	it.each(['raw', 'sourceRevision', 'basePath', 'baseCtime', 'viewName', 'uniqueOrigin'] as const)(
		'rejects changed %s after awaiting the durable backup',
		async (key) => {
			const h = harness();
			const save = vi.mocked(h.plugin.saveSettings).getMockImplementation()!;
			vi.mocked(h.plugin.saveSettings).mockImplementationOnce(async (update) => {
				await save(update);
				h.change({ [key]: key === 'baseCtime' ? 101 : key === 'uniqueOrigin' ? false : 'changed' });
			});
			await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow('migration-source-changed');
			expect(h.host.setRaw).not.toHaveBeenCalled();
		},
	);
	it('rechecks current note stamps and candidate/account ambiguity after saving backup', async () => {
		const h = harness();
		vi.mocked(h.host.read).mockResolvedValueOnce(structuredClone(h.snapshot()));
		h.change({ currentNotes: [{ ...h.binding, fileCtime: 124 }] });
		await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow();
		expect(h.host.setRaw).not.toHaveBeenCalled();
	});
	it('never rolls back or repeats a config write when persistence remains unconfirmed', async () => {
		const h = harness();
		vi.mocked(h.host.verify).mockResolvedValueOnce(false);
		const result = await migrateBoardV2(h.plugin, h.host, h.request);
		expect(result.kind).toBe('unconfirmed');
		expect(h.host.setRaw).toHaveBeenCalledTimes(1);
		await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow('migration-unconfirmed');
		expect(h.host.setRaw).toHaveBeenCalledTimes(1);
		expect((await refreshBoardMigrationV2(h.plugin, h.host, h.request.expected))?.kind).toBe('confirmed');
		expect(h.host.setRaw).toHaveBeenCalledTimes(1);
	});
	it('reports a possibly applied setter failure as unconfirmed, without restoring V1', async () => {
		const h = harness();
		vi.mocked(h.host.setRaw).mockImplementationOnce(() => {
			throw new Error('maybe persisted');
		});
		expect((await migrateBoardV2(h.plugin, h.host, h.request)).kind).toBe('unconfirmed');
		expect(h.host.setRaw).toHaveBeenCalledTimes(1);
		expect(h.host.verify).not.toHaveBeenCalled();
		await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow('migration-unconfirmed');
	});
	it('blocks duplicate concurrent migration on one plugin/origin and materializes only selected notes', async () => {
		const h = harness();
		let release!: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		const save = vi.mocked(h.plugin.saveSettings).getMockImplementation()!;
		vi.mocked(h.plugin.saveSettings).mockImplementationOnce(async (update) => {
			await barrier;
			await save(update);
		});
		const first = migrateBoardV2(h.plugin, h.host, h.request);
		await expect(migrateBoardV2(h.plugin, h.host, h.request)).rejects.toThrow('migration-busy');
		release();
		await first;
		expect(h.host.setRaw).toHaveBeenCalledTimes(1);
	});
});
