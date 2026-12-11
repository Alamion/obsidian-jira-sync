import type { MappingRecord } from './mappingRecords';

const authored: readonly MappingRecord[] = /* @builtin-catalog */ [];
export const builtinCatalog: readonly Readonly<MappingRecord>[] = Object.freeze(
	authored.map((record) => Object.freeze({ ...record })),
);

export interface BuiltinMappingDraft {
	record: MappingRecord;
	originalName: string | null;
	expected: string;
}

export function copyBuiltinMapping(
	builtin: Readonly<MappingRecord>,
	fieldName: string,
	existing: readonly MappingRecord[],
	expected: string,
): BuiltinMappingDraft {
	return {
		record: { ...builtin, fieldName, jiraFieldName: builtin.jiraFieldName || builtin.fieldName },
		originalName: existing.some((record) => record.fieldName === fieldName) ? fieldName : null,
		expected,
	};
}
