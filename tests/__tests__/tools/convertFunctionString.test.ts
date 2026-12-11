import { describe, it, expect, vi } from 'vitest';
import {
	validateFunctionString,
	normalizeMappingSource,
	validateMappingSyntax,
	safeStringToFunction,
	mappingFunctionIdentity,
	jiraFunctionToString,
} from '../../../src/tools/convertFunctionString';

describe('validateFunctionString', () => {
	it('accepts empty string', async () => {
		const result = await validateFunctionString('');
		expect(result.isValid).toBe(true);
	});

	it('accepts whitespace-only string', async () => {
		const result = await validateFunctionString('   ');
		expect(result.isValid).toBe(true);
	});

	it('rejects document reference', async () => {
		const result = await validateFunctionString('document.title');
		expect(result.isValid).toBe(false);
		expect(result.errorMessage).toContain('document');
	});

	it('rejects window reference', async () => {
		const result = await validateFunctionString('window.location');
		expect(result.isValid).toBe(false);
		expect(result.errorMessage).toContain('window');
	});

	it('rejects eval reference', async () => {
		const result = await validateFunctionString('eval("1+1")');
		expect(result.isValid).toBe(false);
		expect(result.errorMessage).toContain('eval');
	});

	it('rejects Function reference', async () => {
		const result = await validateFunctionString('Function("return 1")');
		expect(result.isValid).toBe(false);
		expect(result.errorMessage).toContain('Function');
	});

	it('rejects fetch reference', async () => {
		const result = await validateFunctionString('fetch("/api")');
		expect(result.isValid).toBe(false);
		expect(result.errorMessage).toContain('fetch');
	});

	it('accepts simple property access', async () => {
		const result = await validateFunctionString('issue.fields.summary', ['issue']);
		expect(result.isValid).toBe(true);
	});

	it('accepts simple expressions', async () => {
		const result = await validateFunctionString('value + "!"', ['value']);
		expect(result.isValid).toBe(true);
	});

	it('accepts arrow function syntax', async () => {
		const result = await validateFunctionString('(issue, api_version) => issue.fields.summary', [
			'issue',
			'api_version',
		]);
		expect(result.isValid).toBe(true);
	});
});

describe('pure authored mapping source normalization', () => {
	it.each([
		['value + "!"', 'return value + "!";'],
		['(value, api_version) => value', 'return value;'],
		['(issue) => { return issue.fields.summary; }', '{ return issue.fields.summary; }'],
		['if(value) return value; return null;', 'if(value) return value; return null;'],
		['', 'return null;'],
	])('retains the existing body semantics for %s', (source, body) => {
		expect(normalizeMappingSource(source, 'toJira')).toMatchObject({
			source,
			body,
			parameters: ['value', 'api_version', 'data_source'],
		});
	});

	it('performs syntax checks without Function construction, getters or execution', () => {
		const construct = vi.spyOn(globalThis, 'Function').mockImplementation(() => {
			throw new Error('host execution');
		});
		try {
			for (const source of [
				'globalThis.__mapping_side_effect = 1',
				'while(true){}',
				'(issue) => { throw new Error("private-source"); return null; }',
				'(issue) => issue.fields.summary',
				'return issue.fields.summary;',
				'({get x(){throw new Error("getter")}})',
			]) {
				expect(validateMappingSyntax(source, 'fromJira')).toEqual({ isValid: true });
			}
			expect(construct).not.toHaveBeenCalled();
			expect((globalThis as Record<string, unknown>).__mapping_side_effect).toBeUndefined();
		} finally {
			construct.mockRestore();
		}
	});

	it('reports bounded syntax failure without echoing private source', () => {
		const result = validateMappingSyntax('(issue) => { private_source', 'fromJira');
		expect(result.isValid).toBe(false);
		expect(result.errorMessage).toBe('invalid-mapping-syntax');
	});

	it.each([
		['value + "!"', 'toJira', ['hello'], 'hello!'],
		['(issue) => issue.fields.summary', 'fromJira', [{ fields: { summary: 'hello' } }], 'hello'],
		['if(value) return value + "!"; return null;', 'toJira', ['hello'], 'hello!'],
		['', 'toJira', ['hello'], null],
	] as const)(
		'retains trusted compilation and exact authored identity for %s',
		async (source, direction, args, expected) => {
			const fn = await safeStringToFunction(source, direction, false);
			expect(fn!(...args)).toBe(expected);
			expect(jiraFunctionToString(fn!, direction === 'fromJira')).toBe(source.trim() ? source : '');
			expect(mappingFunctionIdentity(fn!)).toBe(JSON.stringify(['compiled-mapping-v2', direction, source]));
		},
	);
});
