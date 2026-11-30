import { describe, expect, it } from 'vitest';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { resolveBoardSettings } from '../../../src/kanban/config/resolveSettings';
import { setColumnOverride, resetColumnOverride } from '../../../src/kanban/config/boardDraft';
import { resolveConfiguredColumnPresentation, contrastRatio } from '../../../src/kanban/config/columnPresentation';
import { inferStatusColor, STATUS_COLOR_PRESETS } from '../../../src/kanban/config/statusColorPresets';

const fixture = () => {
	const config = { ...emptyBoardConfigV2(), viewId: 'appearance' };
	config.columnsByProperty = {
		'note.status': [{ id: 'same', label: 'Завершено', representedValues: ['Closed', 'Готово'], collapsed: true }],
		'note.stage': [{ id: 'same', label: 'На проверке', representedValues: ['Review'], collapsed: false }],
	};
	return config;
};
describe('native column appearance and automatic status accents', () => {
	it('resolves inherited width and bilingual automatic accents without changing any config', () => {
		const config = fixture(),
			before = JSON.stringify(config),
			effective = resolveBoardSettings(config, {
				schemaVersion: 1,
				presentation: { columnWidth: 320 },
			}).presentation;
		expect(resolveConfiguredColumnPresentation(config, effective, 'status', 'same')).toEqual({
			width: 320,
			color: STATUS_COLOR_PRESETS.done.color,
		});
		expect(resolveConfiguredColumnPresentation(config, effective, 'stage', 'same').color).toBe(
			STATUS_COLOR_PRESETS.review.color,
		);
		expect(JSON.stringify(config)).toBe(before);
	});
	it('scopes three independent overrides and widths by property/id and resets only one field', () => {
		const original = fixture(),
			config = setColumnOverride(original, 'status', 'same', {
				width: 160,
				color: '#123456',
				backgroundColor: '#abcdef',
				titleColor: '#000000',
			}),
			effective = resolveBoardSettings(config).presentation;
		expect(resolveConfiguredColumnPresentation(config, effective, 'status', 'same')).toEqual({
			width: 160,
			color: '#123456',
			backgroundColor: '#abcdef',
			titleColor: '#000000',
		});
		expect(resolveConfiguredColumnPresentation(config, effective, 'stage', 'same')).toEqual({
			width: 280,
			color: STATUS_COLOR_PRESETS.review.color,
		});
		const reset = resetColumnOverride(config, 'status', 'same', 'color');
		expect(resolveConfiguredColumnPresentation(reset, effective, 'status', 'same')).toMatchObject({
			width: 160,
			color: STATUS_COLOR_PRESETS.done.color,
			backgroundColor: '#abcdef',
			titleColor: '#000000',
		});
		expect(reset.columnsByProperty['note.status'][0].collapsed).toBe(true);
		expect(original.columnPresentation).toEqual({});
		for (const width of [159, 641, NaN])
			expect(() => setColumnOverride(config, 'status', 'same', { width })).toThrow();
		expect(() => setColumnOverride(config, 'status', 'same', { color: 'red;display:none' })).toThrow();
		expect(() => resolveConfiguredColumnPresentation(config, effective, 'status', 'missing')).toThrow();
	});
	it('normalizes every reviewed RU/EN alias and keeps contradictory or negated groups neutral', () => {
		for (const preset of Object.values(STATUS_COLOR_PRESETS))
			for (const alias of preset.aliases) expect(inferStatusColor(alias)).toBe(preset.color);
		expect(inferStatusColor('Статус: ЗАВЕРШЁН')).toBe(STATUS_COLOR_PRESETS.done.color);
		expect(inferStatusColor('Review (Security)')).toBe(STATUS_COLOR_PRESETS.review.color);
		for (const title of ['Not Done', 'undone', 'Не закрыто'])
			expect(inferStatusColor(title, ['Done'])).toBe(STATUS_COLOR_PRESETS.backlog.color);
		expect(inferStatusColor('Workflow', ['Done', 'In Progress'])).toBe(STATUS_COLOR_PRESETS.backlog.color);
		expect(inferStatusColor('Done', ['Review'])).toBe(STATUS_COLOR_PRESETS.backlog.color);
		expect(inferStatusColor('Custom', [], 'done')).toBe(STATUS_COLOR_PRESETS.done.color);
		expect(inferStatusColor('Workflow', ['Review', 'Done'], 'done')).toBe(STATUS_COLOR_PRESETS.backlog.color);
		for (const category of ['constructor', '__proto__'])
			expect(inferStatusColor('Custom', [], category)).toBe(STATUS_COLOR_PRESETS.backlog.color);
	});
	it('measures header contrast safely without interpreting arbitrary CSS', () => {
		expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21);
		expect(contrastRatio('#222222', '#222222')).toBe(1);
		expect(contrastRatio('var(--text-normal)', '#000000')).toBeNull();
	});
});
