import { describe, expect, it } from 'vitest';
import { createRelatedEvaluation, RelatedMappingFailure } from '../../../src/tools/relatedMappingContext';
import type { RelatedSnapshotV1 } from '../../../src/interfaces/relatedIssueMapping';
import type { JiraIssue } from '../../../src/interfaces';
const issue = (key: string) => ({ key, fields: { summary: key } }) as JiraIssue;
const snapshot = (issues: JiraIssue[] = []): RelatedSnapshotV1 => ({
	schemaVersion: 1,
	policyRevision: 'related-read-v1',
	sources: {
		source: { state: 'ready', issues, relationsByKey: {} },
		unused: { state: 'failed', reason: 'auth-failed' },
	},
});
describe('related synchronous context', () => {
	it('uses the sole configured source for unnamed calls, regardless of its persisted name', () => {
		const raw = snapshot();
		raw.sources = { customName: { state: 'ready', issues: [issue('SRC-1')], relationsByKey: {} } };
		const evaluation = createRelatedEvaluation(raw);
		expect(evaluation.context.one()?.key).toBe('SRC-1');
		const all = evaluation.context.all();
		all[0].fields.summary = 'changed';
		expect(evaluation.context.all(undefined)[0].fields.summary).toBe('SRC-1');
		expect(evaluation.context.one('customName')?.key).toBe('SRC-1');
		expect(evaluation.trace()).toEqual({
			consumedAliases: ['customName'],
			consideredKeys: ['SRC-1'],
			selectedKeys: ['SRC-1'],
		});
		evaluation.assertComplete();
	});
	it('supports unnamed predicates and retains empty/ambiguous issue semantics', () => {
		const raw = snapshot();
		raw.sources = { only: { state: 'ready', issues: [issue('SRC-1'), issue('SRC-2')], relationsByKey: {} } };
		const evaluation = createRelatedEvaluation(raw);
		expect(evaluation.context.one((row) => row.key === 'SRC-2')?.key).toBe('SRC-2');
		expect(evaluation.context.one(undefined, (row) => row.key === 'SRC-1')?.key).toBe('SRC-1');
		expect(evaluation.context.one(() => false)).toBeUndefined();
		expect(() => evaluation.context.one()).toThrow('ambiguous-selection');
		raw.sources.only = { state: 'ready', issues: [], relationsByKey: {} };
		const empty = createRelatedEvaluation(raw);
		expect(empty.context.one()).toBeUndefined();
		expect(empty.context.all()).toEqual([]);
		empty.assertComplete();
	});
	it('never picks a first source, even if another source is empty or failed', () => {
		for (const method of ['one', 'all'] as const) {
			const evaluation = createRelatedEvaluation(snapshot([issue('SRC-1')]));
			expect(() => evaluation.context[method]()).toThrow('ambiguous-source');
			expect(evaluation.trace()).toEqual({
				consumedAliases: [],
				consideredKeys: [],
				selectedKeys: [],
				failure: 'ambiguous-source',
			});
			expect(() => evaluation.assertComplete()).toThrow('ambiguous-source');
		}
	});
	it('does not turn a missing or failed sole source into an empty collection', () => {
		for (const method of ['one', 'all'] as const) {
			const raw = snapshot();
			raw.sources = {};
			const missing = createRelatedEvaluation(raw);
			expect(() => missing.context[method]()).toThrow('source-unavailable');
			expect(() => missing.assertComplete()).toThrow('source-unavailable');
			raw.sources = { only: { state: 'failed', reason: 'auth-failed' } };
			const failed = createRelatedEvaluation(raw);
			expect(() => failed.context[method]()).toThrow('auth-failed');
			expect(failed.trace().consumedAliases).toEqual(['only']);
			expect(() => failed.assertComplete()).toThrow('auth-failed');
		}
	});
	it('distinguishes confirmed empty, singleton and ambiguous selection', () => {
		expect(createRelatedEvaluation(snapshot()).context.one('source')).toBeUndefined();
		const evaluation = createRelatedEvaluation(snapshot([issue('ANA-1'), issue('ANA-2')]));
		expect(evaluation.context.one('source', (i) => i.key === 'ANA-1')?.key).toBe('ANA-1');
		expect(evaluation.context.one('source', () => false)).toBeUndefined();
		expect(() => evaluation.context.one('source')).toThrow(RelatedMappingFailure);
		expect(evaluation.trace().failure).toBe('ambiguous-selection');
		expect(() => evaluation.assertComplete()).toThrow('ambiguous-selection');
	});
	it('latches consumed source failures and unknown aliases even when caught', () => {
		for (const [alias, code] of [
			['unused', 'auth-failed'],
			['absent', 'unknown-alias'],
			['__proto__', 'unknown-alias'],
		]) {
			const evaluation = createRelatedEvaluation(snapshot());
			try {
				evaluation.context.all(alias);
			} catch {
				/* trusted expression catches */
			}
			expect(evaluation.trace().failure).toBe(code);
			expect(() => evaluation.assertComplete()).toThrow(code);
		}
	});
	it('does not consume an unused failed source; records selected keys without mutating snapshot', () => {
		const raw = snapshot([issue('ANA-1')]);
		const evaluation = createRelatedEvaluation(raw);
		const one = evaluation.context.one('source')!;
		one.fields.summary = 'changed';
		expect(raw.sources.source).toMatchObject({ issues: [{ fields: { summary: 'ANA-1' } }] });
		expect(evaluation.context.one('source')?.fields.summary).toBe('ANA-1');
		expect(evaluation.trace()).toEqual({
			consumedAliases: ['source'],
			consideredKeys: ['ANA-1'],
			selectedKeys: ['ANA-1'],
		});
		expect(() => evaluation.assertComplete()).not.toThrow();
	});
	it('preserves discovery ambiguity instead of reporting selection ambiguity', () => {
		const raw = snapshot();
		raw.sources.source = { state: 'failed', reason: 'ambiguous-type' };
		const evaluation = createRelatedEvaluation(raw);
		expect(() => evaluation.context.one('source')).toThrow('ambiguous-type');
	});
});
