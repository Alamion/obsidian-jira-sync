import { describe, expect, it } from 'vitest';
import { connectionSuggester } from '../../../src/kanban/settings/connectionSuggestion';
import { highlightCardSearch } from '../../../src/kanban/searchHighlight';
import { reorderById } from '../../../src/kanban/settings/editorDrag';

describe('native board usability primitives', () => {
	it('suggests only a unique configured web base from whole URL property values without inferring from arbitrary prose', () => {
		const suggest = connectionSuggester([
			{ connectionId: 'a', jiraUrl: 'https://jira.example/jira' },
			{ connectionId: 'b', jiraUrl: 'https://other.example' },
		]);
		expect(suggest({ link: 'https://jira.example/jira/browse/ABC-1' }, 'ABC-1')).toBe('a');
		expect(suggest({ openLink: '[ABC-1](https://other.example/browse/ABC-1)' }, 'ABC-1')).toBe('b');
		expect(suggest({ self: 'https://jira.example/jira/rest/api/2/issue/12345' }, 'ABC-1')).toBe('a');
		expect(suggest({ link: 'https://jira.example.evil/jira/browse/ABC-1' }, 'ABC-1')).toBeUndefined();
		expect(suggest({ link: 'https://jira.example/jira2/browse/ABC-1' }, 'ABC-1')).toBeUndefined();
		expect(suggest({ link: 'https://jira.example/jira/browse/ABC-2' }, 'ABC-1')).toBeUndefined();
		expect(suggest({ jiraUrl: 'https://other.example/browse/ABC-1' }, 'ABC-1')).toBe('b');
		expect(suggest({ links: ['https://other.example/browse/ABC-1'] }, 'ABC-1')).toBe('b');
		expect(suggest({ description: 'See https://other.example/browse/ABC-1 for context' }, 'ABC-1')).toBeUndefined();
		expect(
			suggest(
				{
					link: 'https://jira.example/jira/browse/ABC-1',
					self: 'https://other.example/rest/api/3/issue/ABC-1',
				},
				'ABC-1',
			),
		).toBeUndefined();
		expect(
			connectionSuggester([
				{ connectionId: 'a', jiraUrl: 'https://jira.example' },
				{ connectionId: 'b', jiraUrl: 'https://jira.example' },
			])({ link: 'https://jira.example/browse/ABC-1' }, 'ABC-1'),
		).toBeUndefined();
	});
	it('highlights literal case-insensitive occurrences while preserving links, markup safety and nested-card isolation', () => {
		const card = document.createElement('div');
		card.innerHTML =
			'<div class="jira-kanban-summary">Ab[ Ab[</div><dl class="jira-kanban-fields"><a href="https://example.com">ab[</a></dl><div><div class="jira-kanban-summary">Ab[</div></div>';
		const link = card.querySelector('a');
		highlightCardSearch(card, 'ab[');
		expect(card.querySelectorAll('mark')).toHaveLength(3);
		expect(card.querySelector('a')).toBe(link);
		highlightCardSearch(card, 'ab[');
		expect(card.querySelectorAll('mark')).toHaveLength(3);
		highlightCardSearch(card, '');
		expect(card.querySelectorAll('mark')).toHaveLength(0);
		expect(link!.textContent).toBe('ab[');
	});
	it('reorders stable typed identities without changing members and rejects missing anchors', () => {
		const items = [{ id: '1' }, { id: '2' }, { id: '3' }],
			key = (item: { id: string }): string => item.id;
		reorderById(items, '1', null, key);
		expect(items.map(key)).toEqual(['2', '3', '1']);
		reorderById(items, '1', '2', key);
		expect(items.map(key)).toEqual(['1', '2', '3']);
		reorderById(items, '1', 'missing', key);
		expect(items.map(key)).toEqual(['1', '2', '3']);
	});
});
