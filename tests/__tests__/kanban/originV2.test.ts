import { afterEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';
import { KanbanRuntime } from '../../../src/kanban/kanbanRuntime';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { boardRevisionsV2, jiraOperationConfigV2 } from '../../../src/kanban/config/operationConfig';
import { moveHarness, request } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const dispose: Array<() => void> = [];
afterEach(() => {
	dispose.splice(0).forEach((fn) => fn());
	vi.useRealTimers();
	vi.restoreAllMocks();
});
async function setup() {
	vi.useFakeTimers();
	const h = moveHarness();
	dispose.push(h.dispose);
	const note = h.add('BOARD-1', 'a', 'issues/one.md');
	let config = {
		...emptyBoardConfigV2(),
		viewId: 'view-1',
		mode: 'jira' as 'jira' | 'local',
		columnsByProperty: {
			'note.status': [
				{ id: 'todo', representedValues: ['To Do'], label: 'To Do', collapsed: false },
				{ id: 'done', representedValues: ['Done'], label: 'Done', collapsed: false },
			],
		},
	};
	config.jira.connectionBindings = [
		{ path: note.file.path, fileCtime: note.file.stat.ctime, issueKey: 'BOARD-1', connectionId: 'a' },
	];
	let raw = JSON.stringify(config);
	const document = {
		filters: { and: ['file.inFolder("issues")'] },
		views: [
			{ name: 'Board', type: 'jira-kanban', groupBy: { property: 'status', direction: 'ASC' }, jiraKanban: raw },
		],
	};
	const base = h.app.vault.seedFile('board.base', stringify(document));
	const runtime = new KanbanRuntime(h.plugin);
	await runtime.registerLifecycle();
	const view = {
		name: 'Board',
		rawConfig: () => raw,
		config: () => jiraOperationConfigV2(config),
		source: () => ({ ...note.source, config: jiraOperationConfigV2(config) }),
	};
	const unregister = runtime.registerView(view);
	const save = async () => {
		document.views[0].name = view.name;
		document.views[0].jiraKanban = raw;
		await h.app.vault.process(base, () => stringify(document));
	};
	return {
		h,
		note,
		base,
		document,
		runtime,
		view,
		unregister,
		save,
		config: () => config,
		raw: () => raw,
		edit: (update: (value: typeof config) => void) => {
			update(config);
			raw = JSON.stringify(config);
		},
		replace: (value: typeof config) => {
			config = value;
			raw = JSON.stringify(config);
		},
	};
}

describe('V2 raw origin and recovery boundaries', () => {
	it('distinguishes independently created same-name views by valid persisted IDs, not active focus', async () => {
		const x = await setup();
		const other = structuredClone(x.document);
		const config = JSON.parse(other.views[0].jiraKanban);
		config.viewId = 'independent-same-name-view';
		other.views[0].jiraKanban = JSON.stringify(config);
		await x.h.app.vault.create('independent.base', stringify(other));
		await vi.advanceTimersByTimeAsync(1);
		expect(x.runtime.captureBoardOrigin(x.view, x.raw())?.basePath).toBe('board.base');
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'board.base', originViewName: 'Board' })
				?.boardConfigV2?.viewId,
		).toBe('view-1');
		expect(x.h.ledger).toEqual([]);
	});
	it('retains ambiguity for same-name opaque views instead of treating an unreadable ID as independent', async () => {
		const x = await setup();
		const copy = structuredClone(x.document);
		copy.views[0].jiraKanban = JSON.stringify({ schemaVersion: 999, viewId: 'not-trusted' });
		await x.h.app.vault.create('opaque.base', stringify(copy));
		await vi.advanceTimersByTimeAsync(1);
		expect(x.runtime.captureBoardOrigin(x.view, x.raw())).toBeNull();
		expect(x.h.ledger).toEqual([]);
	});
	it('requires a pinned origin when multiple distinct V2 views contain the same bound note', async () => {
		const x = await setup();
		const other = structuredClone(x.config());
		other.viewId = 'different-view';
		await x.h.app.vault.create(
			'other.base',
			stringify({
				filters: { and: ['file.inFolder("issues")'] },
				views: [
					{
						name: 'Other',
						type: 'jira-kanban',
						groupBy: { property: 'status' },
						jiraKanban: JSON.stringify(other),
					},
				],
			}),
		);
		await vi.advanceTimersByTimeAsync(1);
		expect(x.runtime.resolveSource(x.note.ref)).toBeNull();
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'board.base', originViewName: 'Board' })
				?.boardConfigV2?.viewId,
		).toBe('view-1');
		expect(
			await x.runtime.run(
				x.view,
				x.note.ref,
				async () => x.runtime.resolveSource(x.note.ref)?.boardConfigV2?.viewId,
			),
		).toBe('view-1');
		expect(x.h.ledger).toEqual([]);
	});
	it('does not treat host YAML object-key serialization order as a source change', async () => {
		const x = await setup(),
			before = x.runtime.captureBoardOrigin(x.view, x.raw())!;
		const saved = x.document.views[0];
		x.document.views[0] = {
			jiraKanban: saved.jiraKanban,
			groupBy: saved.groupBy,
			type: saved.type,
			name: saved.name,
		};
		await x.save();
		expect(x.runtime.captureBoardOrigin(x.view, x.raw())?.sourceRevision).toBe(before.sourceRevision);
		x.document.views[0].groupBy.direction = 'DESC';
		await x.save();
		expect(x.runtime.captureBoardOrigin(x.view, x.raw())?.sourceRevision).not.toBe(before.sourceRevision);
	});
	it('recognizes exact persisted raw config, without using effective/global presentation for origin', async () => {
		const x = await setup(),
			operation = vi.fn(async () => 42);
		expect(await x.runtime.run(x.view, x.note.ref, operation)).toBe(42);
		expect(operation).toHaveBeenCalledTimes(1);
		x.h.settings.kanbanDefaults = { schemaVersion: 1, presentation: { columnWidth: 640, subtaskMode: 'flat' } };
		expect(await x.runtime.run(x.view, x.note.ref, operation)).toBe(42);
	});
	it('separates operational, display and placement revisions', () => {
		const saved = { ...emptyBoardConfigV2(), viewId: 'v' };
		const before = boardRevisionsV2(saved);
		saved.presentation = { columnWidth: 320 };
		const after = boardRevisionsV2(saved);
		expect(after.operational).toBe(before.operational);
		expect(after.presentation).not.toBe(before.presentation);
		saved.mode = 'jira';
		expect(boardRevisionsV2(saved).operational).not.toBe(before.operational);
	});
	it('waits for exact raw persistence; timeout does not execute or save anything', async () => {
		const x = await setup();
		x.edit((value) => {
			value.presentation.columnWidth = 320;
		});
		const operation = vi.fn(async () => 42),
			pending = x.runtime.run(x.view, x.note.ref, operation);
		expect(operation).not.toHaveBeenCalled();
		await x.save();
		expect(await pending).toBe(42);
		x.edit((value) => {
			value.presentation.columnWidth = 400;
		});
		const blocked = x.runtime.run(x.view, x.note.ref, operation);
		await vi.advanceTimersByTimeAsync(5001);
		expect(await blocked).toBeNull();
		expect(operation).toHaveBeenCalledTimes(1);
	});
	it('captures raw native source revisions and verifies explicit saves without borrowing focus', async () => {
		const x = await setup();
		const expected = x.runtime.captureBoardOrigin(x.view, x.raw());
		expect(expected).not.toBeNull();
		x.edit((value) => {
			value.presentation.columnWidth = 400;
		});
		const pending = x.runtime.verifyBoardSave(x.view, expected!, x.raw());
		await x.save();
		expect(await pending).toBe(true);
		const next = x.runtime.captureBoardOrigin(x.view, x.raw())!;
		x.document.filters = { and: ['file.inFolder("different")'] };
		await x.save();
		expect(await x.runtime.verifyBoardSave(x.view, next, x.raw())).toBe(false);
		x.unregister();
		expect(x.runtime.captureBoardOrigin(x.view, x.raw())).toBeNull();
	});
	it('rejects copied IDs even when a copied view is renamed or has different presentation', async () => {
		const x = await setup(),
			copy = structuredClone(x.document);
		copy.views[0].name = 'Renamed copy';
		const different = JSON.parse(copy.views[0].jiraKanban);
		different.presentation = { columnWidth: 640 };
		copy.views[0].jiraKanban = JSON.stringify(different);
		await x.h.app.vault.create('copy.base', stringify(copy));
		const operation = vi.fn(async () => 42);
		expect(await x.runtime.run(x.view, x.note.ref, operation)).toBeNull();
		expect(operation).not.toHaveBeenCalled();
	});
	it('does not promote key/link/sole account or mismatched ctime into V2 membership', async () => {
		const x = await setup();
		x.edit((value) => {
			value.jira.connectionBindings = [];
		});
		await x.save();
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'board.base', originViewName: 'Board' }),
		).toBeNull();
		x.edit((value) => {
			value.jira.connectionBindings = [
				{ path: x.note.file.path, fileCtime: 99, issueKey: 'BOARD-1', connectionId: 'a' },
			];
		});
		await x.save();
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'board.base', originViewName: 'Board' }),
		).toBeNull();
		expect(x.h.ledger).toEqual([]);
	});
	it('never infers canonical Jira target IDs from the column label alone', async () => {
		const x = await setup();
		x.edit((config) => {
			config.columnsByProperty['note.status'][1].representedValues = ['Closed'];
		});
		await x.save();
		expect(await x.runtime.service.move(request(x.note.ref))).toMatchObject({
			kind: 'blocked',
			reason: 'transition-unavailable',
		});
		expect(x.h.ledger.every((row) => row.method === 'get')).toBe(true);
		expect(x.runtime.store.pending()).toEqual([]);
	});
	it('never uses a closed unsupported or limited V2 source to authorize writes', async () => {
		const x = await setup();
		x.document.views[0].limit = 1;
		await x.save();
		// The source view is deliberately not a verified native query for this lookup.
		x.view.name = 'Other';
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'board.base', originViewName: 'Board' }),
		).toBeNull();
	});
	it('keeps unreadable potential copies conservative and follows an owned base rename', async () => {
		const x = await setup();
		const duplicate = await x.h.app.vault.create('unreadable.base', 'views: [broken');
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'board.base', originViewName: 'Board' }),
		).toBeNull();
		await x.h.app.vault.delete(duplicate);
		await x.h.app.vault.rename(x.base, 'renamed.base');
		expect(
			x.runtime.resolveSource(x.note.ref, { originBasePath: 'renamed.base', originViewName: 'Board' })?.file,
		).toBe(x.note.file);
	});
	it('keeps captured V1 pending recovery alive after V2 migration to local mode with no new binding', async () => {
		const h = moveHarness();
		dispose.push(h.dispose);
		const note = h.add('BOARD-1', 'a', 'issues/one.md');
		let operational = note.source.config,
			raw: string | undefined;
		const document = {
			filters: { and: ['file.inFolder("issues")'] },
			views: [
				{
					name: 'Board',
					type: 'jira-kanban',
					groupBy: { property: 'status', direction: 'ASC' },
					jiraKanban: JSON.stringify(operational),
				},
			],
		};
		const base = h.app.vault.seedFile('board.base', stringify(document)),
			runtime = new KanbanRuntime(h.plugin);
		await runtime.registerLifecycle();
		const view: {
			name: string;
			config: () => typeof operational;
			rawConfig?: () => unknown;
			source: () => typeof note.source;
		} = { name: 'Board', config: () => operational, source: () => ({ ...note.source, config: operational }) };
		runtime.registerView(view);
		h.fault({ lost: true, committed: true });
		expect((await runtime.service.move(request(note.ref))).kind).toBe('pending-sync');
		const v2 = { ...emptyBoardConfigV2(), viewId: 'migrated', mode: 'local' as const };
		raw = JSON.stringify(v2);
		operational = jiraOperationConfigV2(v2);
		view.rawConfig = () => raw;
		document.views[0].jiraKanban = raw;
		await h.app.vault.process(base, () => stringify(document));
		const offset = h.ledger.length;
		h.fault({});
		expect((await runtime.store.refreshPending('explicit'))[0].kind).toBe('reconciled');
		expect(runtime.store.pending()).toEqual([]);
		expect(await h.app.vault.read(note.file)).toContain('status: Done');
		expect(h.ledger.slice(offset).every((row) => row.method.toUpperCase() === 'GET')).toBe(true);
		expect(runtime.resolveSource(note.ref, { originBasePath: 'board.base', originViewName: 'Board' })).toBeNull();
	});
});
