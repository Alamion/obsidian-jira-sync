// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
	STATUS_COLOR_PRESETS,
	inferStatusColor,
	resolveColumnColor,
} from '../../../specs/001-kanban-board/prototype/status-colors.mjs';

describe('reviewed bilingual status color defaults', () => {
	it.each([
		'Done',
		'Closed',
		'Resolved',
		'Completed',
		'Finished',
		'Shipped',
		'Delivered',
		'Закрыто',
		'ЗАКРЫТА',
		'Выполнен',
		'Выполнены',
		'Завершено',
		'Завершён',
		'Решена',
		'Готово',
	])('maps terminal synonym %s to green', (label) => {
		expect(inferStatusColor(label)).toBe(STATUS_COLOR_PRESETS.done.color);
	});
	it('normalizes case, whitespace, ё, separators and explicit qualifiers', () => {
		expect(inferStatusColor('  IN-PROGRESS  ')).toBe(STATUS_COLOR_PRESETS.progress.color);
		expect(inferStatusColor('Review (Security)')).toBe(STATUS_COLOR_PRESETS.review.color);
		expect(inferStatusColor('Статус: ЗАВЕРШЁН')).toBe(STATUS_COLOR_PRESETS.done.color);
	});
	it('covers every declared alias and keeps unknown/negated/ambiguous names neutral', () => {
		for (const preset of Object.values(STATUS_COLOR_PRESETS))
			for (const alias of preset.aliases) expect(inferStatusColor(alias)).toBe(preset.color);
		for (const label of ['Not Done', 'undone', 'Не готово', 'Не закрыто', 'Some custom process'])
			expect(inferStatusColor(label)).toBe(STATUS_COLOR_PRESETS.backlog.color);
		expect(inferStatusColor('Workflow', ['Review', 'Done'])).toBe(STATUS_COLOR_PRESETS.backlog.color);
		expect(inferStatusColor('Done', ['In Progress'])).toBe(STATUS_COLOR_PRESETS.backlog.color);
	});
	it('uses represented values and category fallback without requests; explicit overrides win', () => {
		expect(inferStatusColor('Team Alpha', ['Closed', 'Решено'])).toBe(STATUS_COLOR_PRESETS.done.color);
		expect(inferStatusColor('Custom', [], 'done')).toBe(STATUS_COLOR_PRESETS.done.color);
		expect(resolveColumnColor({ label: 'Закрыто', color: '#123456' })).toBe('#123456');
		expect(resolveColumnColor({ label: 'Закрыто', color: 'red; display:none' })).toBe(
			STATUS_COLOR_PRESETS.done.color,
		);
	});
});
