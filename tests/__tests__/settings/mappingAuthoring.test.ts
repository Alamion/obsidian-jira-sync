import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	mappingCompletionIndex,
	mappingCompletionMatches,
	mergeMappingCompletionIndexes,
} from '../../../src/settings/mappings/completions';
import { RelatedSourcesEditor } from '../../../src/settings/mappings/RelatedSourcesEditor';
import type { MappingRecord } from '../../../src/settings/mappings/mappingRecords';

vi.mock('obsidian', async (original) => {
	const base = await original<typeof import('obsidian')>();
	class Setting extends base.Setting {
		addButton(callback: (button: InstanceType<typeof base.ButtonComponent>) => void) {
			callback(new base.ButtonComponent(this.controlEl));
			return this;
		}
		addToggle(callback: (value: unknown) => void) {
			const input = document.createElement('input');
			input.type = 'checkbox';
			this.controlEl.append(input);
			const control = {
				toggleEl: input,
				setValue(value: boolean) {
					input.checked = value;
					return control;
				},
				onChange(fn: (value: boolean) => void) {
					input.addEventListener('change', () => fn(input.checked));
					return control;
				},
			};
			callback(control);
			return this;
		}
		addText(callback: (value: unknown) => void) {
			const input = document.createElement('input');
			this.controlEl.append(input);
			const control = {
				inputEl: input,
				setValue(value: string) {
					input.value = value;
					return control;
				},
				onChange(fn: (value: string) => void) {
					input.addEventListener('input', () => fn(input.value));
					return control;
				},
			};
			callback(control);
			return this;
		}
		addDropdown(callback: (value: unknown) => void) {
			const input = document.createElement('select');
			this.controlEl.append(input);
			const control = {
				selectEl: input,
				addOption(key: string, label: string) {
					const option = document.createElement('option');
					option.value = key;
					option.textContent = label;
					input.append(option);
					return control;
				},
				setValue(value: string) {
					input.value = value;
					return control;
				},
				onChange(fn: (value: string) => void) {
					input.addEventListener('change', () => fn(input.value));
					return control;
				},
			};
			callback(control);
			return this;
		}
	}
	return { ...base, Setting };
});

