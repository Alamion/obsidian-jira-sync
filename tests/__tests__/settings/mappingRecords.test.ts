import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { getPropertyOwnership } from '../../../src/kanban/moves/propertyOwnership';
import { transform_string_to_functions_mappings } from '../../../src/tools/convertFunctionString';
import {
	mappingSettingsSnapshot,
	readMappingRecords,
	saveMappingRecord,
	type MappingRecord,
} from '../../../src/settings/mappings/mappingRecords';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((dispose) => dispose());
	vi.restoreAllMocks();
});
function fixture() {
	const h = moveHarness();
	owned.push(h.dispose);
	return h;
}
const row = (fieldName = 'review_field'): MappingRecord => ({
	fieldName,
	jiraFieldName: 'customfield_1',
	fromJira: 'issue.fields.summary',
	toJira: 'value',
});
describe('guarded single mapping persistence', () => {
	it('saves/reloads/renames related metadata, retains opaque neighbours and explicitly disables only selected metadata', async () => {
		const h = fixture();
		const related = {
			schemaVersion: 1,
			sources: [
				{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } },
				{ alias: 'incoming', selector: { kind: 'link', typeName: 'Blocks', direction: 'inward' } },
				{ alias: 'parent', selector: { kind: 'parent' } },
				{ alias: 'children', selector: { kind: 'subtasks' } },
			],
		};
		h.settings.fieldMapping.fieldMappingsStrings.future = {
			fromJira: 'null',
			toJira: 'null',
			related: { schemaVersion: 99 },
		};
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, {
			...row(),
			related,
		});
		expect(readMappingRecords(h.plugin).find((r) => r.fieldName === 'review_field')?.related).toEqual(related);
		expect(h.settings.fieldMapping.fieldMappings.review_field.relatedState?.state).toBe('ready');
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), 'review_field', {
			...row('renamed'),
			related,
		});
		expect(h.settings.fieldMapping.fieldMappingsStrings.renamed.related).toEqual(related);
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), 'renamed', row('renamed'));
		expect(h.settings.fieldMapping.fieldMappingsStrings.renamed).not.toHaveProperty('related');
		expect(h.settings.fieldMapping.fieldMappings.renamed).not.toHaveProperty('relatedState');
		expect(h.settings.fieldMapping.fieldMappingsStrings.future.related).toEqual({ schemaVersion: 99 });
	});
	it('reloads future related records as blocked without losing authored directions or neighbour order', async () => {
		const h = fixture();
		const future = { ...row('future'), related: { schemaVersion: 99, sources: [{ future: true }] } };
		h.settings.fieldMapping.fieldMappingsStrings.future = {
			fromJira: future.fromJira,
			toJira: future.toJira,
			jiraFieldName: future.jiraFieldName,
			related: future.related,
		};
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row('next'));
		expect(readMappingRecords(h.plugin)).toEqual([future, row('next')]);
		const reloaded = await transform_string_to_functions_mappings(
			h.settings.fieldMapping.fieldMappingsStrings,
			false,
		);
		expect(reloaded.future.relatedState?.state).toBe('unavailable');
		expect(() => reloaded.future.fromJira({} as never)).toThrow('invalid-config');
		expect(h.settings.fieldMapping.fieldMappingsStrings.future).toMatchObject({
			fromJira: future.fromJira,
			toJira: future.toJira,
			related: future.related,
		});
	});
	it('rejects invalid multi-source edits without changing stored names, expressions or neighbours', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row());
		const before = mappingSettingsSnapshot(h.settings.fieldMapping);
		await expect(
			saveMappingRecord(h.plugin, before, 'review_field', {
				...row(),
				related: {
					schemaVersion: 1,
					sources: [
						{ alias: 'duplicate', selector: { kind: 'parent' } },
						{ alias: 'duplicate', selector: { kind: 'subtasks' } },
					],
				},
			}),
		).rejects.toThrow();
		expect(mappingSettingsSnapshot(h.settings.fieldMapping)).toBe(before);
	});
	it('saves exact source without running it, preserves neighbours and unrelated settings, and reads back both directions', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row('neighbour'));
		const expected = mappingSettingsSnapshot(h.settings.fieldMapping);
		h.settings.global.templatePath = 'new-template.md';
		const fromJira = 'globalThis.__mappingSaveTrap=1; return 0;';
		await saveMappingRecord(h.plugin, expected, null, { ...row(), fromJira });
		expect((globalThis as Record<string, unknown>).__mappingSaveTrap).toBeUndefined();
		expect(readMappingRecords(h.plugin)).toEqual([row('neighbour'), { ...row(), fromJira }]);
		expect(h.settings.global.templatePath).toBe('new-template.md');
		expect(h.settings.fieldMapping.enableFieldValidation).toBe(true);
	});
	it('renames and deletes only the selected entry', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row('first'));
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row('second'));
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), 'first', row('renamed'));
		expect(readMappingRecords(h.plugin).map((record) => record.fieldName)).toEqual(['renamed', 'second']);
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), 'renamed', null);
		expect(readMappingRecords(h.plugin)).toEqual([row('second')]);
	});
	it('retains the applied snapshot on save failure and permits retry', async () => {
		const h = fixture(),
			expected = mappingSettingsSnapshot(h.settings.fieldMapping);
		h.failSave(() => true);
		await expect(saveMappingRecord(h.plugin, expected, null, row())).rejects.toThrow();
		expect(mappingSettingsSnapshot(h.settings.fieldMapping)).toBe(expected);
		h.failSave(undefined);
		await saveMappingRecord(h.plugin, expected, null, row());
		expect(readMappingRecords(h.plugin)).toEqual([row()]);
	});
	it('blocks duplicates, reserved names, invalid source and local-stage ownership', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row());
		for (const candidate of [row(), row('__proto__'), row(''), { ...row('new'), toJira: '(value) => {' }]) {
			await expect(
				saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, candidate),
			).rejects.toThrow();
		}
		await getPropertyOwnership(h.plugin).reserve('local_stage', { basePath: 'review.base', viewId: 'v' });
		await expect(
			saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row('local_stage')),
		).rejects.toThrow('property-mapping-conflict');
	});
	it('rechecks the snapshot inside the serialized settings callback', async () => {
		const h = fixture(),
			expected = mappingSettingsSnapshot(h.settings.fieldMapping);
		const save = vi.mocked(h.plugin.saveSettings).getMockImplementation()!;
		vi.spyOn(h.plugin, 'saveSettings').mockImplementation((update) =>
			save((settings) => {
				settings.fieldMapping.enableFieldValidation = false;
				return update!(settings);
			}),
		);
		await expect(saveMappingRecord(h.plugin, expected, null, row())).rejects.toThrow('mapping-settings-conflict');
		expect(h.settings.fieldMapping.fieldMappingsStrings).toEqual({});
		expect(h.settings.fieldMapping.enableFieldValidation).toBe(false);
	});
	it('rechecks ownership changed inside the serialized settings callback without publishing mappings', async () => {
		const h = fixture(),
			expected = mappingSettingsSnapshot(h.settings.fieldMapping);
		const save = vi.mocked(h.plugin.saveSettings).getMockImplementation()!;
		vi.spyOn(h.plugin, 'saveSettings').mockImplementation((update) =>
			save((settings) => {
				settings.localStageProperties = {
					schemaVersion: 1,
					properties: {
						'note.review_field': [{ basePath: 'external.base', viewId: 'external' }],
					},
				};
				return update!(settings);
			}),
		);
		await expect(saveMappingRecord(h.plugin, expected, null, row())).rejects.toThrow('property-mapping-conflict');
		expect(mappingSettingsSnapshot(h.settings.fieldMapping)).toBe(expected);
		expect(h.settings.localStageProperties).toMatchObject({
			properties: { 'note.review_field': expect.any(Array) },
		});
	});
	it('cancels a queued editor save at the serialized callback after disposal', async () => {
		const h = fixture(),
			expected = mappingSettingsSnapshot(h.settings.fieldMapping);
		const save = vi.mocked(h.plugin.saveSettings).getMockImplementation()!;
		let active = true;
		vi.spyOn(h.plugin, 'saveSettings').mockImplementation((update) =>
			save((settings) => {
				active = false;
				return update!(settings);
			}),
		);
		await expect(
			saveMappingRecord(h.plugin, expected, null, row(), () => {
				if (!active) throw new Error('mapping-session-closed');
			}),
		).rejects.toThrow('mapping-session-closed');
		expect(mappingSettingsSnapshot(h.settings.fieldMapping)).toBe(expected);
	});
	it('rechecks a closed editor after compilation and before commit', async () => {
		const h = fixture();
		let active = true;
		const saving = saveMappingRecord(
			h.plugin,
			mappingSettingsSnapshot(h.settings.fieldMapping),
			null,
			row(),
			() => {
				if (!active) throw new Error('closed');
			},
		);
		active = false;
		await expect(saving).rejects.toThrow('closed');
		expect(readMappingRecords(h.plugin)).toEqual([]);
	});
	it('preserves future mapping settings and row metadata and detects concurrent changes to them', async () => {
		const h = fixture();
		await saveMappingRecord(h.plugin, mappingSettingsSnapshot(h.settings.fieldMapping), null, row());
		const settings = h.settings.fieldMapping as typeof h.settings.fieldMapping & { future: unknown };
		settings.future = { keep: true };
		Object.assign(settings.fieldMappingsStrings.review_field, { futureRow: { keep: true } });
		const expected = mappingSettingsSnapshot(settings);
		await saveMappingRecord(h.plugin, expected, 'review_field', row('renamed'));
		expect((h.settings.fieldMapping as typeof settings).future).toEqual({ keep: true });
		expect(h.settings.fieldMapping.fieldMappingsStrings.renamed).toMatchObject({ futureRow: { keep: true } });
		const base = mappingSettingsSnapshot(h.settings.fieldMapping);
		(h.settings.fieldMapping as typeof settings).future = { changed: true };
		await expect(saveMappingRecord(h.plugin, base, 'renamed', null)).rejects.toThrow('mapping-settings-conflict');
	});
});
