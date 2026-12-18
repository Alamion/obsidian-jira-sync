import { afterEach, describe, expect, it, vi } from 'vitest';
import { jiraMoveHarnessV2 as setup } from './jiraMoveFixturesV2';
import { request } from './moveFixtures';
import { jiraOperationConfigV2 } from '../../../src/kanban/config/operationConfig';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
afterEach(() => vi.restoreAllMocks());
const move = (h: ReturnType<typeof setup>, extra = {}) => request(h.ref, { targetColumnId: 'finished', ...extra });
const mutations = (h: ReturnType<typeof setup>) => h.ledger.filter((row) => ['post', 'put'].includes(row.method));
const second = { id: 'review', name: 'Review', to: { id: '3', name: 'Review' }, hasScreen: false, fields: {} };
const finish = { id: 'finish', name: 'Finish', to: { id: '4', name: 'Done' }, hasScreen: false, fields: {} };

describe('journalled V2 aggregated dispatch service', () => {
	const screen = {
		...finish,
		hasScreen: true,
		fields: {
			customfield_10001: {
				name: 'Commit URL',
				required: true,
				operations: ['set'],
				schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:url' },
			},
		},
	};
	it('prefills from this issue and omits untouched existing values from the POST', async () => {
		const h = setup();
		h.transitions([screen]);
		h.remote.get(h.ref.issueKey)!.customfield_10001 = 'existing commit';
		const candidate = (await h.service.preflight(h.ref, ['finished'], undefined, true))[0].candidates![0];
		expect(candidate.inputValues).toEqual({ customfield_10001: 'existing commit' });
		expect(
			await h.service.move(move(h, { transitionInput: { metadata: candidate.inputFields!, values: {} } })),
		).toMatchObject({ kind: 'success' });
		expect(mutations(h)[0].body).toEqual({ transition: { id: 'finish' } });
	});
	it('rechecks a required value cleared remotely after the form was opened', async () => {
		const h = setup();
		h.transitions([screen]);
		h.remote.get(h.ref.issueKey)!.customfield_10001 = 'existing commit';
		const candidate = (await h.service.preflight(h.ref, ['finished'], undefined, true))[0].candidates![0];
		h.remote.get(h.ref.issueKey)!.customfield_10001 = null;
		expect(
			await h.service.move(move(h, { transitionInput: { metadata: candidate.inputFields!, values: {} } })),
		).toMatchObject({ kind: 'blocked', reason: 'creation-required-field' });
		expect(mutations(h)).toEqual([]);
	});
	it('validates fresh screen metadata and sends the fields with the one journalled transition', async () => {
		const h = setup();
		h.transitions([screen]);
		const permission = (await h.service.preflight(h.ref, ['finished']))[0];
		const fields = permission.candidates![0].inputFields!;
		const result = await h.service.move(
			move(h, {
				transitionInput: { metadata: fields, values: { customfield_10001: 'https://git.invalid/commit/1' } },
			}),
		);
		expect(result.kind).toBe('success');
		expect(mutations(h)).toHaveLength(1);
		expect(mutations(h)[0].body).toEqual({
			transition: { id: 'finish' },
			fields: { customfield_10001: 'https://git.invalid/commit/1' },
		});
		expect(await h.app.vault.read(h.file)).not.toContain('customfield_10001');
		expect(h.store.pending()).toEqual([]);
	});
	it('does not let cached offers authorize removed actions or changed required input', async () => {
		const h = setup();
		h.transitions([screen]);
		const fields = (await h.service.preflight(h.ref, ['finished']))[0].candidates![0].inputFields!;
		h.transitions([
			{
				...screen,
				fields: {
					...screen.fields,
					customfield_10001: { ...screen.fields.customfield_10001, required: false },
				},
			},
		]);
		const result = await h.service.move(
			move(h, {
				operationId: 'op-screen-retry',
				transitionInput: { metadata: fields, values: { customfield_10001: 'test' } },
			}),
		);
		expect(result).toMatchObject({ kind: 'blocked', reason: 'transition-input-changed' });
		expect(mutations(h)).toEqual([]);
		expect(h.store.pending()).toEqual([]);
		h.transitions([]);
		expect((await h.service.move(move(h))).kind).toBe('blocked');
		expect(mutations(h)).toEqual([]);
	});
	it('blocks missing required input before the journal and never retries an uncertain screen submission', async () => {
		const h = setup();
		h.transitions([screen]);
		expect(await h.service.move(move(h))).toMatchObject({ kind: 'blocked', reason: 'creation-required-field' });
		expect(mutations(h)).toEqual([]);
		const fields = (await h.service.preflight(h.ref, ['finished']))[0].candidates![0].inputFields!;
		h.fault({ lost: true });
		const result = await h.service.move(
			move(h, {
				operationId: 'op-screen-submit',
				transitionInput: { metadata: fields, values: { customfield_10001: 'test' } },
			}),
		);
		expect(result.kind).toBe('pending-sync');
		expect(mutations(h)).toHaveLength(1);
		expect(JSON.stringify(h.store.pending())).not.toContain('customfield_10001');
	});
	it('sends one fresh singleton action only after durable journal, reads canonical status and patches one field', async () => {
		const h = setup();
		h.config.cardPlacement['note.status'] = {
			ordinaryColumns: [],
			manualOrder: {
				current: [{ path: h.file.path, fileCtime: h.file.stat.ctime }],
			},
		};
		h.delay(async () => {
			const last = h.ledger.at(-1)!;
			if (last.method === 'post') expect(h.store.pending()).toMatchObject([{ reason: 'dispatching' }]);
		});
		const beforeConfig = structuredClone(h.config);
		expect(await h.service.move(move(h))).toMatchObject({ kind: 'success', confirmedLocalValue: 'Done' });
		expect(mutations(h)).toMatchObject([{ method: 'post', body: { transition: { id: 'finish' } } }]);
		expect(await h.app.vault.read(h.file)).toContain('status: Done');
		expect(await h.app.vault.read(h.file)).toContain('priority: Low\nkeep: intact');
		expect(await h.app.vault.read(h.file)).toContain('Body and `jira-sync-line-status` To Do');
		expect(h.store.pending()).toEqual([]);
		expect(h.config).toEqual(beforeConfig);
	});
	it('returns same-column no-op with zero network, journal and note writes', async () => {
		const h = setup();
		expect(await h.service.move(move(h, { targetColumnId: 'current' }))).toMatchObject({ kind: 'no-op' });
		expect(h.ledger).toEqual([]);
		expect(h.store.pending()).toEqual([]);
		expect(h.app.fileManager.writes).toEqual([]);
	});
	it('does not invalidate a captured operational target when only column labels/colors change', async () => {
		const h = setup();
		h.delay(async () => {
			h.config.columnsByProperty['note.status'][1].label = 'Renamed';
			h.config.columnPresentation.finished = { accentColor: '#123456' };
		});
		expect((await h.service.move(move(h))).kind).toBe('success');
	});
	it('requires explicit paired action/destination for ambiguous candidates', async () => {
		const h = setup();
		h.transitions([second, finish]);
		expect(await h.service.move(move(h))).toMatchObject({ kind: 'blocked', reason: 'action-choice-required' });
		expect(mutations(h)).toEqual([]);
		expect(
			await h.service.move(
				move(h, { operationId: 'chosen', chosenTransitionId: 'finish', chosenDestinationStatusId: '4' }),
			),
		).toMatchObject({ kind: 'success' });
		expect(mutations(h)).toHaveLength(1);
	});
	it('re-fetches offers after preflight and refuses a removed action instead of substituting its successor', async () => {
		const h = setup();
		expect((await h.service.preflight(h.ref, ['finished']))[0].actionIds).toEqual(['finish']);
		h.transitions([{ ...finish, id: 'successor' }]);
		expect(
			await h.service.move(move(h, { chosenTransitionId: 'finish', chosenDestinationStatusId: '4' })),
		).toMatchObject({
			kind: 'blocked',
			reason: 'transition-unavailable',
		});
		expect(mutations(h)).toEqual([]);
	});
	it('resolves a fresh exact-type rule ahead of a general rule during actual dispatch', async () => {
		const h = setup();
		h.transitions([second, finish]);
		h.config.jira.routing = [
			{ connectionId: 'a', columnId: 'finished', statusId: '3' },
			{ connectionId: 'a', columnId: 'finished', issueTypeId: 'bug', statusId: '4', transitionId: 'finish' },
		];
		expect((await h.service.move(move(h))).kind).toBe('success');
		expect(mutations(h)).toMatchObject([{ body: { transition: { id: 'finish' } } }]);
	});
	it.each(['missing-destination', 'changed-destination', 'removed-action', 'required-input'] as const)(
		'never substitutes a stale explicit choice: %s',
		async (fault) => {
			const h = setup();
			const chosen = { chosenTransitionId: 'finish', chosenDestinationStatusId: '4' };
			if (fault === 'missing-destination') chosen.chosenDestinationStatusId = '';
			if (fault === 'changed-destination') h.transitions([{ ...finish, to: { id: '3', name: 'Review' } }]);
			if (fault === 'removed-action') h.transitions([{ ...finish, id: 'alternative' }]);
			if (fault === 'required-input')
				h.transitions([{ ...finish, hasScreen: true, fields: { resolution: { required: true } } }]);
			expect((await h.service.move(move(h, chosen))).kind).toBe('blocked');
			expect(mutations(h)).toEqual([]);
			expect(h.store.pending()).toEqual([]);
			expect(h.app.fileManager.writes).toEqual([]);
		},
	);
	it('reports a mismatched canonical readback without moving the note or replaying the POST', async () => {
		const h = setup();
		h.config.jira.statusBindings = [];
		h.transitions([second]);
		const before = await h.app.vault.read(h.file);
		// The fixture acknowledges the transition but returns Done, not Review.
		expect(await h.service.move(move(h))).toMatchObject({ kind: 'pending-sync' });
		expect(await h.app.vault.read(h.file)).toBe(before);
		expect(await h.service.move(move(h))).toMatchObject({ kind: 'blocked' });
		expect(mutations(h)).toHaveLength(1);
	});
	it('repairs canonical already-current destination with a journal but no transition or status PUT', async () => {
		const h = setup();
		h.remote.set(h.ref.issueKey, { status: { id: '4', name: 'Done' }, issuetype: { id: 'bug' } });
		h.transitions([]);
		expect(await h.service.preflight(h.ref, ['finished'])).toMatchObject([{ state: 'allowed', actionIds: [] }]);
		expect(await h.service.move(move(h))).toMatchObject({ kind: 'success', confirmedLocalValue: 'Done' });
		expect(mutations(h)).toEqual([]);
		expect(await h.app.vault.read(h.file)).toContain('status: Done');
		expect(h.store.pending()).toEqual([]);
	});
	it('preserves canonical already-current repair as pending when local persistence fails', async () => {
		const h = setup();
		h.remote.set(h.ref.issueKey, { status: { id: '4', name: 'Done' } });
		h.app.fileManager.failNext = new Error('unwritable');
		expect(await h.service.move(move(h))).toMatchObject({
			kind: 'pending-sync',
			cause: 'local-sync-failed',
			remoteConfirmed: true,
		});
		expect(mutations(h)).toEqual([]);
		expect(h.store.pending()).toHaveLength(1);
	});
	it.each(['rejected', 'lost', 'readback', 'write', 'cleanup', 'journal'] as const)(
		'preserves existing outcome/recovery semantics for %s',
		async (fault) => {
			const h = setup(),
				before = await h.app.vault.read(h.file);
			h.config.cardPlacement['note.status'] = {
				ordinaryColumns: [],
				manualOrder: {
					current: [{ path: h.file.path, fileCtime: h.file.stat.ctime }],
				},
			};
			const placement = structuredClone(h.config.cardPlacement);
			if (fault === 'rejected') h.fault({ reject: true });
			if (fault === 'lost') h.fault({ lost: true });
			if (fault === 'write') h.app.fileManager.failNext = new Error('unwritable');
			if (fault === 'journal') h.failSave(() => true);
			if (fault === 'cleanup')
				h.failSave((changes) => !!changes && JSON.stringify(changes).includes('"entries":[]'));
			if (fault === 'readback')
				h.delay(async () => {
					if (h.ledger.at(-1)?.method === 'post') h.fault({ readFailure: true });
				});
			const result = await h.service.move(move(h));
			expect(result.kind).toBe(
				fault === 'rejected' ? 'rejected' : fault === 'journal' ? 'blocked' : 'pending-sync',
			);
			if (fault === 'rejected' || fault === 'journal') {
				expect(await h.app.vault.read(h.file)).toBe(before);
				expect(h.store.pending()).toEqual([]);
			} else {
				expect(h.store.pending()).toHaveLength(1);
				h.fault({});
				h.delay();
				h.failSave();
				const n = mutations(h).length;
				expect(await h.store.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
				expect(mutations(h)).toHaveLength(n);
			}
			expect(h.config.cardPlacement).toEqual(placement);
		},
	);
	it.each(['routing', 'generation', 'ownership', 'account'] as const)(
		'rechecks %s after metadata and before journal/send',
		async (fault) => {
			const h = setup();
			let reads = 0;
			h.delay(async () => {
				if (++reads !== 2) return;
				if (fault === 'routing')
					h.config.jira.routing = [{ columnId: 'finished', connectionId: 'a', statusId: '3' }];
				if (fault === 'generation') h.source.dataGeneration++;
				if (fault === 'ownership') h.settings.localStageProperties = { schemaVersion: 999 };
				if (fault === 'account') h.settings.connections[0].username = 'changed';
			});
			expect((await h.service.move(move(h))).kind).toBe('blocked');
			expect(mutations(h)).toEqual([]);
			expect(h.store.pending()).toEqual([]);
		},
	);
	it('preserves singleton non-status one-field semantics and blocks non-status aggregation', async () => {
		const h = setup();
		h.source.groupingProperty = 'note.priority';
		h.config.columnsByProperty['note.priority'] = [
			{ id: 'high', label: 'High', representedValues: ['High'], collapsed: false },
			{ id: 'combined', label: 'Combined', representedValues: ['High', 'Medium'], collapsed: false },
		];
		h.config.jira.fieldTargets = [
			{
				connectionId: 'a',
				property: 'note.priority',
				localValue: 'High',
				jiraField: 'priority',
				jiraValue: { id: '1' },
			},
		];
		h.source.config = jiraOperationConfigV2(h.config);
		expect(
			await h.service.move(
				move(h, { groupingProperty: 'note.priority', sourceValue: 'Low', targetColumnId: 'combined' }),
			),
		).toMatchObject({ kind: 'blocked' });
		expect(
			await h.service.move(
				move(h, { groupingProperty: 'note.priority', sourceValue: 'Low', targetColumnId: 'high' }),
			),
		).toMatchObject({ kind: 'success', confirmedLocalValue: 'High' });
		expect(mutations(h)).toMatchObject([{ method: 'put', body: { fields: { priority: { id: '1' } } } }]);
		expect(await h.app.vault.read(h.file)).toContain('status: To Do');
	});
});
