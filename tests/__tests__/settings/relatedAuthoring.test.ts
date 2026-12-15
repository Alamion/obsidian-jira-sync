import { describe, expect, it, vi } from 'vitest';
import { sampleLinkTypeNames } from '../../../src/settings/mappings/RelatedSourcesEditor';
import { relatedInspectionValue, relatedSnapshotMatches } from '../../../src/settings/mappings/relatedInspection';
import type { RelatedSnapshotV1 } from '../../../src/interfaces/relatedIssueMapping';

describe('sources', () => {
	it('suggests only exact names from the current sample without invoking getters', () => {
		const getter = vi.fn();
		const links = [{ type: { name: 'Relates' } }, { type: { name: 'Blocks' } }, { type: { name: 'Relates' } }];
		Object.defineProperty(links, '3', { get: getter, enumerable: true });
		expect(sampleLinkTypeNames({ fields: { issuelinks: links } })).toEqual(['Blocks', 'Relates']);
		expect(getter).not.toHaveBeenCalled();
		expect(sampleLinkTypeNames({ fields: {} })).toEqual([]);
	});
});
describe('inspector', () => {
	it('selects exact main/source/snapshot values and does not silently fall back on missing data', () => {
		const main = { key: 'MAIN-1' };
		const snapshot: RelatedSnapshotV1 = {
			schemaVersion: 1,
			policyRevision: 'related-read-v1',
			sources: {
				empty: { state: 'ready', issues: [], relationsByKey: {} },
				failed: { state: 'failed', reason: 'http-failed' },
			},
		};
		expect(relatedInspectionValue('main', main, snapshot)).toBe(main);
		expect(relatedInspectionValue('related', main, snapshot)).toBe(snapshot);
		expect(relatedInspectionValue('source:failed', main, snapshot)).toEqual({
			state: 'failed',
			reason: 'http-failed',
		});
		expect(relatedInspectionValue('source:empty', main, snapshot)).toMatchObject({ issues: [] });
		expect(relatedInspectionValue('source:failed', main)).toBeUndefined();
		expect(relatedInspectionValue('source:removed', main, snapshot)).toBeUndefined();
		expect(relatedInspectionValue('source:__proto__', main, snapshot)).toBeUndefined();
		expect(relatedSnapshotMatches(snapshot, ['empty', 'failed'])).toBe(true);
		expect(relatedSnapshotMatches(snapshot, ['empty'])).toBe(false);
		expect(relatedSnapshotMatches(snapshot, ['missing', 'failed'])).toBe(false);
	});
});
