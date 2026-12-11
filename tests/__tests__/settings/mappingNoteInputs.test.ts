import { describe, expect, it, vi } from 'vitest';
import { Vault } from 'obsidian';
import { MappingNoteInput, parseMappingNote } from '../../../src/settings/mappings/noteInputs';

describe('read-only mapping note inputs', () => {
	it('parses frontmatter and supported body markers from one text without merging namespaces', () => {
		const note = parseMappingNote(
			'---\nowner:\n  name: Ada\ncount: 0\nflag: false\nempty: null\n---\n`jira-sync-line-owner`Body owner\n',
		);
		expect(note.frontmatter).toEqual({ owner: { name: 'Ada' }, count: 0, flag: false, empty: null });
		expect(note.body).toEqual({ owner: 'Body owner' });
		expect(Object.isFrozen(note.frontmatter)).toBe(true);
	});

	it.each([
		'---\na: 1\na: 2\n---\n',
		'---\na: &a { x: 1 }\nb: *a\n---\n',
		'---\na: !!timestamp 2026-01-01\n---\n',
		'---\na: .nan\n---\n',
		'---\n? [a, b]\n: value\n---\n',
		'---\nunclosed: true\n',
	])('rejects unsupported/ambiguous YAML without exposing its contents: %s', (text) => {
		expect(() => parseMappingNote(text)).toThrow('note-input-invalid');
	});

	it('treats missing frontmatter as empty, supports CRLF and safe prototype-looking keys', () => {
		expect(parseMappingNote('plain body').frontmatter).toEqual({});
		const note = parseMappingNote('---\r\n"__proto__": { label: safe }\r\n---\r\n');
		expect(Object.hasOwn(note.frontmatter, '__proto__')).toBe(true);
		expect(note.frontmatter.__proto__).toEqual({ label: 'safe' });
	});

	it('reads only the selected file once, preserves its stamp and never writes', async () => {
		const vault = new Vault();
		vault.seedFile('selected.md', '---\nvalue: 7\n---\n');
		vault.seedFile('decoy.md', 'private decoy');
		const read = vi.spyOn(vault, 'read');
		const write = vi.spyOn(vault, 'process');
		const input = new MappingNoteInput(vault, () => {});
		await input.load('selected.md');
		expect(read).toHaveBeenCalledTimes(1);
		expect(read.mock.calls[0][0].path).toBe('selected.md');
		expect(write).not.toHaveBeenCalled();
		expect(input.state.snapshot?.data.frontmatter).toEqual({ value: 7 });
		expect(input.state.snapshot?.stamp.path).toBe('selected.md');
	});

	it('rejects stale reads and revalidates prepared authority before actual dispatch', async () => {
		const vault = new Vault(),
			file = vault.seedFile('selected.md', '---\na: 1\n---\n');
		let resolve!: (value: string) => void;
		vi.spyOn(vault, 'read').mockImplementation(
			() =>
				new Promise((r) => {
					resolve = r;
				}),
		);
		const input = new MappingNoteInput(vault, () => {});
		const reading = input.load(file.path);
		file.stat.mtime++;
		resolve('---\na: 1\n---\n');
		await reading;
		expect(input.state.status).toBe('stale');
		let current = true;
		const run = input.prepare(file.path, () => current);
		current = false;
		await run();
		expect(vault.read).toHaveBeenCalledTimes(1);
		expect(input.state.status).toBe('stale');
	});

	it('invalidates ready values on rename/delete/config change and ignores late replies after disposal', async () => {
		const vault = new Vault(),
			file = vault.seedFile('selected.md', '---\na: 1\n---\n');
		const input = new MappingNoteInput(vault, () => {});
		await input.load(file.path);
		await vault.rename(file, 'renamed.md');
		expect(input.state.status).toBe('stale');
		let current = true;
		await input.load(file.path, () => current);
		current = false;
		expect(input.state.status).toBe('stale');
		await input.load(file.path);
		await vault.delete(file);
		expect(input.state.status).toBe('stale');
		input.dispose();
		await input.load('missing.md');
		expect(input.state.snapshot).toBeUndefined();
	});
});
