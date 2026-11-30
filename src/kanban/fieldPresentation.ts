import { DateValue, ListValue, NullValue } from 'obsidian';
import type { Value } from 'obsidian';
import type { CardLayoutBlockV2, DisplayValue } from '../interfaces/kanban';

export interface FieldSearch {
	property: string;
	value: string;
}
export type NativeFieldKind = 'text' | 'tags' | 'date';
export function nativeFieldKind(property: string, value: Value | null | undefined): NativeFieldKind | null {
	if (value instanceof DateValue) return 'date';
	if (value instanceof ListValue || isTagProperty(property)) return 'tags';
	return value && !(value instanceof NullValue) ? 'text' : null;
}
export const isTagProperty = (property: string): boolean => ['note.tags', 'file.tags'].includes(property);
const tagName = (value: string): string => value.replace(/^#/, '').toLowerCase();

export function matchesFieldSearch(value: DisplayValue, search: FieldSearch): boolean {
	if (Array.isArray(value)) return value.some((item) => matchesFieldSearch(item, search));
	if (typeof value !== 'string') return false;
	if (!isTagProperty(search.property)) return value.toLowerCase() === search.value.toLowerCase();
	const candidate = tagName(value),
		target = tagName(search.value);
	return candidate === target || candidate.startsWith(target + '/');
}

export function fieldSearchQuery(search: FieldSearch): string | null {
	if (!search.value.trim() || /[\r\n\0]/.test(search.value)) return null;
	if (isTagProperty(search.property)) {
		const tag = search.value.replace(/^#/, '');
		if (!tag || /[\s\\#"'()[\]{}:<>|]/u.test(tag)) return null;
		return `tag:#${tag}`;
	}
	if (!search.property.startsWith('note.') || !search.property.slice(5)) return null;
	const literal = search.value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
	return `[${JSON.stringify(search.property.slice(5))}:/^${literal}$/]`;
}

export function fieldKind(block: CardLayoutBlockV2, value: Value | null | undefined): CardLayoutBlockV2['kind'] {
	if (block.kind !== 'auto') return block.kind;
	return nativeFieldKind(block.property ?? '', value) ?? 'text';
}

function dayNumber(year: number, month: number, day: number): number | null {
	const date = new Date(0);
	date.setUTCFullYear(year, month - 1, day);
	date.setUTCHours(0, 0, 0, 0);
	return year >= 1 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
		? date.getTime() / 86400000
		: null;
}
export function calendarDate(value: DisplayValue): { iso: string; day: number } | null {
	if (typeof value !== 'string') return null;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
	if (!match) return null;
	const day = dayNumber(Number(match[1]), Number(match[2]), Number(match[3]));
	return day === null ? null : { iso: match[0], day };
}
export function presentDate(
	value: DisplayValue,
	options: NonNullable<CardLayoutBlockV2['date']> = {},
	completed = false,
	now = new Date(),
	locale?: string,
): { text: string; iso: string | null; overdue: boolean } {
	const date = calendarDate(value);
	if (!date) return { text: value === null ? '' : String(value), iso: null, overdue: false };
	const today = dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate())!;
	const delta = date.day - today;
	let text = date.iso;
	try {
		if (options.format === 'relative')
			text = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(delta, 'day');
		else if (options.format === 'local')
			text = new Intl.DateTimeFormat(locale, {
				year: 'numeric',
				month: 'short',
				day: 'numeric',
				timeZone: 'UTC',
			}).format(new Date(date.day * 86400000));
	} catch {
		text = date.iso;
	}
	return { text, iso: date.iso, overdue: options.overdue === true && delta < 0 && !completed };
}
