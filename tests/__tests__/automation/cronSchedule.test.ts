import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { civilMinute, nextSlots, parseSchedule } from '../../../src/automation/cronSchedule';

const after = Date.parse('2026-12-01T10:01:00Z');
describe('strict shared calendar adapter', () => {
	it.each(['UTC', 'Europe/Berlin', 'America/New_York'])(
		'keeps exact 2027 gap/fold slots in a fresh process with TZ=%s',
		(timezone) => {
			const script = `
				import {buildSync} from 'esbuild';
				const code=buildSync({entryPoints:[${JSON.stringify(resolve('src/automation/cronSchedule.ts'))}],
					bundle:true,write:false,format:'esm',platform:'node'}).outputFiles[0].text;
				const {parseSchedule,nextSlots}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
				const cases=[
					['Europe/Berlin','30 2 * * *','2027-03-28T00:59:00Z'],
					['America/New_York','30 2 * * *','2027-03-14T06:59:00Z'],
					['Europe/Berlin','30 2 * * *','2027-10-31T00:29:00Z'],
					['America/New_York','30 1 * * *','2027-11-07T05:29:00Z'],
					['Europe/Berlin','*/15 * * * *','2027-10-31T00:29:00Z'],
					['America/New_York','*/15 * * * *','2027-11-07T05:29:00Z']
				];
				console.log(JSON.stringify({zone:Intl.DateTimeFormat().resolvedOptions().timeZone,
					slots:cases.map(([zone,cron,from])=>{const now=Date.parse(from);
						return nextSlots(parseSchedule(cron,zone,now),now).map(s=>new Date(s.atUtc).toISOString())})}));
			`;
			const result = JSON.parse(
				execFileSync(process.execPath, ['--input-type=module', '-e', script], {
					env: { ...process.env, TZ: timezone },
					encoding: 'utf8',
				}),
			);
			expect(result.zone).toBe(timezone);
			expect(result.slots).toEqual([
				['2027-03-29T00:30:00.000Z', '2027-03-30T00:30:00.000Z', '2027-03-31T00:30:00.000Z'],
				['2027-03-15T06:30:00.000Z', '2027-03-16T06:30:00.000Z', '2027-03-17T06:30:00.000Z'],
				['2027-10-31T00:30:00.000Z', '2027-11-01T01:30:00.000Z', '2027-11-02T01:30:00.000Z'],
				['2027-11-07T05:30:00.000Z', '2027-11-08T06:30:00.000Z', '2027-11-09T06:30:00.000Z'],
				['2027-10-31T00:30:00.000Z', '2027-10-31T00:45:00.000Z', '2027-10-31T02:00:00.000Z'],
				['2027-11-07T05:30:00.000Z', '2027-11-07T05:45:00.000Z', '2027-11-07T07:00:00.000Z'],
			]);
		},
	);
	it.each([
		'@daily',
		'* * * * * *',
		'* * * *',
		'0 9 ? * MON',
		'0 9 L * *',
		'0 9 1W * *',
		'0 9 * * MON#2',
		'+1 * * * *',
		'*/0 * * * *',
		'60 * * * *',
		'* 24 * * *',
		'* * 0 * *',
		'* * * 13 *',
		'* * * * 8',
		'0 9 * * 5-1',
		'0 9 * * MON-FRI/0',
		'0 9 31 FEB *',
		'0 9 * * 1/2',
		'0 9 * * 1,,3',
	])('rejects unsupported or unreachable expression %s', (value) => {
		expect(() => parseSchedule(value, 'UTC', after)).toThrow();
	});

	it('normalizes names and whitespace without adding a timer', () => {
		const timer = vi.spyOn(globalThis, 'setTimeout');
		try {
			const schedule = parseSchedule('  0  9 * jan,mar mon-fri ', 'UTC', after);
			expect(schedule.cron).toBe('0 9 * JAN,MAR MON-FRI');
			expect(nextSlots(schedule, after, 3).map((slot) => new Date(slot.atUtc).toISOString())).toEqual([
				'2027-01-01T09:00:00.000Z',
				'2027-01-04T09:00:00.000Z',
				'2027-01-05T09:00:00.000Z',
			]);
			expect(timer).not.toHaveBeenCalled();
		} finally {
			timer.mockRestore();
		}
	});

	it('uses strictly-after dates and classic DOM/DOW OR', () => {
		const schedule = parseSchedule('0 9 15 * MON', 'UTC', after);
		expect(schedule.dayOr).toBe(true);
		expect(nextSlots(schedule, Date.parse('2026-12-07T09:00:00Z'), 3).map((s) => s.civilMinute)).toEqual([
			'2026-12-14T09:00',
			'2026-12-15T09:00',
			'2026-12-21T09:00',
		]);
	});

	it('returns three accepted dates while skipping missing month days', () => {
		const schedule = parseSchedule('0 9 31 * *', 'UTC', after);
		expect(nextSlots(schedule, Date.parse('2026-04-01T00:00:00Z'), 3).map((s) => s.civilMinute)).toEqual([
			'2026-05-31T09:00',
			'2026-07-31T09:00',
			'2026-08-31T09:00',
		]);
	});

	it.each([
		['Europe/Berlin', '30 2 * * *', '2026-03-28T23:00:00Z', '2026-03-30T02:30'],
		['America/New_York', '30 2 * * *', '2026-03-08T05:00:00Z', '2026-03-09T02:30'],
	])('skips nonexistent civil minutes in %s', (timezone, cron, from, expected) => {
		const schedule = parseSchedule(cron, timezone, Date.parse(from));
		expect(nextSlots(schedule, Date.parse(from), 3)[0].civilMinute).toBe(expected);
	});

	it.each([
		['Europe/Berlin', '2026-10-25T00:45:00Z', '2026-10-25T02:45', '2026-10-25T03:00'],
		['America/New_York', '2026-11-01T05:45:00Z', '2026-11-01T01:45', '2026-11-01T02:00'],
	])('does not replay the repeated civil hour in %s', (timezone, from, watermark, expected) => {
		const schedule = parseSchedule('*/15 * * * *', timezone, Date.parse(from));
		const slots = nextSlots(schedule, Date.parse(from), 3, watermark);
		expect(slots[0].civilMinute).toBe(expected);
		expect(new Set(slots.map((s) => s.civilMinute)).size).toBe(3);
	});

	it('uses the captured zone instead of the process timezone and rejects invalid zones', () => {
		const instant = Date.parse('2026-12-01T10:00:00Z');
		expect(civilMinute(instant, 'America/New_York')).toBe('2026-12-01T05:00');
		expect(civilMinute(instant, 'Europe/Berlin')).toBe('2026-12-01T11:00');
		expect(() => parseSchedule('* * * * *', 'not-a-zone', instant)).toThrow();
	});
});
