import type { TransitionOffer } from './movePermissions';
import { createFieldControl, createFieldValue, createFieldInitial } from './creation/createFields';
import type { CreateField } from './creation/createMetadata';

export interface TransitionInput {
	metadata: CreateField[];
	values: Record<string, unknown>;
}
/** Normalize the selected issue's values, never defaults or another issue's cached values. */
export function transitionInitialValues(
	fields: readonly CreateField[],
	current: Record<string, unknown>,
	apiVersion: string,
): Record<string, unknown> {
	const values: Record<string, unknown> = {};
	for (const field of fields) {
		const value = createFieldInitial({ ...field, defaultValue: current[field.id] }, apiVersion);
		if (value !== undefined) values[field.id] = value;
	}
	return values;
}
/** Only canonical screen fields with supported schemas may enter a transition payload. */
export function transitionFields(offer: TransitionOffer): CreateField[] {
	if (!offer.fields && offer.hasScreen !== false) throw new Error('unknown-transition-input');
	const fields: CreateField[] = [];
	for (const [id, raw] of Object.entries(offer.fields ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
		const allowed = /^customfield_\d+$/.test(id) || ['resolution', 'priority'].includes(id);
		const options = (raw.allowedValues ?? []).filter(
			(value) => !(value && typeof value === 'object' && (value as { disabled?: unknown }).disabled === true),
		);
		const validOptions = options.every(
			(value) =>
				value &&
				typeof value === 'object' &&
				typeof (value as { id?: unknown }).id === 'string' &&
				typeof ((value as { name?: unknown }).name ?? (value as { value?: unknown }).value) === 'string',
		);
		const field: CreateField = {
			id,
			name: raw.name ?? id,
			required: raw.required !== false,
			schema: {
				type: raw.schema?.type ?? '',
				...(raw.schema?.custom ? { custom: raw.schema.custom } : {}),
				...(raw.schema?.items ? { items: raw.schema.items } : {}),
			},
			allowedValues: validOptions
				? options.map((value) => {
						const option = value as { id: string; name?: string; value?: string };
						return { id: option.id, name: option.name ?? option.value! };
					})
				: [],
		};
		const control = createFieldControl(field);
		if (
			!allowed ||
			!validOptions ||
			!raw.operations?.includes('set') ||
			!['text', 'multiline', 'number', 'date', 'datetime', 'option', 'options'].includes(control)
		) {
			if (field.required) throw new Error(`required-input: ${field.name}`);
			continue;
		}
		fields.push(field);
	}
	return fields;
}
export function transitionPayload(
	fields: CreateField[],
	input: TransitionInput | undefined,
	apiVersion: string,
	current: Record<string, unknown> = {},
): Record<string, unknown> {
	if (input && JSON.stringify(fields) !== JSON.stringify(input.metadata)) throw new Error('transition-input-changed');
	const result: Record<string, unknown> = {};
	const values = input?.values ?? {};
	if (Object.keys(values).some((key) => !fields.some((field) => field.id === key)))
		throw new Error('creation-invalid-field');
	for (const field of fields) {
		if (Object.prototype.hasOwnProperty.call(values, field.id)) {
			const value = createFieldValue(field, values[field.id], apiVersion);
			if (value !== undefined) result[field.id] = value;
		} else if (field.required) {
			createFieldValue(field, current[field.id], apiVersion);
		}
	}
	return result;
}
