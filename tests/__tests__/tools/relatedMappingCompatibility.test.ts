import { describe, expect, it, vi } from 'vitest';
import {
	safeStringToFunction,
	mappingFunctionIdentity,
	transform_string_to_functions_mappings,
} from '../../../src/tools/convertFunctionString';
import { normalizeMappingSource } from '../../../src/tools/mappingSource';
import { moveHarness } from '../kanban/moveFixtures';
import { kanbanMappingSignature, pullContractInput } from '../../../src/tools/mappingContract';
import { applyJiraDataToLocal, localToJiraFields } from '../../../src/tools/mapObsidianJiraFields';
import { Notice } from 'obsidian';

const related = {
	schemaVersion: 1,
	sources: [{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } }],
};
vi.mock('obsidian', async (original) => ({
	...(await original<typeof import('obsidian')>()),
	requestUrl: vi.fn(),
	Notice: vi.fn(),
}));

describe('compiler', () => {
	it('keeps converter exceptions and authored code out of notices and diagnostics', async () => {
		const logs = [vi.spyOn(console, 'debug'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')];
		try {
			const rows = await transform_string_to_functions_mappings(
				{
					summary: {
						fromJira: 'throw new Error("private-input"); return null;',
						toJira: 'throw new Error("private-input"); return null;',
					},
				},
				false,
			);
			vi.mocked(Notice).mockClear();
			applyJiraDataToLocal({ summary: 'old' }, { fields: { summary: 'new' } } as never, rows);
			localToJiraFields({ summary: 'private-input' }, rows);
			expect(Notice).toHaveBeenCalledTimes(2);
			expect(JSON.stringify([vi.mocked(Notice).mock.calls, ...logs.map((log) => log.mock.calls)])).not.toContain(
				'private-input',
			);
		} finally {
			logs.forEach((log) => log.mockRestore());
		}
	});
	it('retains an opted-in row with an invalid expression instead of exposing a same-name builtin', async () => {
		const rows = await transform_string_to_functions_mappings(
			{
				summary: { fromJira: '}', toJira: 'value', related },
			},
			false,
		);
		expect(rows.summary).toBeDefined();
		expect(() => rows.summary.fromJira({} as never)).toThrow('invalid-config');
		expect(rows.summary.toJira('outgoing')).toBe('outgoing');
	});
	it('keeps legacy parameters/identity and opts in only From Jira', async () => {
		const source = 'arguments.length';
		const legacy = await safeStringToFunction(source, 'fromJira', false);
		const extended = await safeStringToFunction(source, 'fromJira', false, true);
		expect(legacy?.({}, '2', {})).toBe(4);
		expect(extended?.({}, '2', {}, { one: () => null })).toBe(5);
		expect(mappingFunctionIdentity(legacy!)).not.toBe(mappingFunctionIdentity(extended!));
		expect(normalizeMappingSource('related.one("source")', 'fromJira', true).parameters).toEqual([
			'issue',
			'api_version',
			'data_source',
			'related',
		]);
		expect(normalizeMappingSource('value', 'toJira', true).parameters).toEqual([
			'value',
			'api_version',
			'data_source',
		]);
	});
	it('compiles without execution and leaves To Jira unchanged', async () => {
		const rows = await transform_string_to_functions_mappings(
			{
				spec_url: {
					fromJira: 'if (true) throw new Error("never execute at load"); return null;',
					toJira: 'value',
					related,
				},
			},
			false,
		);
		expect(rows.spec_url.relatedState?.state).toBe('ready');
		expect(rows.spec_url.toJira('text')).toBe('text');
		const fn = await safeStringToFunction('related.one("source").key', 'fromJira', false, true);
		expect(fn?.({}, '2', {}, { one: () => ({ key: 'ANA-201' }) })).toBe('ANA-201');
	});
	it('retains malformed/future rows to prevent builtin fallback', async () => {
		const raw = { schemaVersion: 99 };
		const rows = await transform_string_to_functions_mappings(
			{
				summary: { fromJira: 'issue.fields.summary', toJira: 'value', related: raw },
			},
			false,
		);
		expect(rows.summary.relatedState?.state).toBe('unavailable');
		expect(() => rows.summary.fromJira({} as never)).toThrow('invalid-config');
		expect(rows.summary.toJira('ordinary outgoing')).toBe('ordinary outgoing');
	});
});

describe('fingerprint', () => {
	it('keeps legacy exact while including related metadata and policy conditionally', async () => {
		const h = moveHarness();
		try {
			const original = kanbanMappingSignature(h.plugin, ['summary'], '2');
			const contract = pullContractInput(h.plugin, 'key', 'status');
			const raw = { fromJira: 'issue.fields.summary', toJira: 'value' };
			h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
				{ summary: raw },
				false,
			);
			const legacy = kanbanMappingSignature(h.plugin, ['summary'], '2');
			h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
				{ summary: { ...raw, related } },
				false,
			);
			expect(kanbanMappingSignature(h.plugin, ['summary'], '2')).not.toBe(legacy);
			expect(pullContractInput(h.plugin, 'key', 'status')).not.toBe(contract);
			h.settings.fieldMapping.fieldMappings = {};
			expect(kanbanMappingSignature(h.plugin, ['summary'], '2')).toBe(original);
			expect(pullContractInput(h.plugin, 'key', 'status')).toBe(contract);
		} finally {
			h.dispose();
		}
	});
});
