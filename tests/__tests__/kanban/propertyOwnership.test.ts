import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPropertyOwnership } from '../../../src/kanban/moves/propertyOwnership';
import { moveHarness } from './moveFixtures';
import type { PendingKanbanSyncV1 } from '../../../src/interfaces/kanban';
import type { JiraIssue } from '../../../src/interfaces';
import { updateJiraToLocal } from '../../../src/tools/mapObsidianJiraFields';
import { createOrUpdateIssueNote } from '../../../src/file_operations/getIssue';
import { captureKanbanNote, writeKanbanProperties } from '../../../src/file_operations/kanbanMove';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { MoveService } from '../../../src/kanban/moveService';
import { request } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((dispose) => dispose());
	vi.restoreAllMocks();
});
const owner = { basePath: 'board.base', viewId: 'view-1' };
function setup() {
	const h = moveHarness();
	owned.push(h.dispose);
	return { ...h, ownership: getPropertyOwnership(h.plugin) };
}
function deferred() {
	let resolve!: () => void;
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}
const pending = (property: string, statusProperty = 'status'): PendingKanbanSyncV1 => ({
	operationId: 'op',
	connectionId: 'a',
	expectedBaseUrl: 'https://jira.invalid/context',
	expectedAccount: 'a',
	issueKey: 'A-1',
	filePath: 'A.md',
	fileCtime: 100,
	originBasePath: 'board.base',
	originViewName: 'Board',
	localProperty: property,
	statusProperty,
	jiraField: 'priority',
	mappingSignature: 'sig',
	reason: 'dispatching',
	createdAt: 123,
});

