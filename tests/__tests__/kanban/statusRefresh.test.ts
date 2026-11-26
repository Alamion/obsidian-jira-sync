import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { moveHarness } from './moveFixtures';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { StatusRefreshService } from '../../../src/kanban/statusRefresh';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { captureKanbanNote } from '../../../src/file_operations/kanbanMove';
import { kanbanMappings } from '../../../src/tools/mapObsidianJiraFields';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
function setup() {
	const h = moveHarness(),
		note = h.add();
	const v2 = emptyBoardConfigV2();
	v2.viewId = 'status-review';
	v2.mode = 'jira';
	v2.jira.fields = structuredClone(note.source.config.fields);
	v2.jira.connectionBindings = [
		{
			path: note.file.path,
			fileCtime: note.file.stat.ctime,
			issueKey: note.ref.issueKey,
			connectionId: note.ref.connectionId,
		},
	];
	note.source.boardConfigV2 = v2;
	const store = new PendingSyncStore(h.plugin, h.environment);
	const service = new StatusRefreshService(h.plugin, h.environment, store);
	const target = { path: note.file.path, fileCtime: note.file.stat.ctime, ref: note.ref };
	h.remote.set(note.ref.issueKey, { status: { id: '4', name: 'Done' }, priority: { id: '1', name: 'High' } });
	const refresh = (active = () => true) => service.refresh(target, active);
	return { ...h, ...note, v2, store, service, target, refresh };
}

