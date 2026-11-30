import type { CreateField } from './createMetadata';
import { adfToMarkdown, markdownToAdf } from '../../tools/markdownToAdf';
import { isRecord } from '../boardConfig';

export type CreateFieldControl =
	| 'text'
	| 'multiline'
	| 'number'
	| 'date'
	| 'datetime'
	| 'option'
	| 'options'
	| 'labels'
	| 'user'
	| 'unsupported'
	| 'scope';
export function createFieldControl(field: CreateField): CreateFieldControl {
	if (['project', 'issuetype', 'reporter'].includes(field.id)) return 'scope';
	if (['summary', 'description', 'environment'].includes(field.id))
		return field.id === 'summary' ? 'text' : 'multiline';
	const schema = field.schema;
	if (schema.custom && !schema.custom.startsWith('com.atlassian.jira.plugin.system.customfieldtypes:'))
		return 'unsupported';
	if (schema.custom?.endsWith(':cascadingselect')) return 'unsupported';
	if (schema.type === 'user') return 'user';
	if (['number', 'date', 'datetime'].includes(schema.type)) return schema.type as CreateFieldControl;
	if (field.allowedValues.length) return schema.type === 'array' ? 'options' : 'option';
	if (schema.type === 'string') return schema.custom?.endsWith(':textarea') ? 'multiline' : 'text';
	if (field.id === 'labels' || (schema.type === 'array' && schema.items === 'string' && !schema.custom))
		return 'labels';
	return 'unsupported';
}
/** Normalize only defaults that the same current-schema validator accepts; never pass raw metadata through. */
export function createFieldInitial(field: CreateField, apiVersion: string): unknown {
	const raw = field.defaultValue,
		control = createFieldControl(field);
	if (raw === undefined || control === 'unsupported' || control === 'scope') return undefined;
	let value: unknown = raw;
	if (control === 'option') value = isRecord(raw) ? raw.id : undefined;
	if (control === 'options')
		value = Array.isArray(raw) ? raw.map((option) => (isRecord(option) ? option.id : undefined)) : undefined;
	if (control === 'user') {
		const key = apiVersion === '3' ? 'accountId' : 'name';
		value = isRecord(raw) && raw.active !== false && typeof raw[key] === 'string' ? { [key]: raw[key] } : undefined;
	}
	if (control === 'multiline' && apiVersion === '3' && isRecord(raw)) value = adfToMarkdown(raw);
	try {
		if (value === undefined || createFieldValue(field, value, apiVersion) === undefined) return undefined;
		if (control === 'user' && isRecord(value))
			return { selectedUserId: value[apiVersion === '3' ? 'accountId' : 'name'] };
		return value;
	} catch {
		return undefined;
	}
}
export function createFieldValue(field: CreateField, value: unknown, apiVersion: string): unknown {
	const control = createFieldControl(field);
	const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
	if (empty) {
		if (field.required) throw new Error('creation-required-field');
		return undefined;
	}
	if (control === 'scope' || control === 'unsupported') throw new Error('creation-unsupported-field');
	const invalid = (): never => {
		throw new Error('creation-invalid-field');
	};
	if (control === 'number') {
		if ((typeof value !== 'string' && typeof value !== 'number') || String(value).trim() === '') return invalid();
		const number = Number(value);
		return Number.isFinite(number) ? number : invalid();
	}
	if (control === 'option' || control === 'options') {
		const values = control === 'options' ? value : [value];
		if (
			!Array.isArray(values) ||
			!values.every((id) => typeof id === 'string' && field.allowedValues.some((option) => option.id === id)) ||
			new Set(values).size !== values.length
		)
			return invalid();
		const options = values.map((id) => ({ id }));
		return control === 'option' ? options[0] : options;
	}
	if (control === 'user') {
		const identity = apiVersion === '3' ? 'accountId' : 'name';
		if (
			!isRecord(value) ||
			typeof value[identity] !== 'string' ||
			!value[identity] ||
			Object.keys(value).some((key) => key !== identity)
		)
			return invalid();
		return { [identity]: value[identity] };
	}
	if (control === 'labels') {
		if (
			!Array.isArray(value) ||
			!value.every((label) => typeof label === 'string' && !!label.trim() && !/\s/.test(label))
		)
			return invalid();
		return [...new Set(value)];
	}
	if (typeof value !== 'string' || !value.trim() || value.length > 1000000) return invalid();
	if (control === 'date') {
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
			!Number.isFinite(Date.parse(value)) ||
			new Date(value).toISOString().slice(0, 10) !== value
		)
			return invalid();
		return value;
	}
	if (control === 'datetime') {
		if (
			!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
			!Number.isFinite(Date.parse(value))
		)
			return invalid();
		return new Date(value).toISOString().replace(/Z$/, '+0000');
	}
	if (apiVersion === '3' && control === 'multiline') {
		const adf = markdownToAdf(value);
		if (!adf) return invalid();
		return adf;
	}
	return value;
}

/** Build only current-metadata fields plus the selected project/type; never accept a status override. */
export function createIssuePayload(
	fields: readonly CreateField[],
	values: ReadonlyMap<string, unknown>,
	projectId: string,
	issueTypeId: string,
	apiVersion: string,
): { fields: Record<string, unknown> } {
	if (!/^\d+$/.test(projectId) || !/^\d+$/.test(issueTypeId)) throw new Error('invalid-jira-metadata');
	const result: Record<string, unknown> = { project: { id: projectId }, issuetype: { id: issueTypeId } };
	for (const field of fields) {
		if (['project', 'issuetype', 'reporter'].includes(field.id)) continue;
		if (field.id === 'status') throw new Error('creation-unsupported-field');
		const value = createFieldValue(field, values.get(field.id), apiVersion);
		if (value !== undefined) result[field.id] = value;
	}
	for (const key of values.keys())
		if (key === 'reporter' || !fields.some((field) => field.id === key)) throw new Error('creation-invalid-field');
	return { fields: result };
}
