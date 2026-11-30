import { afterEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';
import { KanbanRuntime } from '../../../src/kanban/kanbanRuntime';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { captureKanbanNote } from '../../../src/file_operations/kanbanMove';
import { readPendingKanbanEntries } from '../../../src/kanban/pendingSyncStore';
import { moveHarness } from './moveFixtures';
import type { BoardConfigV2 } from '../../../src/interfaces/kanban';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const disposers: Array<() => void> = [];
afterEach(() => {
	disposers.splice(0).forEach((dispose) => dispose());
	vi.useRealTimers();
	vi.restoreAllMocks();
});

/** Seed a captured pre-send crash, then use the production closed-source runtime after migration. */
async function setup(mode: BoardConfigV2['mode'] = 'local', affected = 'priority') {
	vi.useFakeTimers();
	const h = moveHarness(),
		note = h.add('BOARD-1', 'a', 'issues/one.md');
	disposers.push(h.dispose);
	const document = {
		filters: { and: ['file.inFolder("issues")'] },
		views: [
			{
				name: 'Board',
				type: 'jira-kanban',
				groupBy: { property: 'status' },
				jiraKanban: JSON.stringify(note.source.config),
			},
		],
	};
	const base = h.app.vault.seedFile('board.base', stringify(document));
	const runtime = new KanbanRuntime(h.plugin);
	await runtime.registerLifecycle();
	const capture = await captureKanbanNote(h.plugin, runtime, note.ref, `note.${affected}`, note.source);
	await runtime.store.add({
		operationId: 'captured-crash',
		connectionId: 'a',
		expectedAccount: capture.context.expectedAccount,
		expectedBaseUrl: capture.context.expectedBaseUrl,
		issueKey: note.ref.issueKey,
		filePath: note.file.path,
		fileCtime: note.file.stat.ctime,
		originBasePath: 'board.base',
		originViewName: 'Board',
		localProperty: affected,
		jiraField: capture.jiraField,
		statusProperty: capture.statusProperty,
		mappingSignature: capture.mappingSignature,
		reason: 'dispatching',
		createdAt: 1,
	});
	const config = { ...emptyBoardConfigV2(), viewId: 'migrated-view', mode };
	config.presentation.columnWidth = 420;
	document.views[0].jiraKanban = JSON.stringify(config);
	await h.app.vault.process(base, () => stringify(document));
	await vi.advanceTimersByTimeAsync(1);
	h.remote.set(note.ref.issueKey, {
		status: { id: '9', name: 'Current remote' },
		priority: { id: '1', name: 'High' },
	});
	return { h, note, runtime, config, document, base, capture };
}

describe('captured V2 recovery', () => {
	it.each(['local', 'jira', 'unconfigured'] as const)(
		'repairs in %s mode without granting new membership or replaying an intent',
		async (mode) => {
			const x = await setup(mode);
			expect(x.runtime.resolveSource(x.note.ref, x.note.source)).toBeNull();
			expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
			expect(await x.h.app.vault.read(x.note.file)).toContain('status: Current remote');
			expect(await x.h.app.vault.read(x.note.file)).toContain('priority: High');
			expect(await x.h.app.vault.read(x.note.file)).toContain('Body and `jira-sync-line-status` To Do');
			expect(x.h.ledger.length).toBeGreaterThan(0);
			expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
			expect(x.runtime.resolveSource(x.note.ref, x.note.source)).toBeNull();
			expect(x.runtime.store.pending()).toEqual([]);
		},
	);

	it.each(['priority', 'status', 'opaque'] as const)(
		'retains captured identity and note under %s ownership conflict, then repairs in one refresh',
		async (property) => {
			const x = await setup(),
				before = await x.h.app.vault.read(x.note.file),
				entry = x.runtime.store.pending()[0];
			const original = x.h.settings.localStageProperties;
			x.h.settings.localStageProperties =
				property === 'opaque'
					? { schemaVersion: 999 }
					: {
							schemaVersion: 1,
							properties: { [`note.${property}`]: [{ basePath: 'other.base', viewId: 'other' }] },
						};
			const reason = property === 'opaque' ? 'local-stage-registry-unavailable' : 'property-reserved-local';
			expect(await x.runtime.store.refreshPending('scheduled')).toMatchObject([
				{ kind: 'still-pending', reason },
			]);
			expect(await x.h.app.vault.read(x.note.file)).toBe(before);
			expect(x.h.app.fileManager.writes).toHaveLength(0);
			expect(x.runtime.store.pending()).toEqual([{ ...entry, lastProblem: reason }]);
			x.h.settings.localStageProperties = original;
			expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
			expect(x.runtime.store.pending()).toEqual([]);
			expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
		},
	);

	it('rejects duplicate operation IDs in hydrated records for different scoped issues', async () => {
		const x = await setup(),
			entry = x.runtime.store.pending()[0];
		x.h.settings.pendingKanbanSync = {
			schemaVersion: 1,
			entries: [entry, { ...entry, issueKey: 'BOARD-2', filePath: 'issues/two.md' }],
		};
		const raw = structuredClone(x.h.settings.pendingKanbanSync);
		expect(() => readPendingKanbanEntries(raw)).toThrow('unsupported-kanban-store');
		expect(await x.runtime.store.refreshPending('explicit')).toEqual([]);
		expect(x.h.settings.pendingKanbanSync).toEqual(raw);
		expect(x.h.ledger).toEqual([]);
		await expect(x.runtime.store.remove(entry.operationId)).rejects.toThrow();
		await expect(
			x.runtime.store.update(entry.operationId, entry.reason, 'reconciliation-failed'),
		).rejects.toThrow();
		expect(x.h.settings.pendingKanbanSync).toEqual(raw);
	});

	it.each(['priority', 'status', 'opaque'] as const)(
		'rechecks %s ownership after the remote read, retaining both properties',
		async (property) => {
			const x = await setup(),
				before = await x.h.app.vault.read(x.note.file);
			const original = x.h.settings.localStageProperties;
			x.h.delay(async () => {
				x.h.settings.localStageProperties =
					property === 'opaque'
						? { schemaVersion: 999 }
						: {
								schemaVersion: 1,
								properties: { [`note.${property}`]: [{ basePath: 'other.base', viewId: 'other' }] },
							};
			});
			expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'still-pending' }]);
			expect(await x.h.app.vault.read(x.note.file)).toBe(before);
			expect(x.h.app.fileManager.writes).toHaveLength(0);
			expect(x.runtime.store.pending()).toHaveLength(1);
			x.h.delay();
			x.h.settings.localStageProperties = original;
			expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
			expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
		},
	);

	it.each(['unsupported-filter', 'missing-base', 'changed-key', 'changed-account', 'changed-mapping'] as const)(
		'preserves the captured record under %s without granting replacement identity',
		async (change) => {
			const x = await setup();
			if (change === 'unsupported-filter') {
				x.document.filters.and = ['note.status.contains("To")'];
				await x.h.app.vault.process(x.base, () => stringify(x.document));
				await vi.advanceTimersByTimeAsync(1);
			}
			if (change === 'missing-base') await x.h.app.vault.delete(x.base);
			if (change === 'changed-key')
				await x.h.app.vault.process(x.note.file, (text) => text.replace('key: BOARD-1', 'key: BOARD-2'));
			if (change === 'changed-account') x.h.settings.connections[0].username = 'replacement-account';
			if (change === 'changed-mapping')
				x.h.settings.fieldMapping.fieldMappings.status = {
					jiraFieldName: 'status',
					fromJira: () => 'replacement',
					toJira: () => ({ id: 'replacement' }),
				};
			const before = await x.h.app.vault.read(x.note.file),
				entry = x.runtime.store.pending()[0];
			expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'still-pending' }]);
			expect(await x.h.app.vault.read(x.note.file)).toBe(before);
			expect(x.runtime.store.pending()[0]).toMatchObject(entry);
			expect(x.h.app.fileManager.writes).toHaveLength(0);
			expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
		},
	);

	it('retains pending on journal cleanup failure and rereads current values, never replaying the old repair', async () => {
		const x = await setup();
		x.h.failSave((changes) => !!changes && JSON.stringify(changes).includes('"entries":[]'));
		expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'still-pending' }]);
		expect(x.runtime.store.pending()).toHaveLength(1);
		expect(await x.h.app.vault.read(x.note.file)).toContain('status: Current remote');
		x.h.failSave();
		x.h.remote.set(x.note.ref.issueKey, {
			status: { id: '10', name: 'Changed again' },
			priority: { id: '3', name: 'Low' },
		});
		expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
		expect(await x.h.app.vault.read(x.note.file)).toContain('status: Changed again');
		expect(await x.h.app.vault.read(x.note.file)).toContain('priority: Low');
		expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
	});

	it('rejects a forged temporary recovery scope without leaving membership authority behind', async () => {
		const x = await setup(),
			task = vi.fn(async () => true),
			entry = x.runtime.store.pending()[0];
		await expect(x.runtime.withRecovery({ ...entry, fileCtime: entry.fileCtime + 1 }, task)).rejects.toThrow(
			'pending-identity-changed',
		);
		expect(task).not.toHaveBeenCalled();
		await expect(
			x.runtime.withRecovery(entry, async () => {
				throw new Error('interrupted');
			}),
		).rejects.toThrow('interrupted');
		expect(x.runtime.resolveSource(x.note.ref, { ...entry, recoveryOperationId: entry.operationId })).toBeNull();
		expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
	});

	it('keeps independent outdated evidence if diagnostic cleanup fails after successful pending repair', async () => {
		const x = await setup();
		await x.runtime.store.recordOutdated({
			connectionId: 'a',
			expectedAccount: x.capture.context.expectedAccount,
			expectedBaseUrl: x.capture.context.expectedBaseUrl,
			issueKey: x.note.ref.issueKey,
			filePath: x.note.file.path,
			fileCtime: x.note.file.stat.ctime,
			statusProperty: 'status',
			mappingSignature: x.capture.statusMappingSignature,
			observedLocalStatus: 'To Do',
			observedJiraStatus: { id: '8', name: 'Earlier remote' },
			observedAt: 1,
		});
		x.h.failSave(
			(changes) =>
				!!changes &&
				'outdatedKanbanStatus' in Object(changes) &&
				JSON.stringify(changes).includes('"entries":[]'),
		);
		expect(await x.runtime.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
		expect(x.runtime.store.pending()).toEqual([]);
		expect(x.runtime.store.outdated()).toHaveLength(1);
		expect(await x.h.app.vault.read(x.note.file)).toContain('status: Current remote');
		x.h.failSave();
		expect(await x.runtime.store.refreshPending('explicit')).toEqual([]);
		expect(x.runtime.store.outdated()).toHaveLength(1);
		expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
	});
});
