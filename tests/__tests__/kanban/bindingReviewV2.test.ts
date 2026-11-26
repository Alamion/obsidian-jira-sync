import { describe, expect, it } from 'vitest';
import {
	bindingReviewRows,
	confirmReviewBinding,
	removeReviewBinding,
} from '../../../src/kanban/settings/bindingReview';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { fixture } from './cardFixtures';

describe('reviewed note-first Jira bindings', () => {
	it('never infers a binding from a key or a single account', () => {
		const h = fixture(),
			draft = emptyBoardConfigV2(),
			row = bindingReviewRows([h.card], [], ['a'])[0];
		expect(row.status).toBe('unbound');
		expect(draft.jira.connectionBindings).toEqual([]);
		confirmReviewBinding(draft, row, 'a', ['a']);
		expect(draft.jira.connectionBindings[0]).toEqual({
			path: h.card.filePath,
			fileCtime: h.card.fileCtime,
			issueKey: h.card.issueKey,
			connectionId: 'a',
		});
	});
	it('surfaces stale stamps, missing accounts and source-excluded bindings rather than discarding them', () => {
		const h = fixture(),
			bindings = [
				{
					path: h.card.filePath,
					fileCtime: h.card.fileCtime - 1,
					issueKey: h.card.issueKey,
					connectionId: 'a',
				},
				{ path: 'outside.md', fileCtime: 42, issueKey: 'OUT-1', connectionId: 'a' },
			];
		const rows = bindingReviewRows([h.card], bindings, []);
		expect(rows.map((row) => row.status)).toEqual(['review', 'outside']);
		expect(bindings).toHaveLength(2);
		const draft = emptyBoardConfigV2();
		draft.jira.connectionBindings = structuredClone(bindings);
		expect(() => confirmReviewBinding(draft, rows[1], 'a', ['a'])).toThrow('binding-unavailable');
		removeReviewBinding(draft, 'outside.md');
		expect(draft.jira.connectionBindings).toEqual([bindings[0]]);
	});
	it('rejects duplicate issue identities on one connection but permits the same key on another account', () => {
		const h = fixture(),
			other = { ...h.card, filePath: 'other.md' },
			draft = emptyBoardConfigV2();
		const rows = bindingReviewRows([h.card, other], [], ['a', 'b']);
		confirmReviewBinding(draft, rows[0], 'a', ['a', 'b']);
		expect(() => confirmReviewBinding(draft, rows[1], 'a', ['a', 'b'])).toThrow('binding-duplicate');
		confirmReviewBinding(draft, rows[1], 'b', ['a', 'b']);
		expect(
			bindingReviewRows([h.card, other], draft.jira.connectionBindings, ['a', 'b']).map((row) => row.status),
		).toEqual(['confirmed', 'confirmed']);
	});
});
