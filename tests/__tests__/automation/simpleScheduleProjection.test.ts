import { describe, expect, it } from 'vitest';
import {
	buildSimpleSchedule,
	projectSimpleSchedule,
	nextSlots,
	parseSchedule,
	type SimpleSchedule,
} from '../../../src/automation/cronSchedule';

const after = Date.parse('2026-12-01T10:01:00Z');
describe('lossless simple calendar controls over the one saved cron', () => {
	it.each([
		[{ unit: 'minutes', step: 15 }, '*/15 * * * *'],
		[{ unit: 'minutes', step: 1 }, '* * * * *'],
		[{ unit: 'minutes', step: 60 }, '*/60 * * * *'],
		[{ unit: 'hours', step: 24, minute: 0 }, '0 */24 * * *'],
		[{ unit: 'hours', step: 2, minute: 10 }, '10 */2 * * *'],
		[{ unit: 'days', step: 1, hour: 9, minute: 0 }, '0 9 * * *'],
		[{ unit: 'days', step: 2, hour: 9, minute: 0 }, '0 9 1-31/2 * *'],
		[{ unit: 'weeks', days: [1, 3, 5], hour: 9, minute: 30 }, '30 9 * * 1,3,5'],
		[{ unit: 'months', step: 2, day: 15, hour: 9, minute: 0 }, '0 9 15 */2 *'],
		[{ unit: 'months', step: 1, day: 31, hour: 9, minute: 0 }, '0 9 31 * *'],
	] as [SimpleSchedule, string][])('roundtrips %j without a second schedule model', (value, cron) => {
		expect(buildSimpleSchedule(value)).toBe(cron);
		expect(projectSimpleSchedule(cron)).toEqual(value);
		for (const timezone of ['UTC', 'Europe/Berlin', 'America/New_York']) {
			expect(
				nextSlots(parseSchedule(buildSimpleSchedule(projectSimpleSchedule(cron)!), timezone, after), after),
			).toEqual(nextSlots(parseSchedule(cron, timezone, after), after));
		}
	});

	it('recognizes weekday aliases/ranges and Sunday 7 without losing dates', () => {
		expect(projectSimpleSchedule('30 09 * * mon-fri')).toEqual({
			unit: 'weeks',
			days: [1, 2, 3, 4, 5],
			hour: 9,
			minute: 30,
		});
		expect(projectSimpleSchedule('0 9 * * 7')).toEqual({ unit: 'weeks', days: [0], hour: 9, minute: 0 });
	});

	it.each(['0 9 15 * MON', '0,30 9 * * *', '0 9 * JAN,MAR MON', '0 8-17/2 * * *', 'invalid'])(
		'does not approximate a complex expression %s',
		(cron) => expect(projectSimpleSchedule(cron)).toBeNull(),
	);
	it.each([
		{ unit: 'minutes', step: 0 },
		{ unit: 'hours', step: 2, minute: 60 },
		{ unit: 'days', step: 1, hour: 24, minute: 0 },
		{ unit: 'weeks', days: [], hour: 9, minute: 0 },
		{ unit: 'months', step: 13, day: 1, hour: 9, minute: 0 },
	] as SimpleSchedule[])('rejects invalid controls %j', (value) =>
		expect(() => buildSimpleSchedule(value)).toThrow(),
	);
});
