import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyBuiltinMapping } from '../../../src/settings/mappings/builtinCatalog';
import { mappingSettingsSnapshot, readMappingRecords, saveMappingRecord, type MappingRecord } from '../../../src/settings/mappings/mappingRecords';
import { moveHarness } from '../kanban/moveFixtures';

const source: Readonly<MappingRecord> = Object.freeze({
	fieldName: 'summary', jiraFieldName: '', fromJira: '(issue) => issue.fields.summary', toJira: '(value) => value',
});
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const owners: Array<() => void> = [];
afterEach(() => owners.splice(0).forEach((dispose) => dispose()));
function fixture() {
	const h = moveHarness();
	owners.push(h.dispose);
	return h;
}
describe('selective builtin drafts', () => {
	it('materializes the original Jira target for implicit and explicit builtin aliases', () => {
		const implicit = copyBuiltinMapping(source, 'renamed', [], 'snapshot');
		expect(implicit.record.jiraFieldName).toBe('summary');
		implicit.record.fieldName = 'renamed_again';
		expect(implicit.record.jiraFieldName).toBe('summary');
		expect(copyBuiltinMapping({ ...source, jiraFieldName: 'parent' }, 'custom_parent', [], 'snapshot').record.jiraFieldName).toBe('parent');
		expect(source.jiraFieldName).toBe('');
	});
	it('copies without mutation or persistence; explicit Save adds only the renamed record', async () => {
		const h = fixture();
		const snapshot = mappingSettingsSnapshot(h.settings.fieldMapping);
		const draft = copyBuiltinMapping(source, 'copied_summary', readMappingRecords(h.plugin), snapshot);
		expect(h.plugin.saveSettings).not.toHaveBeenCalled();
		expect(draft.originalName).toBeNull();
		expect(draft.record).not.toBe(source);
		expect(source.fieldName).toBe('summary');
		await saveMappingRecord(h.plugin, draft.expected, draft.originalName, draft.record);
		expect(readMappingRecords(h.plugin)).toEqual([{ ...source, fieldName: 'copied_summary', jiraFieldName: 'summary' }]);
	});
	it('retains existing mappings until Save and preserves neighbours on confirmed replacement', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, { ...source, fromJira: '"custom"' });
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, { ...source, fieldName: 'neighbour' });
		const before = readMappingRecords(h.plugin);
		const snapshot = mappingSettingsSnapshot(h.settings.fieldMapping);
		const draft = copyBuiltinMapping(source, 'summary', before, snapshot);
		expect(draft.originalName).toBe('summary');
		expect(readMappingRecords(h.plugin)).toEqual(before);
		await saveMappingRecord(h.plugin, draft.expected, draft.originalName, draft.record);
		expect(readMappingRecords(h.plugin)).toEqual([{ ...source, jiraFieldName: 'summary' }, before[1]]);
	});
	it('rejects changes made after replacement intent, including while confirmation is open', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, source);
		const draft = copyBuiltinMapping(source, 'summary', readMappingRecords(h.plugin), mappingSettingsSnapshot(h.settings.fieldMapping));
		await saveMappingRecord(h.plugin, draft.expected, 'summary', { ...source, fromJira: '"external"' });
		await expect(saveMappingRecord(h.plugin, draft.expected, draft.originalName, draft.record)).rejects.toThrow('mapping-settings-conflict');
		expect(readMappingRecords(h.plugin)[0].fromJira).toBe('"external"');
	});
	it('does not silently replace another name after a copied draft is renamed', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, source);
		const draft = copyBuiltinMapping(source, 'new_summary', readMappingRecords(h.plugin), mappingSettingsSnapshot(h.settings.fieldMapping));
		draft.record.fieldName = 'summary';
		await expect(saveMappingRecord(h.plugin, draft.expected, draft.originalName, draft.record)).rejects.toThrow('mapping-duplicate');
	});
});
