export const FIELD_LABELS = Object.freeze({
	tags: 'Теги',
	person: 'Исполнитель',
	status: 'Статус',
	priority: 'Приоритет',
	description: 'Описание',
	timer: 'Timekeep',
});
export const MAX_ROW_FIELDS = 3;
export const MAX_LAYOUT_ROWS = 8;
export const DEFAULT_LAYOUT = Object.freeze({
	rows: Object.freeze([
		Object.freeze(['tags']),
		Object.freeze(['person', 'status']),
		Object.freeze(['priority']),
		Object.freeze(['timer']),
	]),
	enabled: Object.freeze(['tags', 'person', 'status', 'priority', 'timer']),
});

export function moveLayoutField(layout, field, rowIndex, before = null) {
	if (
		!Object.hasOwn(FIELD_LABELS, field) ||
		!Number.isInteger(rowIndex) ||
		rowIndex < 0 ||
		rowIndex > layout.rows.length ||
		rowIndex >= MAX_LAYOUT_ROWS
	)
		return null;
	if (before === field) return structuredClone(layout);
	const result = structuredClone(layout);
	result.rows = result.rows.map((row) => row.filter((value) => value !== field));
	if (rowIndex === result.rows.length) result.rows.push([]);
	const row = result.rows[rowIndex];
	const index = before === null ? row.length : row.indexOf(before);
	if (index < 0 || row.length >= MAX_ROW_FIELDS) return null;
	row.splice(index, 0, field);
	return result;
}

export function toggleLayoutField(layout, field, enabled) {
	const result = structuredClone(layout);
	if (!Object.hasOwn(FIELD_LABELS, field)) return result;
	result.enabled = result.enabled.filter((value) => value !== field);
	if (enabled) {
		result.enabled.push(field);
		if (!result.rows.some((row) => row.includes(field))) {
			if (result.rows.length >= MAX_LAYOUT_ROWS) {
				result.enabled = result.enabled.filter((value) => value !== field);
				return result;
			}
			result.rows.push([field]);
		}
	}
	return result;
}

export function compactLayout(layout) {
	return { rows: layout.rows.filter((row) => row.length).map((row) => [...row]), enabled: [...layout.enabled] };
}
