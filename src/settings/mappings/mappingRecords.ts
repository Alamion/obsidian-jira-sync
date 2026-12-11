import type JiraPlugin from '../../main';
import type { FieldMappingSettingsInterface } from '../default';
import { getPropertyOwnership, ownershipProperty } from '../../kanban/moves/propertyOwnership';
import { jiraFunctionToString, mappingFunctionIdentity, safeStringToFunction } from '../../tools/convertFunctionString';
import { validateMappingSyntax } from '../../tools/mappingSource';

export interface MappingRecord {
	fieldName: string;
	jiraFieldName: string;
	fromJira: string;
	toJira: string;
}

function replaceEntry<T>(
	entries: Record<string, T>,
	original: string | null,
	name: string,
	value: T,
): Record<string, T> {
	let replaced = false;
	const next = Object.entries(entries).map(([key, existing]): [string, T] => {
		if (key !== original) return [key, existing];
		replaced = true;
		return [name, value];
	});
	if (!replaced) next.push([name, value]);
	return Object.fromEntries(next);
}

export function mappingSettingsSnapshot(settings: FieldMappingSettingsInterface): string {
	const { fieldMappings, ...persisted } = settings;
	return JSON.stringify([
		persisted,
		Object.entries(fieldMappings).map(([name, row]) => [
			name,
			row.jiraFieldName,
			mappingFunctionIdentity(row.fromJira),
			mappingFunctionIdentity(row.toJira),
		]),
	]);
}

export function readMappingRecords(plugin: JiraPlugin): MappingRecord[] {
	const { fieldMappingsStrings: strings, fieldMappings: runtime } = plugin.settings.fieldMapping;
	return [...new Set([...Object.keys(strings), ...Object.keys(runtime)])].map((fieldName) => ({
		fieldName,
		jiraFieldName: strings[fieldName]?.jiraFieldName ?? runtime[fieldName]?.jiraFieldName ?? '',
		fromJira: strings[fieldName]?.fromJira ?? jiraFunctionToString(runtime[fieldName].fromJira, true),
		toJira: strings[fieldName]?.toJira ?? jiraFunctionToString(runtime[fieldName].toJira),
	}));
}

/** Explicit single-row commit. Compilation creates trusted callables but never runs their bodies. */
export async function saveMappingRecord(
	plugin: JiraPlugin,
	expected: string,
	originalName: string | null,
	record: MappingRecord | null,
	assertActive: () => void = () => {},
): Promise<void> {
	const assertCurrent = (): void => {
		assertActive();
		if (mappingSettingsSnapshot(plugin.settings.fieldMapping) !== expected)
			throw new Error('mapping-settings-conflict');
	};
	assertCurrent();
	const current = plugin.settings.fieldMapping;
	let rows = { ...current.fieldMappingsStrings },
		functions = { ...current.fieldMappings };
	if (
		originalName !== null &&
		!Object.prototype.hasOwnProperty.call(rows, originalName) &&
		!Object.prototype.hasOwnProperty.call(functions, originalName)
	)
		throw new Error('mapping-settings-conflict');
	if (record) {
		if (!record.fieldName.trim() || record.fieldName !== record.fieldName.trim())
			throw new Error('mapping-invalid-name');
		ownershipProperty(`note.${record.fieldName}`);
		if (
			record.fieldName !== originalName &&
			(Object.prototype.hasOwnProperty.call(rows, record.fieldName) ||
				Object.prototype.hasOwnProperty.call(functions, record.fieldName))
		)
			throw new Error('mapping-duplicate');
		if (
			!validateMappingSyntax(record.fromJira, 'fromJira').isValid ||
			!validateMappingSyntax(record.toJira, 'toJira').isValid
		)
			throw new Error('mapping-invalid-source');
	}
	if (originalName !== null && !record) {
		delete rows[originalName];
		delete functions[originalName];
	}
	if (record) {
		const fromJira = await safeStringToFunction(record.fromJira, 'fromJira', false);
		const toJira = await safeStringToFunction(record.toJira, 'toJira', false);
		if (!fromJira || !toJira) throw new Error('mapping-invalid-source');
		rows = replaceEntry(rows, originalName, record.fieldName, {
			...(originalName === null ? {} : current.fieldMappingsStrings[originalName]),
			fromJira: record.fromJira,
			toJira: record.toJira,
			jiraFieldName: record.jiraFieldName,
		});
		functions = replaceEntry(functions, originalName, record.fieldName, {
			...(originalName === null ? {} : current.fieldMappings[originalName]),
			fromJira,
			toJira,
			jiraFieldName: record.jiraFieldName || undefined,
		});
	}
	assertCurrent();
	await getPropertyOwnership(plugin).applyMappings(
		{ ...current, fieldMappingsStrings: rows, fieldMappings: functions },
		assertCurrent,
	);
}