describe('explicit inbound status-only refresh', () => {
	it('never writes status over an aliased Jira identity property', async () => {
		const h = setup();
		h.source.config.fields.key = 'note.status';
		h.v2.jira.fields.key = 'note.status';
		await h.app.vault.process(h.file, (text) => text.replace('status: To Do', `status: ${h.ref.issueKey}`));
		expect((await h.refresh()).kind).not.toBe('updated');
		expect(h.ledger).toEqual([]);
		expect(h.app.fileManager.writes).toEqual([]);
	});
	it('repairs a remote-only change on V2, preserves body/other properties and never mutates Jira', async () => {
		const h = setup();
		const before = await h.app.vault.read(h.file);
		expect(await h.refresh()).toMatchObject({ kind: 'updated' });
		const after = await h.app.vault.read(h.file);
		expect(parse(/^---\n([\s\S]*?)\n---/.exec(after)![1])).toMatchObject({
			status: 'Done',
			priority: 'Low',
			keep: 'intact',
		});
		expect(after.split('---\n').pop()).toBe(before.split('---\n').pop());
		expect(h.ledger).toHaveLength(1);
		expect(h.ledger[0].method).toBe('get');
		expect(new URL(h.ledger[0].url).searchParams.get('fields')).toBe('status');
		expect(h.store.pending()).toEqual([]);
	});
	it('does not rewrite an already-current local status', async () => {
		const h = setup(),
			before = await h.app.vault.read(h.file);
		h.remote.set(h.ref.issueKey, { status: { id: '1', name: 'To Do' } });
		expect(await h.refresh()).toMatchObject({ kind: 'current' });
		expect(h.app.fileManager.writes).toEqual([]);
		expect(await h.app.vault.read(h.file)).toBe(before);
	});
	it('clears an exact matching outdated warning only after verifying the repaired local status', async () => {
		const h = setup();
		const capture = await captureKanbanNote(h.plugin, h.environment, h.ref, 'note.status');
		await h.store.recordOutdated({
			connectionId: h.ref.connectionId,
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: h.ref.issueKey,
			filePath: h.file.path,
			fileCtime: h.file.stat.ctime,
			statusProperty: 'status',
			mappingSignature: capture.statusMappingSignature,
			observedAt: 1,
			observedLocalStatus: 'To Do',
			observedJiraStatus: { id: '4', name: 'Done' },
		});
		expect(await h.refresh()).toMatchObject({ kind: 'updated' });
		expect(h.store.outdated()).toEqual([]);
	});
	it.each(['unbound', 'stale', 'local', 'ambiguous', 'unsupported'] as const)(
		'fails closed before GET: %s',
		async (kind) => {
			const h = setup();
			if (kind === 'unbound') h.v2.jira.connectionBindings = [];
			if (kind === 'stale') h.v2.jira.connectionBindings[0].fileCtime = 0;
			if (kind === 'local') h.v2.mode = 'local';
			if (kind === 'ambiguous') h.v2.jira.connectionBindings.push(h.v2.jira.connectionBindings[0]);
			if (kind === 'unsupported') h.settings.pendingKanbanSync = { schemaVersion: 999 };
			expect((await h.refresh()).kind).not.toBe('updated');
			expect(h.ledger).toEqual([]);
			expect(h.app.fileManager.writes).toEqual([]);
		},
	);
	it('does not overwrite a user status edit made while GET is in flight', async () => {
		const h = setup();
		h.delay(async () => {
			await h.app.vault.process(h.file, (text) => text.replace('status: To Do', 'status: Manual'));
		});
		expect(await h.refresh()).toMatchObject({ kind: 'skipped', reason: 'local-status-changed' });
		expect(await h.app.vault.read(h.file)).toContain('status: Manual');
		expect(h.app.fileManager.writes).toEqual([]);
	});
	it('rechecks a status edit inside the atomic host callback', async () => {
		const h = setup();
		const original = vi.mocked(h.app.fileManager.processFrontMatter).getMockImplementation()!;
		vi.mocked(h.app.fileManager.processFrontMatter).mockImplementation(async (file, callback) => {
			await h.app.vault.process(file, (text) => text.replace('status: To Do', 'status: Manual'));
			return original(file, callback);
		});
		expect(await h.refresh()).toMatchObject({ kind: 'failed', reason: 'local-status-changed' });
		expect(await h.app.vault.read(h.file)).toContain('status: Manual');
	});
	it.each(['cancel', 'binding', 'account', 'mapping'] as const)(
		'does not write when %s changes during GET',
		async (kind) => {
			const h = setup();
			let active = true;
			h.delay(async () => {
				if (kind === 'cancel') active = false;
				if (kind === 'binding') h.v2.jira.connectionBindings = [];
				if (kind === 'account') h.settings.connections[0].username = 'other';
				if (kind === 'mapping')
					h.settings.fieldMapping.fieldMappings.status = {
						...kanbanMappings(h.plugin).status,
						fromJira: () => 'Changed',
					};
			});
			expect((await h.refresh(() => active)).kind).not.toBe('updated');
			expect(h.app.fileManager.writes).toEqual([]);
		},
	);
	it('retains warnings and local state after a failed Jira read', async () => {
		const h = setup(),
			before = await h.app.vault.read(h.file);
		h.fault({ readFailure: true });
		expect(await h.refresh()).toMatchObject({ kind: 'failed' });
		expect(await h.app.vault.read(h.file)).toBe(before);
		expect(h.app.fileManager.writes).toEqual([]);
	});
	it('skips pending notes without performing recovery or clearing their journal', async () => {
		const h = setup();
		const capture = await captureKanbanNote(h.plugin, h.environment, h.ref, 'note.status');
		await h.store.add({
			operationId: 'pending-status',
			connectionId: h.ref.connectionId,
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: h.ref.issueKey,
			filePath: h.file.path,
			fileCtime: h.file.stat.ctime,
			originBasePath: capture.originBasePath,
			originViewName: capture.originViewName,
			localProperty: 'status',
			statusProperty: 'status',
			jiraField: 'status',
			mappingSignature: capture.mappingSignature,
			reason: 'outcome-unknown',
			createdAt: 1,
		});
		expect(await h.refresh()).toMatchObject({ kind: 'skipped', reason: 'issue-already-pending' });
		expect(h.store.pending()).toHaveLength(1);
		expect(h.ledger).toEqual([]);
	});
	it('reports failed durable warning clearance without replaying or rolling back a successful local write', async () => {
		const h = setup(),
			capture = await captureKanbanNote(h.plugin, h.environment, h.ref, 'note.status');
		await h.store.recordOutdated({
			connectionId: h.ref.connectionId,
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: h.ref.issueKey,
			filePath: h.file.path,
			fileCtime: h.file.stat.ctime,
			statusProperty: 'status',
			mappingSignature: capture.statusMappingSignature,
			observedAt: 1,
			observedLocalStatus: 'To Do',
			observedJiraStatus: { id: '4', name: 'Done' },
		});
		h.failSave(() => true);
		expect(await h.refresh()).toMatchObject({ kind: 'failed', reason: 'kanban-persistence-failed' });
		expect(await h.app.vault.read(h.file)).toContain('status: Done');
		expect(h.store.outdated()).toHaveLength(1);
		expect(h.app.fileManager.writes).toHaveLength(1);
		expect(h.ledger).toHaveLength(1);
	});
	it('does not clear stale warning signatures just because a local status was written', async () => {
		const h = setup(),
			capture = await captureKanbanNote(h.plugin, h.environment, h.ref, 'note.status');
		await h.store.recordOutdated({
			connectionId: h.ref.connectionId,
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: h.ref.issueKey,
			filePath: h.file.path,
			fileCtime: h.file.stat.ctime,
			statusProperty: 'status',
			mappingSignature: 'old-mapping',
			observedAt: 1,
			observedLocalStatus: 'To Do',
			observedJiraStatus: { id: '4', name: 'Done' },
		});
		expect(await h.refresh()).toMatchObject({ kind: 'failed', reason: 'status-repair-unconfirmed' });
		expect(h.store.outdated()).toHaveLength(1);
	});
});
