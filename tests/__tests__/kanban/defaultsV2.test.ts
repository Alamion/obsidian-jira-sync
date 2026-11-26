import { describe, expect, it } from 'vitest';
import type { CardLayoutV2, KanbanDefaultsV1 } from '../../../src/interfaces/kanban';
import { decodeBoardConfig, emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';
import { resolveBoardSettings, resolveColumnPresentation } from '../../../src/kanban/config/resolveSettings';
import {
	createBoardDraft,
	setPresentationOverride,
	resetPresentationOverride,
	setColumnOverride,
	resetColumnOverride,
} from '../../../src/kanban/config/boardDraft';

const layout = (property: string): CardLayoutV2 => ({
	titleProperty: null,
	blocks: [{ id: 'field', kind: 'text', property, showLabel: false, visible: false, empty: 'omit' }],
	rows: [{ id: 'row', blockIds: ['field'] }],
});
const board = () => ({
	...emptyBoardConfigV2(),
	viewId: 'view-1',
	columnsByProperty: {
		'note.status': [{ id: 'same', representedValues: [0, false, 'Done'], label: '', collapsed: true }],
		'note.stage': [{ id: 'same', representedValues: ['Ready'], label: 'Ready', collapsed: false }],
	},
});

describe('V2 presentation defaults and isolated drafts', () => {
	it('resolves built-in values without granting operational settings or mutating the view', () => {
		const saved = board(),
			before = JSON.stringify(saved);
		const result = resolveBoardSettings(saved);
		expect(result.presentation).toEqual({
			columnWidth: 280,
			cardLayout: { titleProperty: null, blocks: [] },
			subtaskMode: 'nested',
			fallbackColors: {},
		});
		expect(result.sources).toEqual({
			columnWidth: 'built-in',
			cardLayout: 'built-in',
			subtaskMode: 'built-in',
			fallbackColors: 'built-in',
		});
		expect(Object.keys(result).sort()).toEqual(['presentation', 'sources']);
		expect(saved.mode).toBe('unconfigured');
		expect(JSON.stringify(saved)).toBe(before);
	});
	it('applies built-in, global and sparse view layers with explicit provenance', () => {
		const saved = board();
		saved.presentation = { columnWidth: 160 };
		const global: KanbanDefaultsV1 = {
			schemaVersion: 1,
			presentation: { columnWidth: 640, subtaskMode: 'flat', fallbackColors: { unlisted: '#123456' } },
		};
		const result = resolveBoardSettings(saved, global);
		expect(result.presentation).toMatchObject({
			columnWidth: 160,
			subtaskMode: 'flat',
			fallbackColors: { unlisted: '#123456' },
		});
		expect(result.sources).toMatchObject({ columnWidth: 'view', subtaskMode: 'global', cardLayout: 'built-in' });
		global.presentation.columnWidth = 320;
		expect(resolveBoardSettings(saved, global).presentation.columnWidth).toBe(160);
	});
	it('overrides the whole layout, retaining false/null/empty arrays and hidden positions', () => {
		const saved = board();
		saved.presentation = { cardLayout: { titleProperty: null, blocks: [], rows: [] } };
		const global: KanbanDefaultsV1 = { schemaVersion: 1, presentation: { cardLayout: layout('note.assignee') } };
		expect(resolveBoardSettings(saved, global).presentation.cardLayout).toEqual(saved.presentation.cardLayout);
		const inherited = resolveBoardSettings(board(), global).presentation.cardLayout;
		expect(inherited.blocks[0]).toMatchObject({ visible: false, showLabel: false });
		expect(inherited.rows).toEqual([{ id: 'row', blockIds: ['field'] }]);
	});
	it('seeds absent layout from native selection only, never replacing a saved global/view layout', () => {
		const options = { nativePropertyOrder: ['priority', 'formula.score', 'note.priority'] };
		const seeded = resolveBoardSettings(board(), undefined, options);
		expect(seeded.presentation.cardLayout.blocks.map((block) => block.property)).toEqual([
			'note.priority',
			'formula.score',
		]);
		const global: KanbanDefaultsV1 = { schemaVersion: 1, presentation: { cardLayout: layout('note.assignee') } };
		expect(resolveBoardSettings(board(), global, options).presentation.cardLayout).toEqual(
			global.presentation.cardLayout,
		);
	});
	it('does not share mutable defaults, resolved layouts or draft data across views', () => {
		const saved = board();
		saved.presentation = { cardLayout: layout('note.status') };
		const result = resolveBoardSettings(saved);
		result.presentation.cardLayout.blocks[0].visible = true;
		const draft = createBoardDraft(saved);
		draft.columnsByProperty['note.status'][0].collapsed = false;
		draft.presentation.cardLayout!.rows![0].blockIds = [];
		expect(saved.columnsByProperty['note.status'][0].collapsed).toBe(true);
		expect(saved.presentation.cardLayout!.blocks[0].visible).toBe(false);
		expect(saved.presentation.cardLayout!.rows![0].blockIds).toEqual(['field']);
	});
	it('sets and resets shared view/global draft presentation without side effects', () => {
		const saved = board();
		const edited = setPresentationOverride(saved, 'cardLayout', layout('note.status'));
		expect(saved.presentation).toEqual({});
		expect(resolveBoardSettings(edited).sources.cardLayout).toBe('view');
		const reset = resetPresentationOverride(edited, 'cardLayout');
		expect(reset.presentation).not.toHaveProperty('cardLayout');
		expect(resolveBoardSettings(reset).sources.cardLayout).toBe('built-in');
		const global: KanbanDefaultsV1 = { schemaVersion: 1, presentation: { columnWidth: 640 } };
		const changed = setPresentationOverride(global, 'subtaskMode', 'flat');
		expect(changed.presentation).toEqual({ columnWidth: 640, subtaskMode: 'flat' });
		expect(global.presentation).toEqual({ columnWidth: 640 });
		expect(resetPresentationOverride(changed, 'columnWidth').presentation).toEqual({ subtaskMode: 'flat' });
	});
	it('resets local inheritance without changing collapse, scalar zero/false or Jira configuration', () => {
		const saved = board();
		saved.presentation = { columnWidth: 160 };
		saved.jira.connectionBindings = [{ path: 'A.md', fileCtime: 0, issueKey: 'A-1', connectionId: 'a' }];
		const reset = resetPresentationOverride(saved, 'columnWidth');
		expect({ ...reset, presentation: saved.presentation }).toEqual(saved);
		expect(
			resolveBoardSettings(reset, { schemaVersion: 1, presentation: { columnWidth: 320 } }).presentation
				.columnWidth,
		).toBe(320);
	});
	it('scopes columns by normalized property and ID; reset removes overrides, not manual collapse', () => {
		const saved = board();
		const edited = setColumnOverride(saved, 'status', 'same', {
			width: 240,
			color: '#123456',
			backgroundColor: '#ffffff',
			titleColor: '#000000',
		});
		const effective = resolveBoardSettings(edited).presentation;
		expect(resolveColumnPresentation(edited, effective, 'note.status', 'same')).toEqual({
			width: 240,
			color: '#123456',
			backgroundColor: '#ffffff',
			titleColor: '#000000',
		});
		expect(resolveColumnPresentation(edited, effective, 'stage', 'same')).toEqual({ width: 280 });
		const reset = resetColumnOverride(
			resetColumnOverride(edited, 'status', 'same', 'width'),
			'status',
			'same',
			'color',
		);
		expect(resolveColumnPresentation(reset, effective, 'status', 'same')).toEqual({
			width: 280,
			backgroundColor: '#ffffff',
			titleColor: '#000000',
		});
		expect(reset.columnsByProperty['note.status'][0].collapsed).toBe(true);
		expect(saved.columnPresentation).toEqual({});
		expect(() => setColumnOverride(saved, 'status', 'missing', { width: 200 })).toThrow();
	});
	it('keeps explicit fallback colors atomic and resettable independently of layout', () => {
		const saved = board();
		saved.presentation = { fallbackColors: { noValue: '#ffffff' } };
		const global: KanbanDefaultsV1 = {
			schemaVersion: 1,
			presentation: { fallbackColors: { unlisted: '#123456', noValue: '#000000' } },
		};
		expect(resolveBoardSettings(saved, global).presentation.fallbackColors).toEqual({ noValue: '#ffffff' });
		expect(
			resolveBoardSettings(resetPresentationOverride(saved, 'fallbackColors'), global).presentation
				.fallbackColors,
		).toEqual(global.presentation.fallbackColors);
		saved.presentation.fallbackColors = {};
		expect(resolveBoardSettings(saved, global).presentation.fallbackColors).toEqual({});
	});
	it('rejects invalid or operational defaults instead of granting global authority', () => {
		for (const defaults of [
			null,
			{ schemaVersion: 2, presentation: {} },
			{ schemaVersion: 1, presentation: {}, mode: 'jira' },
			{ schemaVersion: 1, presentation: { mode: 'jira' } },
			{ schemaVersion: 1, presentation: { columnWidth: 0 } },
			{
				schemaVersion: 1,
				presentation: {
					cardLayout: { ...layout('note.status'), rows: [{ id: 'row', blockIds: ['missing'] }] },
				},
			},
		]) {
			expect(() => resolveBoardSettings(board(), defaults as KanbanDefaultsV1)).toThrow();
		}
		expect(() => setPresentationOverride(board(), 'columnWidth', 0)).toThrow();
		expect(() => setColumnOverride(board(), 'status', 'same', { width: 0 })).toThrow();
	});
	it('rejects explicit undefined rather than erasing an inherited validated value', () => {
		expect(() =>
			resolveBoardSettings(board(), { schemaVersion: 1, presentation: { columnWidth: undefined } }),
		).toThrow();
		expect(() => setPresentationOverride(board(), 'columnWidth', undefined as unknown as number)).toThrow();
	});
	it('treats prototype-like column IDs as own data and cleans up the final override', () => {
		const saved = board();
		saved.columnsByProperty['note.status'][0].id = '__proto__';
		const edited = setColumnOverride(saved, 'status', '__proto__', { color: '#123456' });
		expect(Object.prototype.hasOwnProperty.call(edited.columnPresentation['note.status'], '__proto__')).toBe(true);
		expect(
			resolveColumnPresentation(edited, resolveBoardSettings(edited).presentation, 'status', '__proto__'),
		).toEqual({ width: 280, color: '#123456' });
		expect(resetColumnOverride(edited, 'status', '__proto__', 'color').columnPresentation).toEqual({});
	});
	it('copies incoming layout values and keeps two simultaneous drafts independent', () => {
		const saved = board(),
			proposed = layout('note.status');
		const first = setPresentationOverride(createBoardDraft(saved), 'cardLayout', proposed);
		const second = setPresentationOverride(createBoardDraft(saved), 'columnWidth', 320);
		proposed.blocks[0].visible = true;
		expect(first.presentation.cardLayout!.blocks[0].visible).toBe(false);
		expect(second.presentation).toEqual({ columnWidth: 320 });
		expect(saved.presentation).toEqual({});
	});
	it('freezes every V1 presentation default instead of leaking future global preferences', () => {
		const adapted = decodeBoardConfig(JSON.stringify(defaultBoardConfig()));
		if (adapted.kind !== 'legacy') throw new Error('expected legacy fixture');
		const result = resolveBoardSettings(adapted.config, {
			schemaVersion: 1,
			presentation: {
				columnWidth: 640,
				subtaskMode: 'flat',
				fallbackColors: { unlisted: '#123456' },
				cardLayout: layout('note.assignee'),
			},
		});
		expect(result.presentation).toEqual(adapted.config.presentation);
		expect(Object.values(result.sources)).toEqual(['view', 'view', 'view', 'view']);
	});
});
