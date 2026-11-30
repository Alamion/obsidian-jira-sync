import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { moveHarness } from './moveFixtures';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { StatusRefreshService } from '../../../src/kanban/statusRefresh';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { captureKanbanNote } from '../../../src/file_operations/kanbanMove';
import { kanbanMappings } from '../../../src/tools/mapObsidianJiraFields';
import { RefreshBaselines } from '../../../src/kanban/refreshBaselines';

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

describe('explicit inbound status-only and full-note refresh', () => {
	it('explains ordinary full-refresh skips without falsely reporting a changed connection', async () => {
		const h = setup();
		expect(await h.service.refresh({ ...h.target, ref: null }, () => true, 'all')).toMatchObject({
			kind: 'skipped',
			reason: 'note-not-jira-bound',
		});
		expect(h.ledger).toEqual([]);
	});
	it('refreshes every existing mapped field and body section atomically without creating notes or mutating Jira', async () => {
		const h = setup();
		h.settings.fetchIssue.fields = ['summary'];
		await h.app.vault.process(h.file, (text) => text.replace('priority: Low', 'priority: Low # preserve comment'));
		const process = vi.spyOn(h.app.vault, 'process');
		const beforeFiles = h.app.vault.getMarkdownFiles();
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({ kind: 'updated' });
		const bytes = await h.app.vault.read(h.file);
		expect(bytes).toContain('status: Done');
		expect(bytes).toContain('priority: High # preserve comment');
		expect(bytes).toContain('Body and `jira-sync-line-status`Done');
		expect(bytes).toContain('keep: intact');
		expect(process).toHaveBeenCalledTimes(1);
		expect(h.app.fileManager.writes).toEqual([]);
		expect(h.app.vault.getMarkdownFiles()).toEqual(beforeFiles);
		expect(h.plugin.setFilePathForIssueKey).not.toHaveBeenCalled();
		expect(h.ledger).toHaveLength(1);
		expect(h.ledger[0].method).toBe('get');
		expect(new URL(h.ledger[0].url).searchParams.get('fields')).toBe('*all');
	});
	it.each(['body', 'mapping', 'account', 'binding', 'cancel'] as const)(
		'does not bulk-write after concurrent %s changes',
		async (kind) => {
			const h = setup();
			let active = true;
			const before = await h.app.vault.read(h.file);
			h.delay(async () => {
				if (kind === 'body') await h.app.vault.process(h.file, (text) => text + '\nUser edit\n');
				if (kind === 'mapping')
					h.settings.fieldMapping.fieldMappings.priority = {
						...kanbanMappings(h.plugin).priority,
						fromJira: () => 'Changed',
					};
				if (kind === 'account') h.settings.connections[0].username = 'changed';
				if (kind === 'binding') h.v2.jira.connectionBindings = [];
				if (kind === 'cancel') active = false;
			});
			expect((await h.service.refresh(h.target, () => active, 'all')).kind).not.toBe('updated');
			expect(await h.app.vault.read(h.file)).toBe(before + (kind === 'body' ? '\nUser edit\n' : ''));
		},
	);
	it('rechecks bulk guards inside vault.process and leaves both frontmatter and sections unchanged', async () => {
		const h = setup();
		const before = await h.app.vault.read(h.file);
		const process = h.app.vault.process.bind(h.app.vault);
		vi.spyOn(h.app.vault, 'process').mockImplementationOnce(async (file, callback) => {
			h.v2.jira.connectionBindings = [];
			return process(file, callback);
		});
		expect((await h.service.refresh(h.target, () => true, 'all')).kind).toBe('failed');
		expect(await h.app.vault.read(h.file)).toBe(before);
	});
	it('fails the whole guarded write if a body-section converter fails after frontmatter projection', async () => {
		const h = setup();
		await h.app.vault.process(h.file, (text) => text + '\n`jira-sync-line-description` Old description\n');
		const before = await h.app.vault.read(h.file);
		h.settings.fieldMapping.fieldMappings.description = {
			fromJira: () => {
				throw new Error('converter failure');
			},
			toJira: () => null,
		};
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({
			kind: 'failed',
			reason: 'mapping-failed',
		});
		expect(await h.app.vault.read(h.file)).toBe(before);
	});
	it('never lets a custom converter replace the captured issue identity during a full refresh', async () => {
		const h = setup(),
			before = await h.app.vault.read(h.file);
		h.settings.fieldMapping.fieldMappings.key = {
			fromJira: () => 'OTHER-1',
			toJira: () => null,
		};
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({
			kind: 'failed',
			reason: 'note-key-or-roles-changed',
		});
		expect(await h.app.vault.read(h.file)).toBe(before);
	});
	it('refreshes all existing mapped properties and sections in one guarded note write', async () => {
		const h = setup();
		await h.app.vault.process(
			h.file,
			(text) =>
				text.replace('keep: intact', 'keep: intact # preserved comment') +
				'\n`jira-sync-line-priority` Low\nUnrelated paragraph\n',
		);
		const process = vi.spyOn(h.app.vault, 'process');
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({ kind: 'updated' });
		const after = await h.app.vault.read(h.file);
		expect(after).toContain('priority: High');
		expect(after).toContain('status: Done');
		expect(after).toContain('keep: intact # preserved comment');
		expect(after).toContain('`jira-sync-line-priority`High');
		expect(after).toContain('Unrelated paragraph');
		expect(process).toHaveBeenCalledTimes(1);
		expect(h.app.fileManager.writes).toEqual([]);
		expect(h.ledger).toHaveLength(1);
		expect(h.ledger[0].method).toBe('get');
		expect(h.store.pending()).toEqual([]);
	});
	it.each(['content', 'mapping', 'binding', 'account', 'cancel'] as const)(
		'full refresh refuses a concurrent %s change without a partial note write',
		async (kind) => {
			const h = setup();
			let active = true;
			h.delay(async () => {
				if (kind === 'content') await h.app.vault.process(h.file, (text) => text + '\nUser edit\n');
				if (kind === 'mapping')
					h.settings.fieldMapping.fieldMappings.priority = {
						...kanbanMappings(h.plugin).priority,
						fromJira: () => 'Changed',
					};
				if (kind === 'binding') h.v2.jira.connectionBindings = [];
				if (kind === 'account') h.settings.connections[0].username = 'other';
				if (kind === 'cancel') active = false;
			});
			expect((await h.service.refresh(h.target, () => active, 'all')).kind).not.toBe('updated');
			const after = await h.app.vault.read(h.file);
			expect(after).toContain('status: To Do');
			expect(after).toContain('priority: Low');
			if (kind === 'content') expect(after).toContain('User edit');
			expect(h.app.fileManager.writes).toEqual([]);
			expect(h.ledger.every((entry) => entry.method.toLowerCase() === 'get')).toBe(true);
		},
	);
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
	it.each(['status', 'all'] as const)(
		'clears an exact matching outdated warning after verified %s refresh',
		async (scope) => {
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
			expect(await h.service.refresh(h.target, () => true, scope)).toMatchObject({ kind: 'updated' });
			expect(h.store.outdated()).toEqual([]);
		},
	);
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
	it.each(['status', 'all'] as const)(
		'skips pending notes during %s refresh without recovery or journal clearing',
		async (scope) => {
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
			expect(await h.service.refresh(h.target, () => true, scope)).toMatchObject({
				kind: 'skipped',
				reason: 'issue-already-pending',
			});
			expect(h.store.pending()).toHaveLength(1);
			expect(h.ledger).toEqual([]);
		},
	);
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

describe('incremental full refresh with verified per-note baselines', () => {
	const firstDate = '2026-11-27T10:00:00.000Z';
	async function ready() {
		const h = setup();
		h.remote.get(h.ref.issueKey)!.updated = firstDate;
		expect((await h.service.refresh(h.target, () => true, 'all')).kind).toBe('updated');
		expect(
			new RefreshBaselines(h.plugin).get(
				JSON.stringify([
					(await captureKanbanNote(h.plugin, h.environment, h.ref, 'note.status')).context,
					h.target.path,
					h.target.fileCtime,
					h.ref.issueKey,
				]),
			),
		).toBeDefined();
		const original = h.http.getMockImplementation()!;
		let searchResponse: unknown;
		let duringSearch: (() => Promise<void>) | undefined;
		h.http.mockImplementation(async (p) => {
			if (!new URL(p.url).pathname.endsWith('/search')) return original(p);
			h.ledger.push({ method: p.method!, key: 'search', body: null, url: p.url });
			await duringSearch?.();
			return {
				status: 200,
				json: searchResponse ?? {
					startAt: 0,
					total: 1,
					issues: [{ key: h.ref.issueKey, fields: { updated: h.remote.get(h.ref.issueKey)!.updated } }],
				},
				text: '',
			} as Awaited<ReturnType<typeof original>>;
		});
		h.ledger.length = 0;
		const run = () => h.service.refresh(h.target, () => true, 'all', h.service.createIncrementalRun([h.target]));
		return {
			...h,
			run,
			search: (response: unknown) => {
				searchResponse = response;
			},
			during: (fn: () => Promise<void>) => {
				duringSearch = fn;
			},
		};
	}
	it('uses a fresh batched read, no full GET or note write after restart with an unchanged baseline', async () => {
		const h = await ready();
		const service = new StatusRefreshService(h.plugin, h.environment, h.store);
		const process = vi.spyOn(h.app.vault, 'process');
		expect(
			await service.refresh(h.target, () => true, 'all', service.createIncrementalRun([h.target])),
		).toMatchObject({ kind: 'current', unchangedInJira: true });
		expect(process).not.toHaveBeenCalled();
		expect(h.ledger).toHaveLength(1);
		expect(new URL(h.ledger[0].url).searchParams.get('fields')).toBe('updated');
		expect(await h.run()).toMatchObject({ kind: 'current' });
		expect(h.ledger).toHaveLength(2); // No cross-invocation cache.
	});
	it('plans an unverified note without an issue request, mutation or baseline invalidation', async () => {
		const h = setup();
		const before = await h.app.vault.read(h.file);
		const process = vi.spyOn(h.app.vault, 'process');
		expect(
			await h.service.refresh(
				h.target,
				() => true,
				'all',
				h.service.createIncrementalRun([h.target]),
				undefined,
				true,
			),
		).toMatchObject({ kind: 'current', requiresRefresh: true });
		expect(h.ledger).toEqual([]);
		expect(process).not.toHaveBeenCalled();
		expect(await h.app.vault.read(h.file)).toBe(before);
	});
	it.each(['unchanged', 'remote', 'local', 'mapping'] as const)(
		'plans %s safely before a later separately guarded execution',
		async (mode) => {
			const h = await ready();
			if (mode === 'remote') h.remote.get(h.ref.issueKey)!.updated = '2026-11-28T10:00:00.000Z';
			if (mode === 'local') await h.app.vault.process(h.file, (text) => text + '\nLocal edit\n');
			if (mode === 'mapping') h.settings.fetchIssue.expand.push('changelog');
			const before = await h.app.vault.read(h.file);
			const process = vi.spyOn(h.app.vault, 'process');
			const incremental = h.service.createIncrementalRun([h.target]);
			const planned = await h.service.refresh(h.target, () => true, 'all', incremental, undefined, true);
			expect(process).not.toHaveBeenCalled();
			expect(await h.app.vault.read(h.file)).toBe(before);
			expect(h.ledger.every((row) => row.key === 'search')).toBe(true);
			if (mode === 'unchanged') expect(planned.unchangedInJira).toBe(true);
			else {
				expect(planned.requiresRefresh).toBe(true);
				h.v2.jira.connectionBindings = [];
				expect((await h.service.refresh(h.target, () => true, 'all', incremental)).kind).toBe('failed');
				expect(process).not.toHaveBeenCalled();
			}
		},
	);
	it('full bootstrap does not issue pointless searches and missing updated never authorizes a skip', async () => {
		const h = setup();
		const run = () => h.service.refresh(h.target, () => true, 'all', h.service.createIncrementalRun([h.target]));
		expect((await run()).kind).toBe('updated');
		expect(await run()).toEqual({ path: h.target.path, kind: 'current' });
		expect(h.settings.kanbanRefreshBaselines).toBeUndefined();
		expect(h.ledger.every((row) => new URL(row.url).pathname.includes('/issue/'))).toBe(true);
	});
	it('reads and atomically maps a changed issue, then persists its new successful version', async () => {
		const h = await ready();
		Object.assign(h.remote.get(h.ref.issueKey)!, {
			updated: '2026-11-27T10:01:00.000Z',
			priority: { id: '2', name: 'Medium' },
		});
		expect(await h.run()).toMatchObject({ kind: 'updated' });
		expect(await h.app.vault.read(h.file)).toContain('priority: Medium');
		expect(h.ledger.map((row) => row.key)).toEqual(['search', h.ref.issueKey]);
		h.ledger.length = 0;
		expect(await h.run()).toMatchObject({ kind: 'current' });
		expect(h.ledger.map((row) => row.key)).toEqual(['search']);
	});
	it.each(['content', 'mapping', 'account', 'baseline', 'expand', 'ownership'] as const)(
		'does a full GET after %s invalidation',
		async (kind) => {
			const h = await ready();
			if (kind === 'content') await h.app.vault.process(h.file, (text) => text + '\nLocal paragraph\n');
			if (kind === 'mapping')
				h.settings.fieldMapping.fieldMappings.priority = {
					...kanbanMappings(h.plugin).priority,
					fromJira: () => 'Changed',
				};
			if (kind === 'account') h.settings.connections[0].email = 'different@example.invalid';
			if (kind === 'baseline') h.settings.kanbanRefreshBaselines = undefined;
			if (kind === 'expand') h.settings.fetchIssue.expand.push('changelog');
			if (kind === 'ownership')
				h.settings.localStageProperties = {
					schemaVersion: 1,
					properties: { 'note.keep': [{ basePath: 'other.base', viewId: 'local' }] },
				};
			const result = await h.run();
			expect(result.kind).not.toBe('failed');
			expect(result.unchangedInJira).toBeUndefined();
			expect(h.ledger.map((row) => row.key)).toEqual([h.ref.issueKey]);
			if (kind === 'content') expect(await h.app.vault.read(h.file)).toContain('Local paragraph');
		},
	);
	it.each([null, 'not-a-date', undefined])(
		'falls back to full GET for a missing search version: %s',
		async (updated) => {
			const h = await ready();
			h.search({ startAt: 0, total: 1, issues: [{ key: h.ref.issueKey, fields: { updated } }] });
			expect(await h.run()).toMatchObject({ kind: 'current' });
			expect(h.ledger.map((row) => row.key)).toEqual(['search', h.ref.issueKey]);
		},
	);
	it('does not interpret omitted keys as unchanged', async () => {
		const h = await ready();
		h.search({ startAt: 0, total: 0, issues: [] });
		expect(await h.run()).toMatchObject({ kind: 'current' });
		expect(h.ledger.map((row) => row.key)).toEqual(['search', h.ref.issueKey]);
	});
	it.each(['body', 'account', 'binding', 'mapping', 'cancel'] as const)(
		'revalidates %s after a search wait',
		async (kind) => {
			const h = await ready();
			let active = true;
			h.during(async () => {
				if (kind === 'body') await h.app.vault.process(h.file, (text) => text + '\nConcurrent edit\n');
				if (kind === 'account') h.settings.connections[0].apiToken = 'changed-credential';
				if (kind === 'binding') h.v2.jira.connectionBindings = [];
				if (kind === 'mapping')
					h.settings.fieldMapping.fieldMappings.priority = {
						...kanbanMappings(h.plugin).priority,
						fromJira: () => 'Changed',
					};
				if (kind === 'cancel') active = false;
			});
			const result = await h.service.refresh(
				h.target,
				() => active,
				'all',
				h.service.createIncrementalRun([h.target]),
			);
			expect(result.kind).not.toBe('current');
			expect(h.ledger.map((row) => row.key)).toEqual(['search']);
		},
	);
	it('preserves unknown future/corrupt baseline state and uses full refresh', async () => {
		const h = await ready();
		const future = { schemaVersion: 99, entries: [], future: 'preserve' };
		h.settings.kanbanRefreshBaselines = future;
		expect(await h.run()).toMatchObject({ kind: 'current' });
		expect(h.settings.kanbanRefreshBaselines).toEqual(future);
		expect(h.ledger.map((row) => row.key)).toEqual([h.ref.issueKey]);
	});
	it('cannot retain a previous baseline after a failed full attempt', async () => {
		const h = await ready();
		h.fault({ readFailure: true });
		expect((await h.service.refresh(h.target, () => true, 'all')).kind).toBe('failed');
		expect(h.settings.kanbanRefreshBaselines).toMatchObject({ schemaVersion: 1, entries: [] });
		h.fault({});
		h.ledger.length = 0;
		expect(await h.run()).toMatchObject({ kind: 'current' });
		expect(h.ledger.map((row) => row.key)).toEqual([h.ref.issueKey]);
	});
	it('does not bless a local edit after the guarded writer committed', async () => {
		const h = await ready();
		const clear = h.store.clearOutdatedAfterRepair.bind(h.store);
		vi.spyOn(h.store, 'clearOutdatedAfterRepair').mockImplementation(async (...args) => {
			await h.app.vault.process(h.file, (text) => text + '\nLate user edit\n');
			return clear(...args);
		});
		expect((await h.service.refresh(h.target, () => true, 'all')).kind).not.toBe('failed');
		expect(h.settings.kanbanRefreshBaselines).toMatchObject({ entries: [] });
	});
	it('keeps explicit full refresh available even with a valid unchanged baseline', async () => {
		const h = await ready();
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({ kind: 'current' });
		expect(h.ledger.map((row) => row.key)).toEqual([h.ref.issueKey]);
	});
	it('skips pending work before a version search and never clears/replays the journal', async () => {
		const h = await ready();
		vi.spyOn(h.store, 'isPending').mockReturnValue(true);
		expect(await h.run()).toMatchObject({ kind: 'skipped', reason: 'issue-already-pending' });
		expect(h.ledger).toEqual([]);
	});
	it('cannot use an unchanged baseline to bypass an outstanding outdated-status warning', async () => {
		const h = await ready();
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
			observedLocalStatus: 'Done',
			observedJiraStatus: { id: '4', name: 'Done' },
		});
		expect(await h.run()).toMatchObject({ kind: 'current' });
		expect(h.ledger.map((row) => row.key)).toEqual([h.ref.issueKey]);
		expect(h.store.outdated()).toEqual([]);
	});
	it('does not seed a baseline when durable persistence fails', async () => {
		const h = setup();
		h.remote.get(h.ref.issueKey)!.updated = firstDate;
		h.failSave(() => true);
		expect((await h.service.refresh(h.target, () => true, 'all')).kind).toBe('failed');
		expect(h.settings.kanbanRefreshBaselines).toBeUndefined();
		expect(await h.app.vault.read(h.file)).toContain('status: Done');
	});
});
