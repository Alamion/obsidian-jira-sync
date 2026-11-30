import { describe, expect, it } from 'vitest';
import {
	bindingReviewRows,
	confirmReviewBinding,
	removeReviewBinding,
	acceptSuggestedReviewBindings,
	suggestedReviewBindings,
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
	it('accepts every eligible source row beyond one page, leaves existing/manual/unsuggested rows untouched and is idempotent', () => {
		const h = fixture(),
			draft = emptyBoardConfigV2();
		const cards = Array.from({ length: 14 }, (_, index) => {
			const file = h.app.vault.seedFile(`notes/${index}.md`, '', index + 100);
			return { ...h.card, file, filePath: file.path, fileCtime: file.stat.ctime, issueKey: `A-${index + 1}` };
		});
		const suggestions = new Map(cards.slice(0, 12).map((card) => [card.filePath, 'a']));
		confirmReviewBinding(
			draft,
			{ path: cards[0].filePath, issueKey: cards[0].issueKey, card: cards[0], status: 'unbound' },
			'b',
			['a', 'b'],
		);
		const existing = structuredClone(draft.jira.connectionBindings);
		const selected = new Map([[cards[1].filePath, 'b']]);
		expect(acceptSuggestedReviewBindings(draft, cards, ['a', 'b'], suggestions, selected)).toBe(10);
		expect(draft.jira.connectionBindings).toContainEqual(existing[0]);
		expect(draft.jira.connectionBindings.some((binding) => binding.path === cards[1].filePath)).toBe(false);
		expect(acceptSuggestedReviewBindings(draft, cards, ['a', 'b'], suggestions, selected)).toBe(0);
	});
	it('skips all competing proposals symmetrically, invalid accounts and stale file identities', () => {
		const h = fixture(),
			draft = emptyBoardConfigV2();
		const otherFile = h.app.vault.seedFile('other.md', '', 300);
		const other = { ...h.card, file: otherFile, filePath: otherFile.path, fileCtime: otherFile.stat.ctime };
		const suggestions = new Map([
			[h.card.filePath, 'a'],
			[other.filePath, 'a'],
		]);
		expect(acceptSuggestedReviewBindings(draft, [h.card, other], ['a'], suggestions)).toBe(0);
		expect(suggestedReviewBindings(draft, [h.card], ['a', 'a'], suggestions)).toEqual([]);
		expect(suggestedReviewBindings(draft, [{ ...h.card, fileCtime: -1 }], ['a'], suggestions)).toEqual([]);
		expect(draft.jira.connectionBindings).toEqual([]);
	});
});
