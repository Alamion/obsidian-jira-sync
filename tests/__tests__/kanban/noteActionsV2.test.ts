import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { parse } from 'yaml';
import { localNoteCopy, noteActionPath, sourceAllowsNotePath } from '../../../src/file_operations/kanbanNoteActions';

describe('V2 local note action safety', () => {
	it('strips default/configured identity and tracking without changing ordinary fields or the source', () => {
		const source =
			'---\nkey: DEMO-1\ncustomKey: DEMO-1\nparent: DEMO-2\nself: https://jira.test/1\nlink: https://jira.test/1\nopenLink: https://jira.test/1\nsummary: Keep me\nstatus: Done\n---\n\nText\n```timekeep\n{"entries":[{"name":"Running","startTime":"2026-11-17T10:00:00Z","endTime":null,"subEntries":null}]}\n```\n\n~~~simple-time-tracker\n{"entries":[]}\n~~~\n';
		const result = localNoteCopy(source, ['note.customKey', 'note.parent']);
		const fm = parse(/^---\n([\s\S]*?)\n---/.exec(result)![1]);
		expect(fm).toEqual({ summary: 'Keep me', status: 'Done' });
		expect(result).toContain('Text');
		expect(result).not.toMatch(/timekeep|simple-time-tracker|DEMO-|jira\.test/);
		expect(source).toContain('Running');
	});
	it('uses the supported Timekeep leaf/group format when stripping timers from a safe copy', () => {
		const leaf = {
			name: 'Work',
			startTime: '2026-11-29T10:00:00Z',
			endTime: '2026-11-29T11:00:00Z',
			subEntries: null,
		};
		const group = { name: 'Group', startTime: null, endTime: null, subEntries: [leaf] };
		for (const entries of [[leaf], [group], []]) {
			const source = 'Plain\n```timekeep\n' + JSON.stringify({ entries }) + '\n```\nAfter\n';
			expect(localNoteCopy(source, [])).toBe('Plain\nAfter\n');
		}
	});
	it('preserves CRLF terminators and a missing final newline when stripping timers', () => {
		expect(localNoteCopy('Text\r\n```timekeep\r\n{"entries":[]}\r\n```\r\nTail', [])).toBe('Text\r\nTail');
		expect(localNoteCopy('Text\n```timekeep\n{"entries":[]}\n```\nTail', [])).toBe('Text\nTail');
	});
	it('runs on runtimes without lookbehind support', () => {
		const source = readFileSync('src/file_operations/kanbanNoteActions.ts', 'utf8');
		expect(source).not.toMatch(/\(\?<[=!]/);
	});
	it('accepts plain notes and preserves unrelated code blocks', () => {
		expect(localNoteCopy('Hello\n```js\nconst value = 1;\n```\n', [])).toBe(
			'Hello\n```js\nconst value = 1;\n```\n',
		);
	});
	it.each([
		'---\nkey: A-1\nkey: A-2\n---\n',
		'---\nkey: [\n---\n',
		'---\n- key\n---\n',
		'```timekeep\n{"entries":[]}\n',
		'> ```timekeep\n> {"entries":[]}\n> ```\n',
		'````markdown\n```timekeep\n{"entries":[]}\n```\n````\n',
		'```timekeep\nnot json\n```\n',
		'```timekeep\n{"entries":[{"subEntries":"invalid"}]}\n```\n',
		'```timekeep\n{"entries":[{"name":"Reversed","startTime":"2026-11-29T11:00:00Z","endTime":"2026-11-29T10:00:00Z","subEntries":null}]}\n```\n',
		'`jira-sync-section-key`\nA-1',
		'`jira-sync-section-description`\nDescription',
		'---\nbase: &identity A-1\nkey: *identity\n---\n',
	])('refuses ambiguous protected content instead of cloning it: %s', (source) => {
		expect(() => localNoteCopy(source, [])).toThrow();
	});
	it('rejects computed/unsafe identity roles', () => {
		for (const role of ['formula.key', 'file.name', 'note.__proto__', 'note.'])
			expect(() => localNoteCopy('Plain', [role])).toThrow();
	});
	it('permits only provable source membership for the proposed markdown path', () => {
		const revision = (filter: unknown, viewFilter?: unknown) =>
			JSON.stringify([{ filters: filter }, { filters: viewFilter }]);
		expect(
			sourceAllowsNotePath(revision({ and: ['file.inFolder("Notes")', 'file.ext == "md"'] }), 'Notes/Copy.md'),
		).toBe(true);
		expect(sourceAllowsNotePath(revision('file.inFolder("Notes")'), 'Notes-other/Copy.md')).toBe(false);
		expect(
			sourceAllowsNotePath(revision('file.inFolder("Notes")', 'file.inFolder("Notes/Sub")'), 'Notes/Copy.md'),
		).toBe(false);
		for (const filter of [
			'status == "Done"',
			'formula.visible',
			{ or: ['file.inFolder("Notes")', 'key'] },
			{ and: [], not: 'key' },
		])
			expect(sourceAllowsNotePath(revision(filter), 'Notes/Copy.md')).toBe(false);
		expect(sourceAllowsNotePath('bad json', 'Notes/Copy.md')).toBe(false);
	});
	it('keeps operations in the same folder and rejects paths, hidden names and non-markdown extensions', () => {
		expect(noteActionPath('Notes/Original.md', 'New name')).toBe('Notes/New name.md');
		expect(noteActionPath('Original.md', 'Copy.md')).toBe('Copy.md');
		for (const name of ['', '../escape', 'a/b', 'a\\b', '.hidden', 'x.txt', 'a\nname', 'CON', 'name.'])
			expect(() => noteActionPath('Notes/Original.md', name)).toThrow();
	});
});
