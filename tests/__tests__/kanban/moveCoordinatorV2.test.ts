import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from './moveFixtures';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { boardSourceRevision, verifySavedBoardOrigin } from '../../../src/kanban/config/savedOrigin';
import { nativeLocalExpected, savedLocalGrouping } from '../../../src/kanban/moves/nativeLocalSource';
import { MoveCoordinatorV2, type NativeLocalMoveHost } from '../../../src/kanban/moves/moveCoordinator';
import { getPropertyOwnership } from '../../../src/kanban/moves/propertyOwnership';
import type { GroupValue } from '../../../src/interfaces/kanban';
import { stringify } from 'yaml';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const cleanup: Array<() => void> = [];
afterEach(() => {
	cleanup.splice(0).forEach((fn) => fn());
	vi.restoreAllMocks();
});
async function setup() {
	const h = moveHarness();
	cleanup.push(h.dispose);
	const { file } = h.add();
	const config = emptyBoardConfigV2();
	config.mode = 'local';
	config.viewId = 'local-native';
	config.columnsByProperty['note.stage'] = [
		{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
	];
	const view = {
		type: 'jira-kanban',
		name: 'Local',
		jiraKanban: JSON.stringify(config),
		groupBy: { property: 'stage' },
	};
	const base = { filters: { and: ['file.ext == "md"'] }, views: [view] };
	const baseFile = h.app.vault.seedFile('local.base', stringify(base), 222);
	const origin = {
		basePath: baseFile.path,
		baseCtime: 222,
		viewName: 'Local',
		raw: view.jiraKanban,
		sourceRevision: boardSourceRevision(base, view),
	};
	let current = true;
	const host: NativeLocalMoveHost = {
		current: (target) =>
			current && target === file
				? { config, property: 'note.stage', sourceToken: 'native-token', origin, expected: { kind: 'missing' } }
				: null,
		verifyOrigin: (expected) => verifySavedBoardOrigin(h.app, expected),
	};
	await getPropertyOwnership(h.plugin).reserve('stage', { basePath: baseFile.path, viewId: config.viewId });
	const coordinator = new MoveCoordinatorV2(h.plugin, host);
	return {
		...h,
		file,
		config,
		base,
		baseFile,
		view,
		origin,
		host,
		coordinator,
		remove: () => {
			current = false;
		},
	};
}
describe('native local source evidence', () => {
	it('requires the displayed grouping to match the saved native source, not a transient controller grouping', async () => {
		const h = await setup();
		expect(savedLocalGrouping(h.origin, h.config)).toBe('note.stage');
		expect(savedLocalGrouping({ ...h.origin, sourceRevision: 'unreadable' }, h.config)).toBeNull();
		const view = { ...h.view, groupBy: { property: 'formula.stage' } };
		expect(savedLocalGrouping({ ...h.origin, sourceRevision: boardSourceRevision(h.base, view) }, h.config)).toBe(
			'formula.stage',
		);
	});
	it.each([
		[{}, { kind: 'no-value' }, { kind: 'missing' }],
		[{ stage: null }, { kind: 'no-value' }, { kind: 'null' }],
		[{ stage: '' }, { kind: 'no-value' }, { kind: 'empty-string' }],
		[{ stage: 0 }, { kind: 'scalar', value: 0 }, { kind: 'scalar', value: 0 }],
		[{ stage: false }, { kind: 'scalar', value: false }, { kind: 'scalar', value: false }],
		[{ stage: '0' }, { kind: 'scalar', value: 0 }, null],
		[{ stage: 'External' }, { kind: 'scalar', value: 'Native' }, null],
		[{}, { kind: 'scalar', value: 'Native' }, null],
		[{ stage: ['Todo'] }, { kind: 'multi-value', values: ['Todo'] }, null],
	])('captures only agreeing tagged values: %j / %j', (fm, group, expected) => {
		expect(nativeLocalExpected(fm, 'note.stage', group as GroupValue)).toEqual(expected);
	});
	it('formula/file grouping never borrows a frontmatter property', () => {
		expect(nativeLocalExpected({ stage: 'Todo' }, 'formula.stage', { kind: 'scalar', value: 'Todo' })).toBeNull();
		expect(nativeLocalExpected({ name: 'Todo' }, 'file.name', { kind: 'scalar', value: 'Todo' })).toBeNull();
	});
});
describe('mode-aware coordinator and persisted origin', () => {
	it('persists ordinary Jira-mode placement only in the view, without Jira or note-property writes', async () => {
		const h = await setup();
		h.config.mode = 'jira';
		h.origin.raw = JSON.stringify(h.config);
		const setRaw = vi.fn(),
			verify = vi.fn(async () => true),
			capture = vi.fn(() => null);
		const coordinator = new MoveCoordinatorV2(
			h.plugin,
			{ ...h.host, verifyOrigin: async () => true },
			{
				capture,
				assertConnection: vi.fn(),
				run: vi.fn(),
			},
			{
				isOrdinary: () => true,
				saveHost: { readOrigin: () => h.origin, setRaw, verify },
			},
		);
		const intent = coordinator.capture(h.file)!;
		expect(intent.ordinary).toBe(true);
		expect(intent.jira).toBeUndefined();
		expect(capture).not.toHaveBeenCalled();
		expect(await coordinator.preflight(intent, ['done', 'missing'])).toMatchObject([
			{ columnId: 'done', state: 'allowed' },
			{ columnId: 'missing', state: 'blocked' },
		]);
		expect((await coordinator.moveOrdinary(intent, 'done')).kind).toBe('confirmed');
		const saved = JSON.parse(setRaw.mock.calls[0][0]);
		expect(saved.cardPlacement['note.stage'].ordinaryColumns).toEqual([
			{ path: h.file.path, fileCtime: h.file.stat.ctime, columnId: 'done' },
		]);
		expect(verify).toHaveBeenCalledOnce();
		expect(h.app.fileManager.writes).toHaveLength(0);
		expect(h.http).not.toHaveBeenCalled();
	});
	it.each(['binding', 'membership', 'mode', 'source', 'origin'])(
		'rejects ordinary placement after %s changes instead of borrowing another writer',
		async (change) => {
			const h = await setup();
			h.config.mode = 'jira';
			h.origin.raw = JSON.stringify(h.config);
			let ordinary = true,
				verified = true;
			const setRaw = vi.fn();
			const coordinator = new MoveCoordinatorV2(
				h.plugin,
				{ ...h.host, verifyOrigin: async () => verified },
				undefined,
				{
					isOrdinary: () => ordinary,
					saveHost: { readOrigin: () => h.origin, setRaw, verify: async () => true },
				},
			);
			const intent = coordinator.capture(h.file)!;
			if (change === 'binding') ordinary = false;
			if (change === 'membership') h.remove();
			if (change === 'mode') h.config.mode = 'local';
			if (change === 'source') h.config.columnsByProperty['note.stage'][0].representedValues = ['Changed'];
			if (change === 'origin') verified = false;
			expect((await coordinator.moveOrdinary(intent, 'done')).kind).toBe('blocked');
			expect(setRaw).not.toHaveBeenCalled();
			expect(h.http).not.toHaveBeenCalled();
			expect(h.app.fileManager.writes).toHaveLength(0);
		},
	);
	it('connects a captured local intent to only the exact one-property worker', async () => {
		const h = await setup(),
			intent = h.coordinator.capture(h.file)!;
		expect(intent.expected).toEqual({ kind: 'missing' });
		expect((await h.coordinator.move(intent, 'done')).kind).toBe('confirmed');
		expect(h.app.fileManager.writes).toHaveLength(1);
		expect(h.app.fileManager.writes[0].frontmatter.stage).toBe('Done');
		expect(h.http).not.toHaveBeenCalled();
	});
	it('does not capture a closed or removed native member', async () => {
		const h = await setup();
		h.remove();
		expect(h.coordinator.capture(h.file)).toBeNull();
	});
	it('rejects native membership removed after intent capture', async () => {
		const h = await setup(),
			intent = h.coordinator.capture(h.file)!;
		h.remove();
		expect((await h.coordinator.move(intent, 'done')).kind).toBe('blocked');
		expect(h.app.fileManager.writes).toHaveLength(0);
		expect(await h.coordinator.preflight(intent, ['done'])).toMatchObject([
			{ columnId: 'done', state: 'blocked', reason: 'local-source-changed' },
		]);
	});
	it('never downgrades an explicit Jira-mode intent into a later local-mode move', async () => {
		const h = await setup();
		h.config.mode = 'jira';
		const intent = h.coordinator.capture(h.file)!;
		h.config.mode = 'local';
		expect(await h.coordinator.move(intent, 'done')).toMatchObject({
			kind: 'blocked',
			reason: 'v2-moves-not-ready',
		});
		expect(h.http).not.toHaveBeenCalled();
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it('rejects local → Jira mode changes instead of dispatching remotely', async () => {
		const h = await setup(),
			intent = h.coordinator.capture(h.file)!;
		h.config.mode = 'jira';
		expect((await h.coordinator.move(intent, 'done')).kind).toBe('blocked');
		expect(h.http).not.toHaveBeenCalled();
	});
	it.each(['filter', 'duplicate', 'raw', 'replacement', 'read-failure'])(
		'rejects unverified persisted origin: %s',
		async (change) => {
			const h = await setup(),
				intent = h.coordinator.capture(h.file)!;
			if (change === 'filter') h.base.filters = { and: ['file.inFolder("Other")'] };
			if (change === 'duplicate') h.base.views.push({ ...h.view });
			if (change === 'raw') h.view.jiraKanban += ' ';
			if (change === 'replacement') h.app.vault.seedFile('local.base', stringify(h.base), 223);
			else h.app.vault.contents.set(h.baseFile, stringify(h.base));
			if (change === 'read-failure')
				vi.spyOn(h.app.vault, 'read').mockRejectedValueOnce(new Error('secret disk error'));
			expect(await h.coordinator.move(intent, 'done')).toMatchObject({
				kind: 'blocked',
				reason: 'local-origin-changed',
			});
			expect(h.app.fileManager.writes).toHaveLength(0);
		},
	);
	it('source fingerprint ignores object-key order but includes native grouping/filters', async () => {
		const h = await setup();
		expect(
			boardSourceRevision(
				{ views: h.base.views, filters: h.base.filters },
				{ groupBy: h.view.groupBy, jiraKanban: 'not included', name: 'Local', type: 'jira-kanban' },
			),
		).toBe(h.origin.sourceRevision);
		expect(await verifySavedBoardOrigin(h.app, h.origin)).toBe(true);
		h.view.groupBy = { property: 'status' };
		h.app.vault.contents.set(h.baseFile, stringify(h.base));
		expect(await verifySavedBoardOrigin(h.app, h.origin)).toBe(false);
	});
});
