import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { MoveService } from '../../../src/kanban/moveService';
import { fetchAndOpenIssue } from '../../../src/commands/getIssue';
import { updateJiraToLocal } from '../../../src/tools/mapObsidianJiraFields';
import type { JiraIssue } from '../../../src/interfaces';
import { moveHarness, request } from './moveFixtures';
import { captureKanbanNote } from '../../../src/file_operations/kanbanMove';
import type { JiraSettingsInterface } from '../../../src/settings/default';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
beforeEach(() => vi.clearAllMocks());
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});
function setup() {
	const h = moveHarness();
	const problems: string[] = [];
	const store = new PendingSyncStore(h.plugin, h.environment, { onProblem: (reason) => problems.push(reason) });
	const service = new MoveService(h.plugin, h.environment, store);
	return { ...h, store, service, problems };
}
async function stale(h: ReturnType<typeof setup>, ref: Parameters<typeof request>[0]) {
	h.remote.set(ref.issueKey, { status: { id: '2', name: 'In Progress' } });
	h.fault({ reject: true });
	await h.service.move(request(ref, { operationId: `stale-${ref.connectionId}` }));
	h.fault({});
}

describe('durable pending and independent outdated status', () => {
	it('rehydrates a pre-send crash as pending without sending the stored intent', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		const capture = await captureKanbanNote(h.plugin, h.environment, ref, 'note.status');
		await h.store.add({
			operationId: 'crash',
			connectionId: 'a',
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: ref.issueKey,
			filePath: file.path,
			fileCtime: file.stat.ctime,
			originBasePath: 'board.base',
			originViewName: 'Board',
			localProperty: 'status',
			jiraField: 'status',
			statusProperty: 'status',
			mappingSignature: capture.mappingSignature,
			reason: 'dispatching',
			createdAt: 1,
		});
		const snapshot = h.saved() as JiraSettingsInterface;
		h.settings.pendingKanbanSync = JSON.parse(JSON.stringify(snapshot.pendingKanbanSync));
		const restarted = new PendingSyncStore(h.plugin, h.environment);
		expect(restarted.pending()[0].reason).toBe('dispatching');
		expect(h.ledger).toHaveLength(0);
		expect(await restarted.refreshPending('explicit')).toMatchObject([
			{ kind: 'reconciled', confirmedLocalValue: 'To Do' },
		]);
		expect(h.ledger.every((row) => row.method === 'get')).toBe(true);
	});
	it('holds the same issue lock during reconciliation across state-owner instances', async () => {
		const h = setup(),
			{ ref } = h.add();
		h.fault({ lost: true });
		await h.service.move(request(ref));
		h.fault({});
		let release!: () => void;
		h.delay(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		const n = h.ledger.length;
		const refresh = h.store.refreshPending('explicit');
		await vi.waitFor(() => expect(h.ledger).toHaveLength(n + 1));
		const other = new PendingSyncStore(h.plugin, h.environment);
		expect(await other.refreshPending('explicit')).toMatchObject([{ kind: 'still-pending', reason: 'issue-busy' }]);
		expect(await h.service.move(request(ref, { operationId: 'busy' }))).toMatchObject({
			kind: 'blocked',
			reason: 'issue-busy',
		});
		h.delay();
		release();
		expect(await refresh).toMatchObject([{ kind: 'reconciled' }]);
	});
	it('repairs only recorded status and affected property during non-status GET recovery', async () => {
		const h = setup(),
			{ ref, source, file } = h.add();
		source.groupingProperty = 'note.priority';
		source.config.columnsByProperty['note.priority'] = [
			{ id: 'high', value: 'High', label: 'High', collapsed: false, wipLimit: null },
		];
		source.config.fieldTargets = [
			{
				connectionId: 'a',
				property: 'note.priority',
				localValue: 'High',
				jiraField: 'priority',
				jiraValue: { id: '1' },
			},
		];
		h.fault({ lost: true });
		expect(
			await h.service.move(
				request(ref, { groupingProperty: 'note.priority', sourceValue: 'Low', targetColumnId: 'high' }),
			),
		).toMatchObject({ kind: 'pending-sync' });
		h.fault({});
		h.remote.set(ref.issueKey, {
			status: { id: '3', name: 'Review' },
			priority: { id: '3', name: 'Low' },
			keep: 'remote value',
		});
		const n = h.ledger.length;
		expect(await h.store.refreshPending('scheduled')).toMatchObject([{ kind: 'reconciled' }]);
		expect(h.ledger.slice(n).every((row) => row.method === 'get')).toBe(true);
		const content = await h.app.vault.read(file);
		expect(content).toContain('status: Review');
		expect(content).toContain('priority: Low');
		expect(content).toContain('keep: intact');
		expect(content).toContain('`jira-sync-line-status` To Do');
	});
	it('persists before send and blocks a save failure with zero mutations', async () => {
		const h = setup(),
			{ ref } = h.add();
		h.failSave(() => true);
		expect(await h.service.move(request(ref))).toMatchObject({ kind: 'blocked' });
		expect(h.ledger.every((r) => r.method === 'get')).toBe(true);
		expect(h.store.pending()).toHaveLength(0);
	});
	it.each([true, false])(
		'recovers committed=%s lost response across restart using current Jira GET only',
		async (committed) => {
			const h = setup(),
				{ ref, file } = h.add();
			h.fault({ lost: true, committed });
			expect(await h.service.move(request(ref))).toMatchObject({
				kind: 'pending-sync',
				cause: 'outcome-unknown',
				remoteConfirmed: false,
			});
			expect(h.store.pending()).toHaveLength(1);
			expect(JSON.stringify(h.saved())).not.toContain('secret transport');
			expect(await h.service.move(request(ref, { operationId: 'repeat' }))).toMatchObject({ kind: 'blocked' });
			h.fault({});
			h.remote.set(ref.issueKey, { status: { id: '3', name: 'Review' } });
			const restarted = new PendingSyncStore(h.plugin, h.environment);
			expect(restarted.pending()).toHaveLength(1);
			const n = h.ledger.length;
			expect(await restarted.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
			expect(h.ledger.slice(n).every((r) => r.method === 'get')).toBe(true);
			expect(await h.app.vault.read(file)).toContain('status: Review');
			expect(restarted.pending()).toHaveLength(0);
		},
	);
	it.each(['read', 'write', 'journal', 'diagnostic'] as const)(
		'retains the correct durable state after %s recovery failure then clears in one eligible pass',
		async (fault) => {
			const h = setup(),
				{ ref } = h.add();
			await stale(h, ref);
			h.fault({ lost: true });
			await h.service.move(request(ref, { operationId: 'pending' }));
			h.fault({});
			if (fault === 'read') h.fault({ readFailure: true });
			if (fault === 'write') h.app.fileManager.failNext = new Error('unwritable');
			if (fault === 'journal')
				h.failSave(
					(changes) =>
						!!changes &&
						'pendingKanbanSync' in Object(changes) &&
						JSON.stringify(changes).includes('"entries":[]'),
				);
			if (fault === 'diagnostic')
				h.failSave(
					(changes) =>
						!!changes &&
						'outdatedKanbanStatus' in Object(changes) &&
						JSON.stringify(changes).includes('"entries":[]'),
				);
			const n = h.ledger.length;
			const r = await h.store.refreshPending('explicit');
			expect(r[0].kind).toBe(fault === 'diagnostic' ? 'reconciled' : 'still-pending');
			expect(h.store.pending()).toHaveLength(fault === 'diagnostic' ? 0 : 1);
			expect(h.store.outdated()).toHaveLength(1);
			expect(h.ledger.slice(n).every((r) => r.method === 'get')).toBe(true);
			h.fault({});
			h.failSave();
			if (fault === 'diagnostic') {
				h.store.registerLifecycle();
				await fetchAndOpenIssue(h.plugin, h.app.vault.getFileByPath(ref.filePath), ref.issueKey);
				h.dispose();
			} else expect(await h.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
			expect(h.store.pending()).toHaveLength(0);
			expect(h.store.outdated()).toHaveLength(0);
		},
	);
	it('turns confirmed remote/local write failure into pending local-sync-failed', async () => {
		const h = setup(),
			{ ref } = h.add();
		h.app.fileManager.failNext = new Error('disk');
		expect(await h.service.move(request(ref))).toMatchObject({
			kind: 'pending-sync',
			cause: 'local-sync-failed',
			remoteConfirmed: true,
		});
		expect(await h.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
	});
	it.each(['delete', 'rebind', 'mapping', 'connection', 'reuse', 'membership'] as const)(
		'retains pending guards after %s and never writes a substitute',
		async (kind) => {
			const h = setup(),
				{ ref, file, source } = h.add();
			h.store.registerLifecycle();
			h.fault({ lost: true });
			await h.service.move(request(ref));
			h.fault({});
			if (kind === 'delete') await h.app.vault.delete(file);
			if (kind === 'reuse') {
				await h.app.vault.delete(file);
				h.app.vault.seedFile(file.path, '---\nkey: BOARD-1\nstatus: To Do\n---\n', 999);
			}
			if (kind === 'rebind') source.config.connectionBindings[0].connectionId = 'b';
			if (kind === 'mapping')
				h.settings.fieldMapping.fieldMappings.status = { toJira: () => null, fromJira: () => 'other' };
			if (kind === 'connection') h.settings.connections.shift();
			if (kind === 'membership') h.sources.delete(file);
			expect(await h.store.refreshPending('explicit')).toMatchObject([{ kind: 'still-pending' }]);
			expect(h.store.pending()).toHaveLength(1);
			expect(h.app.fileManager.writes).toHaveLength(0);
			h.dispose();
		},
	);
	it('follows owned rename events durably across rehydration', async () => {
		const h = setup(),
			{ ref, file, source } = h.add();
		h.store.registerLifecycle();
		await stale(h, ref);
		h.fault({ lost: true });
		await h.service.move(request(ref));
		h.fault({});
		await h.app.vault.rename(file, 'renamed.md');
		source.config.connectionBindings[0].path = file.path;
		await vi.waitFor(() => expect(h.store.pending()[0].filePath).toBe('renamed.md'));
		expect(h.store.outdated()[0].filePath).toBe('renamed.md');
		const restart = new PendingSyncStore(h.plugin, h.environment);
		expect(await restart.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
		expect(restart.outdated()).toHaveLength(0);
		h.dispose();
	});
	it('schedules only pending records every 60 seconds and shares move locks', async () => {
		vi.useFakeTimers();
		const h = setup(),
			{ ref } = h.add();
		h.store.registerLifecycle();
		await stale(h, ref);
		const n = h.ledger.length;
		await vi.advanceTimersByTimeAsync(60000);
		expect(h.ledger).toHaveLength(n);
		expect(h.store.outdated()).toHaveLength(1);
		h.fault({ lost: true });
		await h.service.move(request(ref));
		h.fault({});
		await vi.advanceTimersByTimeAsync(59999);
		expect(h.store.pending()).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(h.store.pending()).toHaveLength(0);
		expect(h.store.outdated()).toHaveLength(0);
		h.dispose();
	});
	it('serializes concurrent entries and auth/config saves without overwriting either store', async () => {
		const h = setup(),
			a = h.add(),
			b = h.add('BOARD-2', 'b');
		h.fault({ lost: true });
		await Promise.all([
			h.service.move(request(a.ref)),
			h.service.move(request(b.ref, { operationId: 'second' })),
			h.plugin.saveSettings((s) => ({
				connections: s.connections.map((c) => ({ ...c, sessionCookie: 'renewed' })),
			})),
		]);
		expect(h.store.pending()).toHaveLength(2);
		expect(h.settings.connections.every((c) => c.sessionCookie === 'renewed')).toBe(true);
		expect(JSON.stringify(h.store.pending())).not.toMatch(/secret|apiToken|transition|targetValue|toJira/);
	});
	it.each(['pending', 'outdated', 'malformed'] as const)(
		'preserves unsupported or invalid %s state and blocks mutations',
		async (kind) => {
			const h = setup(),
				{ ref } = h.add();
			if (kind === 'pending') h.settings.pendingKanbanSync = { schemaVersion: 9, opaque: 'keep' };
			else if (kind === 'outdated') h.settings.outdatedKanbanStatus = { schemaVersion: 9, opaque: 'keep' };
			else
				h.settings.pendingKanbanSync = {
					schemaVersion: 1,
					entries: [{ operationId: 'bad' }],
				} as typeof h.settings.pendingKanbanSync;
			const before = JSON.stringify(h.settings);
			expect(await h.service.move(request(ref))).toMatchObject({ kind: 'blocked' });
			expect(JSON.stringify(h.settings)).toBe(before);
			expect(h.ledger).toHaveLength(0);
		},
	);
	it('never erases an existing diagnostic on failed comparison, local edits or metadata reads', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		await stale(h, ref);
		const original = structuredClone(h.store.outdated());
		h.fault({ readFailure: true });
		expect((await h.service.move(request(ref))).kind).toBe('blocked');
		await h.app.vault.process(file, (s) => s.replace('To Do', 'In Progress'));
		await h.service.preflight(ref, ['done']);
		expect(h.store.outdated()).toEqual(original);
	});
	it('confirmed exact note/issue disappearance clears only its diagnostic and retains pending', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		h.store.registerLifecycle();
		await stale(h, ref);
		h.fault({ lost: true });
		await h.service.move(request(ref));
		await h.app.vault.delete(file);
		await vi.waitFor(() => expect(h.store.outdated()).toHaveLength(0));
		expect(h.store.pending()).toHaveLength(1);
		h.dispose();
	});
	it('confirmed scoped issue disappearance clears only the diagnostic', async () => {
		const h = setup(),
			{ ref } = h.add();
		await stale(h, ref);
		h.http.mockResolvedValueOnce({ status: 404, json: {}, text: '' });
		await h.service.move(request(ref));
		expect(h.store.outdated()).toHaveLength(0);
	});
});

describe('real normal sync fetch → normal writer → observer evidence', () => {
	it.each(['canonical', 'wrong-persisted-value', 'membership-lost'] as const)(
		'uses persisted exact-file source evidence after normal writer metadata invalidation: %s',
		async (outcome) => {
			const h = setup(),
				{ ref, file } = h.add();
			h.store.registerLifecycle();
			await stale(h, ref);
			let invalidated = false;
			const originalResolve = h.environment.resolveSource;
			const resolve = vi.spyOn(h.environment, 'resolveSource').mockImplementation((identity, origin, current) => {
				if (invalidated && (!current || outcome === 'membership-lost')) return null;
				return originalResolve(identity, origin, current);
			});
			const writer = h.app.fileManager.processFrontMatter;
			vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (target, fn) => {
				await writer(target, fn);
				invalidated = true;
				// Changing the selected account must not replace fetch-captured proof.
				h.settings.currentConnectionIndex = 1;
				if (outcome === 'wrong-persisted-value')
					await h.app.vault.process(target, (content) =>
						content.replace('status: In Progress', 'status: To Do'),
					);
			});
			await fetchAndOpenIssue(h.plugin, file, ref.issueKey);
			if (outcome === 'canonical') {
				expect(h.store.outdated()).toHaveLength(0);
				expect(resolve).toHaveBeenCalledWith(
					ref,
					undefined,
					expect.objectContaining({ key: ref.issueKey, status: 'In Progress' }),
				);
				expect(await h.app.vault.read(file)).toContain('status: In Progress');
			} else expect(h.store.outdated()).toHaveLength(1);
			h.dispose();
		},
	);
	it('retains warning if credentials are replaced after fetch but before writer completion', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		h.store.registerLifecycle();
		await stale(h, ref);
		const writer = h.app.fileManager.processFrontMatter;
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, fn) => {
			await writer(file, fn);
			h.settings.connections[0].apiToken = 'replacement-account-token';
		});
		await expect(fetchAndOpenIssue(h.plugin, file, ref.issueKey)).rejects.toThrow('connection-changed');
		expect(h.store.outdated()).toHaveLength(1);
		h.dispose();
	});
	it('retains diagnostic when the unchanged mapping catches an error during normal writing', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		let fail = false;
		h.settings.fieldMapping.fieldMappings.status = {
			toJira: () => null,
			fromJira: (issue) => {
				if (fail) throw new Error('mapping failed');
				return issue.fields.status.name;
			},
		};
		h.store.registerLifecycle();
		await stale(h, ref);
		fail = true;
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		await fetchAndOpenIssue(h.plugin, file, ref.issueKey);
		expect(log).toHaveBeenCalled();
		expect(h.store.outdated()).toHaveLength(1);
		expect(await h.app.vault.read(file)).toContain('status: To Do');
		h.dispose();
	});
	it('uses fetch-captured account and API version after selection changes at the same URL/key', async () => {
		const h = setup(),
			a = h.add(),
			b = h.add('BOARD-1', 'b');
		h.settings.connections[1].apiVersion = '3';
		h.settings.fieldMapping.fieldMappings.status = {
			toJira: () => null,
			fromJira: (issue, version) => (version === '2' ? issue.fields.status.name : 'wrong API version'),
		};
		h.store.registerLifecycle();
		await stale(h, a.ref);
		await stale(h, b.ref);
		let release!: () => void;
		h.delay(
			() =>
				new Promise<void>((r) => {
					release = r;
				}),
		);
		const sync = fetchAndOpenIssue(h.plugin, a.file, a.ref.issueKey);
		await vi.waitFor(() => expect(h.ledger.at(-1)?.method).toBe('get'));
		h.settings.currentConnectionIndex = 1;
		h.delay();
		release();
		await sync;
		expect(h.store.outdated().map((d) => d.connectionId)).toEqual(['b']);
		expect(await h.app.vault.read(a.file)).toContain('status: In Progress');
		expect(await h.app.vault.read(b.file)).toContain('status: To Do');
		expect(h.http.mock.calls.at(-1)?.[0].headers?.Authorization).toBe('Bearer secret-a');
		h.dispose();
	});
	it.each([
		'omitted-status',
		'no-file',
		'wrong-file',
		'changed-account',
		'mapping-error',
		'response-key',
		'no-evidence',
		'body-failure',
	] as const)('retains warning when sync proof is unusable: %s', async (kind) => {
		const h = setup(),
			{ ref, file } = h.add();
		h.store.registerLifecycle();
		await stale(h, ref);
		if (kind === 'omitted-status') h.settings.fetchIssue.fields = ['summary'];
		if (kind === 'mapping-error')
			h.settings.fieldMapping.fieldMappings.status = {
				toJira: () => null,
				fromJira: () => {
					throw new Error('caught');
				},
			};
		if (kind === 'body-failure') vi.spyOn(h.app.vault, 'process').mockRejectedValueOnce(new Error('body failure'));
		if (kind === 'no-evidence')
			await updateJiraToLocal(h.plugin, file, {
				key: ref.issueKey,
				fields: { status: { id: '2', name: 'In Progress' } },
			} as unknown as JiraIssue);
		else {
			if (kind === 'changed-account')
				h.delay(async () => {
					h.settings.connections[0].username = 'changed';
				});
			if (kind === 'wrong-file')
				h.delay(async () => {
					h.app.vault.seedFile(file.path, '---\nkey: BOARD-1\nstatus: To Do\n---\n', 999);
				});
			if (kind === 'response-key')
				h.http.mockResolvedValueOnce({
					status: 200,
					json: { key: 'OTHER-1', fields: { status: { id: '2', name: 'In Progress' } } },
					text: '',
				});
			await fetchAndOpenIssue(h.plugin, kind === 'no-file' ? null : file, ref.issueKey).catch(() => {});
		}
		expect(h.store.outdated()).toHaveLength(1);
		h.dispose();
	});
});