describe('related source native control composition', () => {
	const makeHost = (tag = 'div') => {
		const host = document.createElement(tag);
		return Object.assign(host, {
			empty() {
				host.replaceChildren();
			},
			setText(text: string) {
				host.textContent = text;
				return host;
			},
			createEl(tag: string, options: { cls?: string; text?: string } = {}) {
				const child = makeHost(tag);
				child.className = options.cls ?? '';
				child.textContent = options.text ?? '';
				host.append(child);
				return child;
			},
			createDiv(cls: string) {
				return host.createEl('div', { cls });
			},
		});
	};
	it('adds/removes up to four sources, edits kinds/aliases and repairs invalid drafts without rewriting code', () => {
		const host = makeHost();
		const record: MappingRecord = {
			fieldName: 'value',
			jiraFieldName: '',
			fromJira: 'related.one()?.key',
			toJira: 'null',
		};
		new RelatedSourcesEditor(host, record, (key, params) => params?.expression ?? key, vi.fn());
		const toggle = host.querySelector<HTMLInputElement>('[data-mapping="related-enabled"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		for (let i = 0; i < 3; i++) host.querySelector<HTMLButtonElement>('[data-mapping="related-add"]')!.click();
		expect(host.querySelectorAll('[data-related-index]')).toHaveLength(4);
		expect(host.querySelector<HTMLButtonElement>('[data-mapping="related-add"]')!.disabled).toBe(true);
		const alias = host.querySelector<HTMLInputElement>('[data-mapping="related-alias"]')!;
		alias.value = 'bad alias';
		alias.dispatchEvent(new Event('input'));
		const kind = host.querySelector<HTMLSelectElement>('[data-mapping="related-kind"]')!;
		kind.value = 'parent';
		kind.dispatchEvent(new Event('change'));
		expect(host.querySelectorAll('[data-related-index]')).toHaveLength(4);
		const repaired = host.querySelector<HTMLInputElement>('[data-mapping="related-alias"]')!;
		repaired.value = 'upstream';
		repaired.dispatchEvent(new Event('input'));
		expect(host.querySelector('[data-mapping="related-one-help"]')!.textContent).toContain(
			'related.one("upstream")',
		);
		for (let i = 0; i < 3; i++) host.querySelector<HTMLButtonElement>('[data-mapping="related-remove"]')!.click();
		expect(host.querySelector('[data-mapping="related-alias"]')).toBeNull();
		expect(record.fromJira).toBe('related.one()?.key');
	});
	it('keeps edits in a draft and explicitly removes only metadata on disable', () => {
		const host = makeHost(),
			changed = vi.fn();
		const record: MappingRecord = {
			fieldName: 'spec_url',
			jiraFieldName: '',
			fromJira: 'related.one("source")?.key',
			toJira: 'null',
		};
		new RelatedSourcesEditor(host, record, (key) => key, changed);
		const toggle = host.querySelector<HTMLInputElement>('[data-mapping="related-enabled"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		expect(host.querySelector('[data-mapping="related-alias"]')).toBeNull();
		expect(record.related).toMatchObject({ sources: [{ alias: 'source' }] });
		expect(host.querySelector('[data-mapping="related-one-help"]')).not.toBeNull();
		expect(host.querySelector('[data-mapping="related-all-help"]')).not.toBeNull();
		const type = host.querySelector<HTMLInputElement>('[data-mapping="related-type"]')!;
		type.value = '';
		type.dispatchEvent(new Event('input'));
		expect(record.related).toMatchObject({ sources: [{ alias: 'source', selector: { typeName: '' } }] });
		const disable = host.querySelector<HTMLInputElement>('[data-mapping="related-enabled"]')!;
		disable.checked = false;
		disable.dispatchEvent(new Event('change'));
		expect(record).not.toHaveProperty('related');
		expect(record.fromJira).toBe('related.one("source")?.key');
		expect(changed).toHaveBeenCalledTimes(3);
	});
	it('preserves a user-defined alias and expression when reopening an existing draft', () => {
		const host = makeHost(),
			changed = vi.fn();
		const related = {
			schemaVersion: 1,
			sources: [{ alias: 'customSource', selector: { kind: 'link', typeName: 'Relates', direction: 'inward' } }],
		};
		const record: MappingRecord = {
			fieldName: 'value',
			jiraFieldName: '',
			fromJira: 'related.one("customSource")?.key',
			toJira: 'null',
			related,
		};
		new RelatedSourcesEditor(host, record, (key) => key, changed);
		expect(host.querySelector('[data-mapping="related-alias"]')).toBeNull();
		expect(record.related).toBe(related);
		expect(record.fromJira).toBe('related.one("customSource")?.key');
		expect(changed).not.toHaveBeenCalled();
	});
	it('shows unnamed access while preserving custom names and validating selector edits', () => {
		const host = makeHost();
		const record: MappingRecord = {
			fieldName: 'value',
			jiraFieldName: '',
			fromJira: 'related.one("customSource")?.fields.summary',
			toJira: 'null',
			related: {
				schemaVersion: 1,
				sources: [
					{ alias: 'customSource', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } },
				],
			},
		};
		new RelatedSourcesEditor(host, record, (key, params) => params?.expression ?? key, vi.fn());
		const one = host.querySelector('[data-mapping="related-one-help"]')!;
		const all = host.querySelector('[data-mapping="related-all-help"]')!;
		expect(one.textContent).toContain('related.one()?.fields.summary');
		expect(all.textContent).toContain('related.all().map(item => item.key)');
		expect(record.fromJira).toBe('related.one("customSource")?.fields.summary');
		const type = host.querySelector<HTMLInputElement>('[data-mapping="related-type"]')!;
		type.value = '';
		type.dispatchEvent(new Event('input'));
		expect(one.textContent).toContain('mapping-invalid-related');
		expect(all.textContent).toContain('mapping-invalid-related');
		type.value = 'Relates';
		type.dispatchEvent(new Event('input'));
		expect(one.textContent).toContain('related.one()?.fields.summary');
		expect(record.related).toMatchObject({ sources: [{ alias: 'customSource' }] });
	});
	it('does not silently normalize unsupported metadata', () => {
		const host = makeHost(),
			raw = { schemaVersion: 99, extra: true };
		const record: MappingRecord = {
			fieldName: 'spec_url',
			jiraFieldName: '',
			fromJira: 'null',
			toJira: 'null',
			related: raw,
		};
		new RelatedSourcesEditor(host, record, (key) => key, vi.fn());
		expect(record.related).toBe(raw);
		expect(host.textContent).toContain('mapping-invalid-related');
		expect(host.querySelector('[data-mapping="related-alias"]')).toBeNull();
	});
});

describe('mapping completion index', () => {
	it('discloses only namespaces whose depth or node budget was exceeded', () => {
		const deep: Record<string, unknown> = {};
		let next = deep;
		for (let i = 0; i < 40; i++) next = next.child = {} as Record<string, unknown>;
		const issue = mappingCompletionIndex(deep);
		const value = mappingCompletionIndex(deep, 'value');
		const source = mappingCompletionIndex(
			Object.fromEntries(Array.from({ length: 50001 }, (_, i) => [`k${i}`, i])),
			'data_source',
		);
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
