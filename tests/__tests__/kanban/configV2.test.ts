import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';
import { boardRevisionsV2 } from '../../../src/kanban/config/operationConfig';
import { decodeBoardConfig, emptyBoardConfigV2, encodeBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import {
	resolveJiraMembershipV2,
	mayUseLegacyInference,
	confirmLegacyBindings,
} from '../../../src/kanban/config/jiraMembership';

const column = (id: string, representedValues: Array<string | number | boolean>) => ({
	id,
	representedValues,
	label: id,
	collapsed: false,
});
const config = () => ({ ...emptyBoardConfigV2(), viewId: 'view-1', mode: 'jira' as const });
const note = { path: 'issues/A.md', fileCtime: 123, issueKey: 'A-1' };
const binding = { ...note, connectionId: 'jira-a' };
afterEach(() => vi.unstubAllGlobals());

describe('V2 config codec and explicit Jira membership', () => {
	it('round-trips view-local fallback collapse, retains older payloads and rejects malformed state', () => {
		const old = config();
		delete old.fallbackCollapsed;
		expect(decodeBoardConfig(JSON.stringify(old)).kind).toBe('v2');
		const before = boardRevisionsV2(old);
		old.fallbackCollapsed = { unlisted: true, noValue: false };
		expect(decodeBoardConfig(encodeBoardConfigV2(old)).config?.fallbackCollapsed).toEqual({
			unlisted: true,
			noValue: false,
		});
		expect(boardRevisionsV2(old).operational).toBe(before.operational);
		expect(boardRevisionsV2(old).presentation).not.toBe(before.presentation);
		for (const state of [{ unlisted: 'yes' }, { unknown: true }, { noValue: null }])
			expect(decodeBoardConfig(JSON.stringify({ ...old, fallbackCollapsed: state })).kind).toBe('opaque');
	});
	it('starts absent configurations unconfigured without creating an identity or writing native settings', () => {
		const save = vi.fn();
		const host = { nativePropertyOrder: [], set: save };
		const first = decodeBoardConfig(undefined, host);
		expect(first).toMatchObject({ kind: 'absent', config: { mode: 'unconfigured', viewId: '' } });
		first.config!.presentation.columnWidth = 600;
		expect(decodeBoardConfig(undefined).config!.presentation).toEqual({});
		expect(save).not.toHaveBeenCalled();
		expect(() => encodeBoardConfigV2(first.config!)).toThrow();
	});
	it('adapts V1 purely and freezes old presentation without granting inference to V2', () => {
		const legacy = defaultBoardConfig();
		legacy.fields.labels = 'note.tags';
		legacy.subtaskMode = 'flat';
		legacy.columnsByProperty['note.status'] = [
			{ id: 'column-0', value: 'Done', label: 'Done', collapsed: true, color: '#123456', wipLimit: null },
		];
		legacy.connectionBindings = [{ path: note.path, issueKey: note.issueKey, connectionId: 'jira-a' }];
		const raw = JSON.stringify({ ...legacy, futureLegacy: { preserve: 42 } });
		const decoded = decodeBoardConfig(raw, { nativePropertyOrder: ['note.priority', 'note.labels'] });
		expect(decoded).toMatchObject({
			kind: 'legacy',
			raw,
			unknownFields: ['futureLegacy'],
			config: { mode: 'jira', viewId: '', presentation: { columnWidth: 280, subtaskMode: 'flat' } },
		});
		expect(decoded.config!.columnsByProperty['note.status'][0]).toEqual({
			...column('column-0', ['Done']),
			label: 'Done',
			collapsed: true,
		});
		expect(decoded.config!.columnsByProperty['note.status'][0].collapsed).toBe(true);
		expect(decoded.config!.columnPresentation['note.status']['column-0'].color).toBe('#123456');
		expect(decoded.config!.jira.connectionBindings).toEqual([]);
		expect(decoded.config!.presentation.cardLayout!.blocks.map((block) => block.property)).toEqual([
			'note.key',
			'note.status',
			'note.priority',
			'note.labels',
		]);
		expect(mayUseLegacyInference(decoded, { rawConfig: raw, uniqueOrigin: true, currentSource: true })).toBe(true);
		expect(mayUseLegacyInference(decoded, { rawConfig: raw + ' ', uniqueOrigin: true, currentSource: true })).toBe(
			false,
		);
		expect(mayUseLegacyInference(decoded, { rawConfig: raw, uniqueOrigin: false, currentSource: true })).toBe(
			false,
		);
		expect(mayUseLegacyInference(decoded, { rawConfig: raw, uniqueOrigin: true, currentSource: false })).toBe(
			false,
		);
		expect(JSON.parse(raw).futureLegacy).toEqual({ preserve: 42 });
	});
	it.each([
		'{',
		'null',
		'{}',
		JSON.stringify({ schemaVersion: 999, opaque: [1, 2] }),
		JSON.stringify({ ...config(), unexpected: 'preserve me' }),
	])('keeps invalid/future data opaque, not normalized or writable: %s', (raw) => {
		const decoded = decodeBoardConfig(raw);
		expect(decoded).toMatchObject({ kind: 'opaque', raw, readOnly: true, config: null });
	});
	it('round-trips typed values, property-specific duplicate column IDs and all three colors', () => {
		const saved = config();
		saved.columnsByProperty = {
			'note.status': [column('column-0', [1, '1', false])],
			'note.stage': [column('column-0', ['Doing'])],
		};
		saved.columnPresentation = {
			'note.status': {
				'column-0': { width: 240, color: '#123456', backgroundColor: '#ffffff', titleColor: '#000000' },
			},
		};
		const raw = encodeBoardConfigV2(saved);
		expect(decodeBoardConfig(raw)).toMatchObject({ kind: 'v2', readOnly: false, config: saved });
		expect(
			mayUseLegacyInference(decodeBoardConfig(raw), { rawConfig: raw, uniqueOrigin: true, currentSource: true }),
		).toBe(false);
		for (const values of [[1, 1], ['Done', 'Done'], [''], [null], [Infinity]]) {
			expect(
				decodeBoardConfig(
					JSON.stringify({
						...saved,
						columnsByProperty: { 'note.status': [column('same', values as string[])] },
					}),
				).kind,
			).toBe('opaque');
		}
		expect(
			decodeBoardConfig(
				JSON.stringify({
					...saved,
					columnsByProperty: { status: [column('a', ['Done'])], 'note.status': [column('b', ['Other'])] },
				}),
			).kind,
		).toBe('opaque');
	});
	it('validates independent layout rows, preserves disabled placement and rejects dangling/repeated cells', () => {
		const saved = config();
		saved.presentation.cardLayout = {
			titleProperty: 'formula.caption',
			blocks: [
				{
					id: 'assignee',
					kind: 'text',
					property: 'note.assignee',
					showLabel: false,
					visible: false,
					empty: 'omit',
				},
				{ id: 'status', kind: 'text', property: 'note.status', showLabel: false, empty: 'omit' },
			],
			rows: [{ id: 'row-1', blockIds: ['assignee', 'status'] }],
		};
		expect(decodeBoardConfig(encodeBoardConfigV2(saved)).config).toEqual(saved);
		for (const rows of [
			[{ id: 'row-1', blockIds: ['missing'] }],
			[{ id: 'row-1', blockIds: ['status', 'status'] }],
			[{ id: 'row-1', blockIds: [] }],
			[{ id: 'row-1', blockIds: ['status'] }],
		]) {
			expect(
				decodeBoardConfig(
					JSON.stringify({
						...saved,
						presentation: { cardLayout: { ...saved.presentation.cardLayout, rows } },
					}),
				).kind,
			).toBe('opaque');
		}
	});
	it('does not promote an ordinary key/link/sole account or placement into a binding', () => {
		const saved = config();
		saved.cardPlacement = {
			'note.status': {
				ordinaryColumns: [{ path: note.path, fileCtime: note.fileCtime, columnId: 'done' }],
				manualOrder: {},
			},
		};
		const remote = vi.fn();
		vi.stubGlobal('fetch', remote);
		expect(
			resolveJiraMembershipV2(saved, { ...note, link: 'https://jira.invalid/browse/A-1' }, ['jira-a']).kind,
		).toBe('ordinary');
		expect(remote).not.toHaveBeenCalled();
		saved.jira.connectionBindings = [binding];
		expect(resolveJiraMembershipV2(saved, note, ['jira-a'])).toEqual({ kind: 'resolved', binding });
		for (const replacement of [
			{ ...note, fileCtime: 124 },
			{ ...note, issueKey: 'A-2' },
		])
			expect(resolveJiraMembershipV2(saved, replacement, ['jira-a']).kind).toBe('unbound');
		expect(resolveJiraMembershipV2(saved, note, []).kind).toBe('unbound');
		expect(resolveJiraMembershipV2(saved, note, ['jira-a', 'jira-a']).kind).toBe('ambiguous');
		saved.jira.connectionBindings.push({ ...binding, connectionId: 'jira-b' });
		expect(resolveJiraMembershipV2(saved, note, ['jira-a', 'jira-b']).kind).toBe('ambiguous');
	});
	it('materializes only confirmed unique current-query candidates and never grants later-note fallback', () => {
		const later = { path: 'issues/B.md', fileCtime: 321, issueKey: 'A-2' };
		const candidates = [binding, { ...later, connectionId: 'jira-a' }];
		expect(confirmLegacyBindings(candidates, [binding], [note, later], ['jira-a'])).toEqual([binding]);
		expect(() => confirmLegacyBindings(candidates, [binding], [{ ...note, fileCtime: 124 }], ['jira-a'])).toThrow();
		expect(() =>
			confirmLegacyBindings(
				[...candidates, { ...binding, path: 'copy.md' }],
				[binding],
				[note, { ...note, path: 'copy.md' }],
				['jira-a'],
			),
		).toThrow();
		const saved = config();
		saved.jira.connectionBindings = confirmLegacyBindings(candidates, [binding], [note, later], ['jira-a']);
		expect(resolveJiraMembershipV2(saved, later, ['jira-a']).kind).toBe('ordinary');
	});
	it('rejects ambiguous migration paths and repeated current-query note identities', () => {
		expect(() =>
			confirmLegacyBindings(
				[binding, { ...binding, connectionId: 'jira-b' }],
				[binding],
				[note],
				['jira-a', 'jira-b'],
			),
		).toThrow();
		expect(() => confirmLegacyBindings([binding], [binding], [note, note], ['jira-a'])).toThrow();
	});
	it('keeps identical keys on different confirmed connections independent during migration', () => {
		const other = { ...binding, path: 'other.md', connectionId: 'jira-b' };
		expect(confirmLegacyBindings([binding, other], [binding, other], [note, other], ['jira-a', 'jira-b'])).toEqual([
			binding,
			other,
		]);
	});
	it('round-trips placement and routing but rejects unsafe identities and dangling references', () => {
		const saved = config();
		saved.columnsByProperty = { 'note.status': [column('done', ['Done'])] };
		saved.cardPlacement = {
			'note.status': {
				ordinaryColumns: [{ path: note.path, fileCtime: 123, columnId: 'done' }],
				manualOrder: { done: [{ path: note.path, fileCtime: 123 }] },
			},
		};
		saved.jira.connectionBindings = [binding];
		saved.jira.statusBindings = [{ connectionId: 'jira-a', localValue: 'Done', statusId: '100' }];
		saved.jira.routing = [{ columnId: 'done', connectionId: 'jira-a', issueTypeId: '1', statusId: '100' }];
		expect(decodeBoardConfig(encodeBoardConfigV2(saved)).config).toEqual(saved);
		for (const path of [
			'/A.md',
			'../A.md',
			'issues//A.md',
			'issues/./A.md',
			'C:/A.md',
			'issues\\A.md',
			'issues/A\u0000.md',
			'issues/A.txt',
		]) {
			expect(
				decodeBoardConfig(
					JSON.stringify({ ...saved, jira: { ...saved.jira, connectionBindings: [{ ...binding, path }] } }),
				).kind,
			).toBe('opaque');
		}
		for (const fileCtime of [-1, null, '123']) {
			expect(
				decodeBoardConfig(
					JSON.stringify({
						...saved,
						jira: { ...saved.jira, connectionBindings: [{ ...binding, fileCtime }] },
					}),
				).kind,
			).toBe('opaque');
		}
		const invalids = [
			{
				...saved,
				cardPlacement: {
					'note.status': { ordinaryColumns: [{ ...note, columnId: 'missing' }], manualOrder: {} },
				},
			},
			{
				...saved,
				cardPlacement: { 'note.status': { ordinaryColumns: [], manualOrder: { done: [note, note] } } },
			},
			{
				...saved,
				jira: { ...saved.jira, routing: [{ columnId: 'missing', connectionId: 'jira-a', statusId: '100' }] },
			},
			{ ...saved, jira: { ...saved.jira, routing: [saved.jira.routing[0], saved.jira.routing[0]] } },
			{
				...saved,
				jira: { ...saved.jira, statusBindings: [saved.jira.statusBindings[0], saved.jira.statusBindings[0]] },
			},
		];
		for (const invalid of invalids) expect(decodeBoardConfig(JSON.stringify(invalid)).kind).toBe('opaque');
	});
});
