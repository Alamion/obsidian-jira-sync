import { Cron } from 'croner';

export interface ScheduleSlot {
	atUtc: number;
	civilMinute: string;
}
export interface CronSchedule {
	cron: string;
	timezone: string;
	dayOr: boolean;
}
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const policy = { maxCandidates: 10000, maxPreview: 100, maxFormatters: 8 };
const civilFormatters = new Map<string, Intl.DateTimeFormat>();

export type SimpleSchedule =
	| { unit: 'minutes'; step: number }
	| { unit: 'hours'; step: number; minute: number }
	| { unit: 'days'; step: number; hour: number; minute: number }
	| { unit: 'weeks'; days: number[]; hour: number; minute: number }
	| { unit: 'months'; step: number; day: number; hour: number; minute: number };

export function buildSimpleSchedule(value: SimpleSchedule): string {
	const integer = (n: number, min: number, max: number): void => {
		if (!Number.isInteger(n) || n < min || n > max) throw new Error('invalid-simple-schedule');
	};
	const step = (n: number, max: number): string => {
		integer(n, 1, max);
		return n === 1 ? '*' : `*/${n}`;
	};
	if (value.unit === 'minutes') return `${step(value.step, 60)} * * * *`;
	integer(value.minute, 0, 59);
	if (value.unit === 'hours') return `${value.minute} ${step(value.step, 24)} * * *`;
	integer(value.hour, 0, 23);
	if (value.unit === 'days') {
		integer(value.step, 1, 31);
		return `${value.minute} ${value.hour} ${value.step === 1 ? '*' : '1-31/' + value.step} * *`;
	}
	if (value.unit === 'weeks') {
		if (!value.days.length) throw new Error('invalid-simple-schedule');
		value.days.forEach((day) => integer(day, 0, 6));
		return `${value.minute} ${value.hour} * * ${[...new Set(value.days)].sort((a, b) => a - b).join(',')}`;
	}
	if (value.unit !== 'months') throw new Error('invalid-simple-schedule');
	integer(value.day, 1, 31);
	return `${value.minute} ${value.hour} ${value.day} ${step(value.step, 12)} *`;
}

/** Recognize only exact control shapes; complex cron stays intact in advanced mode. */
export function projectSimpleSchedule(cron: string): SimpleSchedule | null {
	try {
		const fields = parseSchedule(cron, 'UTC', 0).cron.split(' ');
		const [minute, hour, dom, month, dow] = fields;
		const scalar = (field: string): number | null => (/^\d{1,2}$/.test(field) ? Number(field) : null);
		const interval = (field: string): number | null =>
			field === '*' ? 1 : /^\*\/\d{1,2}$/.test(field) ? Number(field.slice(2)) : null;
		const m = scalar(minute),
			h = scalar(hour);
		if ([hour, dom, month, dow].every((field) => field === '*') && interval(minute) !== null)
			return { unit: 'minutes', step: interval(minute)! };
		if (m !== null && [dom, month, dow].every((field) => field === '*') && interval(hour) !== null)
			return { unit: 'hours', step: interval(hour)!, minute: m };
		if (m === null || h === null) return null;
		if (month === '*' && dow === '*' && (dom === '*' || /^1-31\/\d{1,2}$/.test(dom)))
			return { unit: 'days', step: dom === '*' ? 1 : Number(dom.slice(5)), hour: h, minute: m };
		if (dom === '*' && month === '*' && dow !== '*' && !dow.includes('/')) {
			const days = new Set<number>();
			const number = (token: string): number => (/^\d+$/.test(token) ? Number(token) : weekdays.indexOf(token));
			for (const item of dow.split(',')) {
				const range = item.split('-').map(number);
				for (let day = range[0]; day <= (range[1] ?? range[0]); day++) days.add(day % 7);
			}
			return { unit: 'weeks', days: [...days].sort((a, b) => a - b), hour: h, minute: m };
		}
		if (dow === '*' && scalar(dom) !== null && interval(month) !== null)
			return { unit: 'months', step: interval(month)!, day: scalar(dom)!, hour: h, minute: m };
		return null;
	} catch {
		return null;
	}
}

export function civilMinute(atUtc: number, timezone: string): string {
	let formatter = civilFormatters.get(timezone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat('en-GB', {
			timeZone: timezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23',
		});
		if (civilFormatters.size >= policy.maxFormatters) civilFormatters.delete(civilFormatters.keys().next().value!);
		civilFormatters.set(timezone, formatter);
	}
	const parts = formatter.formatToParts(new Date(atUtc));
	const part = (name: string): string => parts.find((value) => value.type === name)?.value ?? '';
	return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

function validField(field: string, index: number): boolean {
	const [min, max] = [
		[0, 59],
		[0, 23],
		[1, 31],
		[1, 12],
		[0, 7],
	][index];
	const value = (token: string): number => {
		if (/^\d{1,2}$/.test(token)) return Number(token);
		const names = index === 3 ? months : index === 4 ? weekdays : [];
		const found = names.indexOf(token);
		return found < 0 ? NaN : found + (index === 3 ? 1 : 0);
	};
	return field.split(',').every((term) => {
		const match = /^(\*|[A-Z]{3}|\d{1,2})(?:-([A-Z]{3}|\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(term);
		if (!match) return false;
		const [, start, end, step] = match;
		if (step && (Number(step) < 1 || Number(step) > max - min + 1 || (start !== '*' && !end))) return false;
		if (start === '*') return !end;
		const first = value(start),
			last = end ? value(end) : first;
		return first >= min && last <= max && first <= last;
	});
}

export function parseSchedule(cron: string, timezone: string, after = Date.now()): CronSchedule {
	if (typeof cron !== 'string' || cron.length > 256 || !Number.isSafeInteger(after) || after < 0)
		throw new Error('invalid-schedule');
	const fields = cron.trim().toUpperCase().split(/\s+/);
	if (fields.length !== 5 || !fields.every(validField)) throw new Error('invalid-schedule');
	civilMinute(after, timezone);
	const schedule = { cron: fields.join(' '), timezone, dayOr: fields[2] !== '*' && fields[4] !== '*' };
	if (!nextSlots(schedule, after, 1).length) throw new Error('unreachable-schedule');
	return schedule;
}

/** Calendar evaluation only: no named jobs, callbacks or library-owned timer. */
export function nextSlots(
	schedule: CronSchedule,
	after: number,
	count = 3,
	civilWatermark = civilMinute(after, schedule.timezone),
): ScheduleSlot[] {
	if (!Number.isSafeInteger(count) || count < 1 || count > policy.maxPreview || !Number.isSafeInteger(after))
		throw new Error('invalid-schedule-range');
	const evaluator = new Cron(schedule.cron, { paused: true, timezone: schedule.timezone, legacyMode: true });
	const result: ScheduleSlot[] = [];
	let cursor = new Date(after);
	let watermark = civilWatermark;
	try {
		for (let examined = 0; examined < policy.maxCandidates && result.length < count; examined++) {
			const date = evaluator.nextRun(cursor);
			if (!date) break;
			if (date.getTime() <= cursor.getTime()) throw new Error('calendar-no-progress');
			cursor = date;
			const civil = civilMinute(date.getTime(), schedule.timezone);
			if (!evaluator.match(date) || civil <= watermark) continue;
			result.push({ atUtc: date.getTime(), civilMinute: civil });
			watermark = civil;
		}
		if (result.length !== count) throw new Error('unreachable-schedule');
		return result;
	} finally {
		evaluator.stop();
	}
}
