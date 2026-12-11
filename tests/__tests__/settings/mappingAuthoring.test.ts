import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mappingCompletionIndex, mappingCompletionMatches, mergeMappingCompletionIndexes } from '../../../src/settings/mappings/completions';

describe('mapping completion index', () => {
	it('discloses only namespaces whose depth or node budget was exceeded', () => {
		const deep: Record<string, unknown> = {};
		let next = deep;
		for (let i = 0; i < 40; i++) next = next.child = {} as Record<string, unknown>;
		const issue = mappingCompletionIndex(deep);
		const value = mappingCompletionIndex(deep, 'value');
		const source = mappingCompletionIndex(Object.fromEntries(Array.from({ length: 50001 }, (_, i) => [`k${i}`, i])), 'data_source');
		expect(issue.partialRoots).toEqual(['issue']);
		expect(value.partialRoots).toEqual(['value']);
		expect(source.partialRoots).toEqual(['data_source']);
		expect(source.options).toHaveLength(50000);
		const merged = mergeMappingCompletionIndexes(issue, source, value, source);
		expect(merged.partial).toBe(true);
		expect(merged.partialRoots).toEqual(['issue', 'data_source', 'value']);
	});

	it('does not confuse the visible-option cap with an incomplete index', () => {
		const index = mappingCompletionIndex(Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`k${i}`, i])));
		expect(mappingCompletionMatches(index, 'issue.')).toHaveLength(100);
		expect(index.partial).toBe(false);
		expect(index.partialRoots).toEqual([]);
	});
	it('indexes nested JSON with safe insertion, types and bounded examples', () => {
		const index = mappingCompletionIndex({
			fields: { summary: 'hello', 'odd key': false, 'x-y': [{ value: 0 }], nullable: null },
		});
		expect(index.partial).toBe(false);
		expect(index.options).toContainEqual(
			expect.objectContaining({
				label: 'issue.fields["odd key"]',
				detail: 'boolean · false',
				displayLabel: 'issue.fields["odd key"] · boolean · false',
			}),
		);
		expect(index.options).toContainEqual(
			expect.objectContaining({ label: 'issue.fields["x-y"][0].value', detail: 'number · 0' }),
		);
		expect(mappingCompletionMatches(index, 'issue.fields.')).toContainEqual(
			expect.objectContaining({ label: 'issue.fields.nullable' }),
		);
	});

	it('never invokes getters and bounds index depth, size and displayed matches', () => {
		const sample = Object.defineProperty(
			{ fields: Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`k${i}`, i])) },
			'trap',
			{
				enumerable: true,
				get() {
					throw new Error('must not execute');
				},
			},
		);
		const index = mappingCompletionIndex(sample);
		expect(index.options.some((option) => option.label === 'issue.trap')).toBe(false);
		expect(mappingCompletionMatches(index, 'issue.fields.')).toHaveLength(100);
		const deep: Record<string, unknown> = {};
		let next = deep;
		for (let i = 0; i < 40; i++) next = next.child = {} as Record<string, unknown>;
		expect(mappingCompletionIndex(deep).partial).toBe(true);
	});

	it('continues exact accepted paths through objects/arrays and stops at leaves without sibling-prefix loops', () => {
		const index = mappingCompletionIndex({
			fields: { item: { 'odd key': [{ value: 0 }] }, itemOther: 'sibling' },
		});
		expect(mappingCompletionMatches(index, 'issue.fields.item').map((option) => option.label)).toEqual([
			'issue.fields.item["odd key"]',
		]);
		expect(mappingCompletionMatches(index, 'issue.fields.item["odd key"]').map((option) => option.label)).toEqual([
			'issue.fields.item["odd key"][0]',
		]);
		expect(
			mappingCompletionMatches(index, 'issue.fields.item["odd key"][0]').map((option) => option.label),
		).toEqual(['issue.fields.item["odd key"][0].value']);
		expect(mappingCompletionMatches(index, 'issue.fields.item["odd key"][0].value')).toEqual([]);
		expect(
			mappingCompletionMatches(index, 'issue.fields.it').some(
				(option) => option.label === 'issue.fields.itemOther',
			),
		).toBe(true);
	});

	it('keeps direct siblings reachable when another branch exceeds the display budget', () => {
		const wide = mappingCompletionIndex({
			fields: { huge: Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`k${i}`, i])), later: 0 },
		});
		expect(mappingCompletionMatches(wide, 'issue.fields').map((option) => option.label)).toEqual([
			'issue.fields.huge',
			'issue.fields.later',
		]);
	});

	it('routes one-record UI through the guarded persistence owner, not the legacy renderer', () => {
		const component = readFileSync('src/settings/components/FieldMappingsComponent.ts', 'utf8');
		expect(component).toContain('MappingAuthoringModal');
		expect(component).not.toContain('saveFieldMappings');
		expect(component).not.toContain('transform_string_to_functions_mappings');
		expect(component).not.toContain('FieldMappingItem');
		expect(component).toContain("list.setAttribute('role', 'region')");
		expect(component).toContain("button.buttonEl.dataset.mapping = 'edit'");
		expect(component).toContain("button.buttonEl.dataset.mapping = 'remove'");
		expect(component).not.toContain('.addExtraButton(');
		const modal = readFileSync('src/settings/mappings/MappingAuthoringModal.ts', 'utf8');
		expect(modal).toContain('inspectorLayout');
		expect(modal).toContain('saveMappingRecord');
		expect(modal).toContain('drawSelection({ cursorBlinkRate: 0 })');
		expect(modal).not.toContain('safeStringToFunction');
		expect(modal).not.toMatch(/\.saveSettings\(|\.saveData\(/);
	});
});