describe('property ownership guards and durable reservations', () => {
	it.each(['reserve', 'release'] as const)(
		'rechecks the confirmation scope after queued %s acquires its lease',
		async (action) => {
			const h = setup(),
				entered = deferred(),
				release = deferred();
			if (action === 'release') await h.ownership.reserve('local_stage', owner);
			const before = JSON.stringify(h.ownership.state());
			const held = h.ownership.withProperties(['local_stage'], async () => {
				entered.resolve();
				await release.promise;
			});
			await entered.promise;
			let active = true;
			const changing = h.ownership[action]('local_stage', owner, () => {
				if (!active) throw new Error('local-source-changed');
			});
			active = false;
			release.resolve();
			await held;
			await expect(changing).rejects.toThrow('local-source-changed');
			expect(JSON.stringify(h.ownership.state())).toBe(before);
		},
	);
	it('drains existing property leases, excludes new dispatch, and queues normal sync behind a note mutation', async () => {
		const h = setup(),
			leased = deferred(),
			releaseLease = deferred(),
			mutating = deferred(),
			releaseMutation = deferred();
		const lease = h.ownership.withProperties(['status'], async () => {
			leased.resolve();
			await releaseLease.promise;
		});
		await leased.promise;
		const mutation = h.ownership.withNoteMutation(async () => {
			mutating.resolve();
			await releaseMutation.promise;
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(h.ownership.noteMutationActive).toBe(true);
		await expect(h.ownership.withJiraDispatch(['priority'], async () => true)).rejects.toThrow('note-action-busy');
		let synced = false;
		const sync = h.ownership.withSyncWrite(['summary'], async () => {
			synced = true;
		});
		expect(synced).toBe(false);
		releaseLease.resolve();
		await lease;
		await mutating.promise;
		expect(synced).toBe(false);
		releaseMutation.resolve();
		await mutation;
		await sync;
		expect(synced).toBe(true);
		expect(h.ownership.noteMutationActive).toBe(false);
		await expect(
			h.ownership.withNoteMutation(async () => {
				throw new Error('uncertain');
			}),
		).rejects.toThrow('uncertain');
		expect(h.ownership.noteMutationActive).toBe(false);
	});
	it('does not publish a new reservation while a normal writer is between transaction checks and durable commit', async () => {
		const h = setup(),
			note = h.add(),
			entered = deferred(),
			commit = deferred();
		const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			entered.resolve();
			await commit.promise;
			await original(file, callback);
		});
		const sync = updateJiraToLocal(h.plugin, note.file, {
			key: 'BOARD-1',
			fields: { summary: 'New' },
		} as unknown as JiraIssue);
		await entered.promise;
		let published = false;
		const reservation = h.ownership.reserve('local_stage', owner).then(() => {
			published = true;
		});
		try {
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(published).toBe(false);
		} finally {
			commit.resolve();
			await Promise.allSettled([sync, reservation]);
		}
		expect(published).toBe(true);
	});
	it('reserves normalized properties only after save and retains owners on closed views', async () => {
		const h = setup();
		await h.ownership.reserve('local_stage', owner);
		expect(h.ownership.state().properties).toEqual({ 'note.local_stage': [owner] });
		expect(() => h.ownership.assertLocalWrite('local_stage', owner)).not.toThrow();
		expect(() => h.ownership.assertJiraWrite(['priority', 'local_stage'])).toThrow('property-reserved-local');
		await h.ownership.reserve('local_stage', { ...owner, viewId: 'view-2' });
		await h.ownership.release('local_stage', owner);
		expect(() => h.ownership.assertLocalWrite('local_stage', owner)).toThrow('local-property-not-owned');
		expect(h.ownership.state().properties['note.local_stage']).toEqual([{ ...owner, viewId: 'view-2' }]);
	});
	it('rejects explicit/default mappings and affected/status-repair pending conflicts', async () => {
		const h = setup();
		await expect(h.ownership.reserve('status', owner)).rejects.toThrow('property-mapping-conflict');
		h.settings.fieldMapping.fieldMappingsStrings = { custom_stage: { toJira: '() => 1', fromJira: '() => 1' } };
		await expect(h.ownership.reserve('custom_stage', owner)).rejects.toThrow('property-mapping-conflict');
		h.settings.pendingKanbanSync = { schemaVersion: 1, entries: [pending('local_stage')] };
		await expect(h.ownership.reserve('local_stage', owner)).rejects.toThrow('property-pending-conflict');
		h.settings.pendingKanbanSync = { schemaVersion: 1, entries: [pending('priority', 'local_stage')] };
		await expect(h.ownership.reserve('local_stage', owner)).rejects.toThrow('property-pending-conflict');
	});
	it.each([
		null,
		{ schemaVersion: 2, properties: {} },
		{ schemaVersion: 1, properties: { 'note.local_stage': 'malformed' } },
	])('blocks all dependent paths with unavailable registry: %j', async (raw) => {
		const h = setup();
		h.settings.localStageProperties = raw;
		expect(() => h.ownership.state()).toThrow('local-stage-registry-unavailable');
		expect(() => h.ownership.assertJiraWrite(['status'])).toThrow('local-stage-registry-unavailable');
		await expect(h.ownership.reserve('local_stage', owner)).rejects.toThrow('local-stage-registry-unavailable');
		expect(h.settings.localStageProperties).toEqual(raw);
	});
	it('never publishes a failed reservation/release or loses the last durable permission', async () => {
		const h = setup();
		h.failSave(() => true);
		await expect(h.ownership.reserve('local_stage', owner)).rejects.toThrow();
		expect(h.ownership.state().properties).toEqual({});
		h.failSave(undefined);
		await h.ownership.reserve('local_stage', owner);
		h.failSave(() => true);
		await expect(h.ownership.release('local_stage', owner)).rejects.toThrow();
		expect(() => h.ownership.assertLocalWrite('local_stage', owner)).not.toThrow();
	});
	it('holds leases through local verification, so release and mapping Apply wait and revalidate', async () => {
		const h = setup();
		await h.ownership.reserve('local_stage', owner);
		const entered = deferred(),
			finish = deferred();
		const write = h.ownership.withProperties(['local_stage'], async () => {
			h.ownership.assertLocalWrite('local_stage', owner);
			entered.resolve();
			await finish.promise;
			h.ownership.assertLocalWrite('local_stage', owner);
		});
		await entered.promise;
		const mapping = {
			...h.settings.fieldMapping,
			fieldMappingsStrings: { local_stage: { fromJira: '() => 1', toJira: '() => 1' } },
			fieldMappings: {},
		};
		let applied = false;
		const apply = h.ownership.applyMappings(mapping).then(
			() => {
				applied = true;
			},
			(error) => error.message,
		);
		await Promise.resolve();
		expect(applied).toBe(false);
		finish.resolve();
		await write;
		expect(await apply).toBe('property-mapping-conflict');
		const again = deferred(),
			verified = deferred();
		const local = h.ownership.withProperties(['local_stage'], async () => {
			again.resolve();
			await verified.promise;
			h.ownership.assertLocalWrite('local_stage', owner);
		});
		await again.promise;
		let released = false;
		const release = h.ownership.release('local_stage', owner).then(() => {
			released = true;
		});
		await Promise.resolve();
		expect(released).toBe(false);
		verified.resolve();
		await local;
		await release;
		expect(released).toBe(true);
	});
	it('uses sorted leases without deadlock and lets unrelated properties proceed', async () => {
		const h = setup(),
			entered = deferred(),
			finish = deferred();
		const first = h.ownership.withProperties(['z_stage', 'a_stage'], async () => {
			entered.resolve();
			await finish.promise;
		});
		await entered.promise;
		let second = false;
		const queued = h.ownership.withProperties(['a_stage', 'z_stage'], async () => {
			second = true;
		});
		expect(await h.ownership.withProperties(['independent'], async () => 42)).toBe(42);
		expect(second).toBe(false);
		finish.resolve();
		await Promise.all([first, queued]);
		expect(second).toBe(true);
	});
	it('persists Jira intent under the property leases and rejects the reverse reservation race', async () => {
		const h = setup(),
			entered = deferred(),
			finish = deferred();
		const dispatch = h.ownership.withJiraDispatch(['local_stage', 'status'], async () => {
			entered.resolve();
			await finish.promise;
			await h.plugin.saveSettings(() => ({
				pendingKanbanSync: { schemaVersion: 1, entries: [pending('local_stage')] },
			}));
		});
		await entered.promise;
		const reserve = h.ownership.reserve('local_stage', owner).then(
			() => null,
			(error) => error.message,
		);
		finish.resolve();
		await dispatch;
		expect(await reserve).toBe('property-pending-conflict');
		// The network phase follows dispatch persistence; no lease may remain held over it.
		expect(await h.ownership.withProperties(['status'], async () => true)).toBe(true);
	});
	it('preserves reserved frontmatter and body properties even under direct Jira-field fallback', async () => {
		const h = setup();
		await h.ownership.reserve('local_stage', owner);
		const file = h.app.vault.seedFile(
			'local.md',
			'---\nkey: A-1\nlocal_stage: Local\nsummary: Old\n---\n`jira-sync-line-local_stage` Local\n',
		);
		const issue = { key: 'A-1', fields: { local_stage: 'Remote', summary: 'New' } } as unknown as JiraIssue;
		await updateJiraToLocal(h.plugin, file, issue);
		const bytes = await h.app.vault.read(file);
		expect(bytes).toContain('local_stage: Local');
		expect(bytes).toContain('`jira-sync-line-local_stage` Local');
		expect(bytes).toContain('summary: New');
	});
	it('blocks real import creation and normal-writer transactions when ownership is unreadable', async () => {
		const h = setup(),
			note = h.add(),
			before = await h.app.vault.read(note.file);
		h.settings.localStageProperties = { schemaVersion: 99, opaque: 42 };
		await expect(
			updateJiraToLocal(h.plugin, note.file, { key: 'A-1', fields: { summary: 'New' } } as unknown as JiraIssue),
		).rejects.toThrow('local-stage-registry-unavailable');
		expect(await h.app.vault.read(note.file)).toBe(before);
		expect(h.app.fileManager.writes).toHaveLength(0);
		const count = h.app.vault.getMarkdownFiles().length;
		await expect(
			createOrUpdateIssueNote(h.plugin, { key: 'NEW-1', fields: { summary: 'New' } } as unknown as JiraIssue),
		).rejects.toThrow('local-stage-registry-unavailable');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(count);
	});
	it('checks ownership again inside the actual frontmatter callback', async () => {
		const h = setup(),
			note = h.add(),
			before = await h.app.vault.read(note.file);
		const write = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			h.settings.localStageProperties = null;
			await write(file, callback);
		});
		await expect(
			updateJiraToLocal(h.plugin, note.file, { key: 'A-1', fields: { summary: 'New' } } as unknown as JiraIssue),
		).rejects.toThrow('local-stage-registry-unavailable');
		expect(await h.app.vault.read(note.file)).toBe(before);
	});
	it('blocks capture/repair of reserved affected or status-repair properties', async () => {
		const h = setup(),
			note = h.add(),
			capture = await captureKanbanNote(h.plugin, h.environment, note.ref, 'note.priority');
		h.settings.localStageProperties = { schemaVersion: 1, properties: { 'note.status': [owner] } };
		await expect(captureKanbanNote(h.plugin, h.environment, note.ref, 'note.priority')).rejects.toThrow(
			'property-reserved-local',
		);
		await expect(writeKanbanProperties(h.plugin, h.environment, capture, { priority: 'High' })).rejects.toThrow(
			'property-reserved-local',
		);
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it('blocks new dispatch if ownership changes during permission GETs, with no mutation or journal', async () => {
		const h = setup(),
			note = h.add();
		const store = new PendingSyncStore(h.plugin, h.environment),
			service = new MoveService(h.plugin, h.environment, store);
		h.delay(async () => {
			h.settings.localStageProperties = { schemaVersion: 1, properties: { 'note.status': [owner] } };
		});
		const result = await service.move(request(note.ref));
		expect(result).toMatchObject({ kind: 'blocked', reason: 'property-reserved-local' });
		expect(store.pending()).toEqual([]);
		expect(h.ledger.every((entry) => entry.method.toUpperCase() === 'GET')).toBe(true);
	});
	it('preserves reserved values even when an externally introduced converter attempts side effects', async () => {
		const h = setup();
		await h.ownership.reserve('local_stage', owner);
		const file = h.app.vault.seedFile(
			'local.md',
			'---\nlocal_stage: Local\nsummary: Old\n---\n`jira-sync-line-local_stage` Local\n',
		);
		const convert = vi.fn(() => 'Remote');
		h.settings.fieldMapping.fieldMappings = {
			local_stage: { fromJira: convert, toJira: () => null },
			summary: {
				fromJira: (_issue, _version, data) => {
					data!.local_stage = 'Injected';
					return 'New';
				},
				toJira: () => null,
			},
		};
		await updateJiraToLocal(h.plugin, file, {
			key: 'A-1',
			fields: { summary: 'New', local_stage: 'Remote' },
		} as unknown as JiraIssue);
		expect(convert).not.toHaveBeenCalled();
		expect(await h.app.vault.read(file)).toContain('local_stage: Local');
		expect(await h.app.vault.read(file)).toContain('`jira-sync-line-local_stage` Local');
		expect(h.ownership.syncMappingConflicts()).toEqual(['note.local_stage']);
	});
	it('retains pending recovery without patching while registry is opaque and resumes with GET-only recovery', async () => {
		const h = setup(),
			note = h.add(),
			store = new PendingSyncStore(h.plugin, h.environment),
			service = new MoveService(h.plugin, h.environment, store);
		h.fault({ lost: true, committed: true });
		expect((await service.move(request(note.ref))).kind).toBe('pending-sync');
		const before = await h.app.vault.read(note.file),
			offset = h.ledger.length;
		h.fault({});
		h.settings.localStageProperties = { schemaVersion: 99, opaque: true };
		expect((await store.refreshPending('explicit'))[0]).toMatchObject({
			kind: 'still-pending',
			reason: 'local-stage-registry-unavailable',
		});
		expect(await h.app.vault.read(note.file)).toBe(before);
		expect(store.pending()).toHaveLength(1);
		h.settings.localStageProperties = { schemaVersion: 1, properties: {} };
		expect((await store.refreshPending('explicit'))[0].kind).toBe('reconciled');
		expect(h.ledger.slice(offset).every((entry) => entry.method.toUpperCase() === 'GET')).toBe(true);
	});
	it('publishes neither mapping drafts nor queued permissions after failed save/unload', async () => {
		const h = setup(),
			before = h.settings.fieldMapping;
		h.failSave(() => true);
		await expect(h.ownership.applyMappings({ ...before, enableFieldValidation: false })).rejects.toThrow();
		expect(h.settings.fieldMapping).toBe(before);
		h.dispose();
		await expect(h.ownership.reserve('local_stage', owner)).rejects.toThrow('ownership-disposed');
	});
});
