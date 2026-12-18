import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveService } from '../../../src/kanban/moveService';
import { indexStatusOffers, resolveStatusCandidates } from '../../../src/kanban/moves/statusRouting';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { moveHarness, request } from './moveFixtures';
import { NO_VALUE_ID, UNLISTED_ID } from '../../../src/kanban/boardConfig';
import { canRequestScopedMutation } from '../../../src/api/nodeMutationTransport';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
function setup() {
	const h = moveHarness();
	const store = new PendingSyncStore(h.plugin, h.environment);
	const service = new MoveService(h.plugin, h.environment, store);
	return { ...h, store, service };
}

describe('scoped move orchestration', () => {
	it.each([
		[2, 50],
		[25, 50],
		[2, 100],
		[25, 100],
	])('indexes 50 actions once for %i columns with %i names', (n, size) => {
		const scope = {
			connectionId: 'a',
			issueKey: 'EX-1',
			generation: 1,
			statusBindings: [],
			localValue: { kind: 'no-value' as const },
		};
		let visits = 0;
		const offers = Array.from({ length: 50 }, (_, i) => ({
			...scope,
			actionId: String(i),
			actionName: 'Go',
			destination: { id: String(i), name: `Stage ${i}` },
			fields: {},
			hasScreen: false,
		}));
		const index = indexStatusOffers(
			scope,
			new Proxy(offers, {
				get(target, key, receiver) {
					if (typeof key === 'string' && /^\d+$/.test(key)) visits++;
					return Reflect.get(target, key, receiver);
				},
			}),
		);
		let count = 0;
		for (let i = 0; i < n; i++) {
			const representedValues = Array.from({ length: size / n }, (_, j) => `Stage ${i + j * n}`);
			count += resolveStatusCandidates(
				{ id: `c${i}`, label: 'Target', collapsed: false, representedValues },
				scope,
				index,
				[],
			).candidates.length;
		}
		expect([count, visits]).toEqual([50, 50]);
	});
	it('blocks unavailable mutation transports before preflight reads, journal writes or sends', async () => {
		vi.mocked(canRequestScopedMutation).mockReturnValue(false);
		try {
			const h = setup(),
				{ ref } = h.add();
			expect(await h.service.preflight(ref, ['done'])).toMatchObject([
				{ state: 'blocked', reason: 'mutation-transport-unavailable' },
			]);
			expect(await h.service.move(request(ref))).toMatchObject({
				kind: 'blocked',
				reason: 'mutation-transport-unavailable',
			});
			expect(h.ledger).toEqual([]);
			expect(h.plugin.saveSettings).not.toHaveBeenCalled();
			expect(h.store.pending()).toEqual([]);
		} finally {
			vi.mocked(canRequestScopedMutation).mockReturnValue(true);
		}
	});
	it('accepts the model No value source for an empty mapped frontmatter scalar', async () => {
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
		await h.app.vault.process(file, (text) => text.replace('priority: Low', 'priority: "  "'));
		expect(
			await h.service.move(
				request(ref, { groupingProperty: 'note.priority', sourceValue: null, targetColumnId: 'high' }),
			),
		).toMatchObject({ kind: 'success', confirmedLocalValue: 'High' });
	});
	it('blocks fallback targets individually while retaining allowed current offers', async () => {
		const h = setup(),
			{ ref } = h.add();
		expect(await h.service.preflight(ref, ['done', UNLISTED_ID, NO_VALUE_ID])).toMatchObject([
			{ columnId: 'done', state: 'allowed' },
			{ columnId: UNLISTED_ID, state: 'blocked' },
			{ columnId: NO_VALUE_ID, state: 'blocked' },
		]);
	});
	it.each(['required', 'unknown', 'multiple'] as const)(
		'requires safe current action selection: %s',
		async (kind) => {
			const h = setup(),
				{ ref } = h.add();
			const original = h.http.getMockImplementation()!;
			h.http.mockImplementation(async (params) => {
				if (!params.url.includes('/transitions') || params.method !== 'get') return original(params);
				const offer = {
					id: 'finish',
					name: 'Finish',
					to: { id: '4', name: 'Done' },
					hasScreen: true,
					...(kind === 'unknown'
						? {}
						: {
								fields:
									kind === 'required' ? { resolution: { name: 'Resolution', required: true } } : {},
							}),
				};
				return {
					status: 200,
					json: { transitions: kind === 'multiple' ? [offer, { ...offer, id: 'finish-again' }] : [offer] },
					text: '',
				};
			});
			expect((await h.service.move(request(ref))).kind).toBe('blocked');
			expect(h.ledger.filter((r) => r.method === 'post')).toHaveLength(0);
			if (kind === 'multiple') {
				expect(
					(await h.service.move(request(ref, { operationId: 'chosen', chosenTransitionId: 'finish-again' })))
						.kind,
				).toBe('success');
				expect(h.ledger.find((r) => r.method === 'post')?.body).toEqual({ transition: { id: 'finish-again' } });
			}
		},
	);
	it('persists dispatch state before the issue mutation and bounds different-issue concurrency', async () => {
		const h = setup();
		const cards = [1, 2, 3, 4].map((i) => h.add(`BOARD-${i}`));
		const releases: Array<() => void> = [];
		h.delay(() => new Promise<void>((resolve) => releases.push(resolve)));
		const moves = cards.map((card, i) => h.service.move(request(card.ref, { operationId: `concurrent-${i}` })));
		await vi.waitFor(() => expect(h.ledger).toHaveLength(3));
		expect(h.ledger.every((r) => r.method === 'get')).toBe(true);
		h.delay(async () => {
			if (h.ledger.at(-1)?.method === 'post') {
				const key = h.ledger.at(-1)!.key;
				expect(h.store.pending().find((entry) => entry.issueKey === key)?.reason).toBe('dispatching');
				expect(JSON.stringify(h.saved())).toContain(key);
			}
		});
		releases.forEach((release) => release());
		expect((await Promise.all(moves)).every((result) => result.kind === 'success')).toBe(true);
	});
	it('blocks changed canonical target binding before dispatch', async () => {
		const h = setup(),
			{ ref, source } = h.add();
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
		h.delay(async () => {
			if (h.ledger.at(-1)?.url.includes('/editmeta')) source.config.fieldTargets[0].jiraValue = { id: '3' };
		});
		expect(
			await h.service.move(
				request(ref, { groupingProperty: 'note.priority', sourceValue: 'Low', targetColumnId: 'high' }),
			),
		).toMatchObject({ kind: 'blocked', reason: 'stale-source' });
		expect(h.ledger.every((row) => row.method === 'get')).toBe(true);
	});
	it.each(['clear', 'already-current'] as const)(
		'handles a non-status %s without expanding its write scope',
		async (kind) => {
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
			if (kind === 'already-current')
				h.remote.set(ref.issueKey, { status: { id: '1', name: 'To Do' }, priority: { id: '1', name: 'High' } });
			expect(
				await h.service.move(
					request(ref, {
						groupingProperty: 'note.priority',
						sourceValue: 'Low',
						targetColumnId: kind === 'clear' ? NO_VALUE_ID : 'high',
					}),
				),
			).toMatchObject({ kind: 'success' });
			expect(h.ledger.filter((row) => row.method === 'put').map((row) => row.body)).toEqual(
				kind === 'clear' ? [{ fields: { priority: null } }] : [],
			);
			expect(await h.app.vault.read(file)).toContain('status: To Do');
			if (kind === 'clear') expect(await h.app.vault.read(file)).not.toMatch(/^priority:/m);
		},
	);
	it.each(['readback', 'mapping', 'journal-cleanup'] as const)(
		'retains conservative pending state after confirmed success and %s failure',
		async (kind) => {
			const h = setup(),
				{ ref } = h.add();
			if (kind === 'readback')
				h.delay(async () => {
					if (h.ledger.at(-1)?.method === 'post') h.fault({ readFailure: true });
				});
			if (kind === 'mapping')
				h.settings.fieldMapping.fieldMappings.status = {
					toJira: () => null,
					fromJira: (issue) => {
						if (issue.fields.status.name === 'Done') throw new Error('caught mapping');
						return issue.fields.status.name;
					},
				};
			if (kind === 'journal-cleanup')
				h.failSave(
					(changes) => JSON.stringify(changes) === '{"pendingKanbanSync":{"schemaVersion":1,"entries":[]}}',
				);
			expect(await h.service.move(request(ref))).toMatchObject({
				kind: 'pending-sync',
				cause: 'local-sync-failed',
				remoteConfirmed: true,
			});
			expect(h.store.pending()).toHaveLength(1);
			expect(h.ledger.filter((row) => row.method === 'post')).toHaveLength(1);
		},
	);
	it('returns the warning and persistence failure if a new diagnostic cannot be saved', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		h.remote.set(ref.issueKey, { status: { id: '2', name: 'In Progress' } });
		h.failSave((changes) => !!changes && 'outdatedKanbanStatus' in Object(changes));
		const before = await h.app.vault.read(file);
		expect(await h.service.move(request(ref))).toMatchObject({
			kind: 'blocked',
			reason: 'outdated-status-persistence-failed',
			outdatedStatus: { observedJiraStatus: { id: '2', name: 'In Progress' } },
		});
		expect(await h.app.vault.read(file)).toBe(before);
		expect(h.store.outdated()).toHaveLength(0);
		expect(h.store.pending()).toHaveLength(0);
	});
	it('returns local same-value no-op with zero requests, writes or saves', async () => {
		const h = setup(),
			{ ref } = h.add();
		expect(await h.service.move(request(ref, { targetColumnId: 'todo' }))).toMatchObject({ kind: 'no-op' });
		expect(h.ledger).toHaveLength(0);
		expect(h.plugin.saveSettings).not.toHaveBeenCalled();
	});
	it('publishes checking permissions then fetches fresh offers at drop and reads canonical value before local writing', async () => {
		const h = setup(),
			{ ref, file } = h.add();
		const states: string[] = [];
		const p = h.service.preflight(ref, ['done'], (v) => states.push(v[0].state));
		expect(states).toEqual(['checking']);
		expect((await p)[0]).toMatchObject({ state: 'allowed', actionIds: ['finish'] });
		const result = await h.service.move(request(ref));
		expect(result).toMatchObject({ kind: 'success', confirmedLocalValue: 'Done' });
		expect(h.ledger.filter((r) => r.url.includes('/transitions') && r.method === 'get')).toHaveLength(2);
		expect(h.ledger.filter((r) => r.method === 'post').map((r) => r.body)).toEqual([
			{ transition: { id: 'finish' } },
		]);
		expect(h.ledger.at(-1)?.method).toBe('get');
		expect(await h.app.vault.read(file)).toContain('status: Done');
		expect(h.store.pending()).toHaveLength(0);
	});
	it.each(['generation', 'source', 'duplicate', 'unsupported', 'unknown-column'] as const)(
		'blocks %s without writes',
		async (kind) => {
			const h = setup(),
				{ ref, source } = h.add();
			const req = request(ref);
			if (kind === 'generation') source.dataGeneration++;
			if (kind === 'source') req.sourceValue = 'other';
			if (kind === 'duplicate') source.scopedIssueCount = 2;
			if (kind === 'unsupported') {
				source.groupingProperty = 'formula.status';
				req.groupingProperty = 'formula.status';
			}
			if (kind === 'unknown-column') req.targetColumnId = 'unlisted';
			expect(await h.service.move(req)).toMatchObject({ kind: 'blocked' });
			expect(h.ledger).toHaveLength(0);
		},
	);
	it('blocks stale transition offers and requires explicit action choice', async () => {
		const h = setup(),
			{ ref } = h.add();
		await h.service.preflight(ref, ['done']);
		h.http.mockImplementationOnce(async () => ({
			status: 200,
			json: { key: ref.issueKey, fields: { status: { id: '1', name: 'To Do' } } },
			text: '',
		}));
		h.http.mockImplementationOnce(async () => ({ status: 200, json: { transitions: [] }, text: '' }));
		expect(await h.service.move(request(ref))).toMatchObject({ kind: 'blocked' });
		expect(h.ledger.filter((r) => r.method === 'post')).toHaveLength(0);
	});
	it.each([false, true])(
		'preserves rejection bytes and reason; stale=%s creates only independent diagnostic',
		async (stale) => {
			const h = setup(),
				{ ref, file } = h.add();
			if (stale) h.remote.set(ref.issueKey, { status: { id: '2', name: 'In Progress' } });
			h.fault({ reject: true });
			const before = await h.app.vault.read(file);
			const result = await h.service.move(request(ref));
			expect(result).toMatchObject({ kind: 'rejected', reason: expect.stringContaining('Workflow refused') });
			expect(await h.app.vault.read(file)).toBe(before);
			expect(h.app.fileManager.writes).toHaveLength(0);
			expect(h.store.pending()).toHaveLength(0);
			expect(h.store.outdated()).toHaveLength(stale ? 1 : 0);
			expect(!!result.outdatedStatus).toBe(stale);
		},
	);
	it.each(['success', 'write-failure', 'diagnostic-cleanup'] as const)(
		'repairs stale diagnostic through successful status move: %s',
		async (fault) => {
			const h = setup(),
				{ ref, file } = h.add();
			h.remote.set(ref.issueKey, { status: { id: '2', name: 'In Progress' } });
			h.fault({ reject: true });
			await h.service.move(request(ref));
			h.fault({});
			if (fault === 'write-failure') h.app.fileManager.failNext = new Error('disk');
			if (fault === 'diagnostic-cleanup')
				h.failSave(
					(changes) =>
						!!changes &&
						'outdatedKanbanStatus' in Object(changes) &&
						JSON.stringify(changes).includes('"entries":[]'),
				);
			const r = await h.service.move(request(ref, { operationId: 'repair' }));
			expect(r.kind).toBe(fault === 'write-failure' ? 'pending-sync' : 'success');
			expect(h.store.outdated()).toHaveLength(fault === 'success' ? 0 : 1);
			if (fault !== 'write-failure') expect(await h.app.vault.read(file)).toContain('status: Done');
		},
	);
	it('canonical-syncs without mutation if Jira already equals target', async () => {
		const h = setup(),
			{ ref } = h.add();
		h.remote.set(ref.issueKey, { status: { id: '4', name: 'Done' } });
		expect(await h.service.move(request(ref))).toMatchObject({ kind: 'success' });
		expect(h.ledger.every((r) => r.method === 'get')).toBe(true);
	});
	it('writes only a validated non-status field and retains a status warning unless status agrees', async () => {
		const h = setup(),
			{ ref, file, source } = h.add();
		h.remote.set(ref.issueKey, { status: { id: '2', name: 'In Progress' }, priority: { id: '3', name: 'Low' } });
		h.fault({ reject: true });
		await h.service.move(request(ref));
		h.fault({});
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
		expect(
			await h.service.move(
				request(ref, {
					operationId: 'priority',
					groupingProperty: 'note.priority',
					sourceValue: 'Low',
					targetColumnId: 'high',
				}),
			),
		).toMatchObject({ kind: 'success' });
		expect(h.ledger.filter((r) => r.method === 'put').map((r) => r.body)).toEqual([
			{ fields: { priority: { id: '1' } } },
		]);
		expect(await h.app.vault.read(file)).toContain('status: To Do');
		expect(h.store.outdated()).toHaveLength(1);
	});
	it('shares locks across service instances and reconciliation while different issues interleave', async () => {
		const h = setup(),
			a = h.add(),
			b = h.add('BOARD-2', 'b');
		let release!: () => void;
		h.delay(
			() =>
				new Promise<void>((r) => {
					release = r;
				}),
		);
		const first = h.service.move(request(a.ref));
		await vi.waitFor(() => expect(h.ledger).toHaveLength(1));
		const other = new MoveService(h.plugin, h.environment, h.store);
		expect(await other.move(request(a.ref, { operationId: 'duplicate' }))).toMatchObject({ kind: 'blocked' });
		h.delay();
		const second = await other.move(request(b.ref, { operationId: 'other' }));
		expect(second.kind).toBe('success');
		release();
		expect((await first).kind).toBe('success');
	});
});
