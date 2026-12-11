import { describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian';
import { readFileSync } from 'node:fs';
import {
	resolveNoteField,
	noteFieldValue,
	parseDataSource,
	parseManualValue,
	MappingTestInputs,
} from '../../../src/settings/mappings/MappingTestInputs';
import { mappingCompletionIndex, mergeMappingCompletionIndexes } from '../../../src/settings/mappings/completions';
import { localToJiraFields } from '../../../src/tools/mapObsidianJiraFields';
import { previewPolicy } from '../../../src/settings/mappings/preview/policy';

describe('explicit preview inputs', () => {
	it('distinguishes blocked note states and reloads a stale note without changing the selection', async () => {
		const app = new App();
		const file = app.vault.seedFile('selected.md', '---\nlabel: Local\n---\n');
		const input = new MappingTestInputs({
			app, vault: app.vault, templateDirectory: null, t: key => key,
			getFieldName: () => 'label', onDataSource: () => {}, onValue: () => {},
		});
		Object.assign(input, { mode: 'note', notePath: file.path });
		const blocked = (label: string) => expect(input.toJiraValue()).toEqual({ status: 'note-unavailable', label });
		blocked('note_empty');
		await input.note.load('missing.md');
		blocked('note_missing');
		await input.note.load(file.path);
		expect(input.toJiraValue()).toEqual({ status: 'ready', value: 'Local' });
		input.notifyVaultChange(file.path);
		blocked('note_stale');
		input.reloadNote();
		blocked('note_loading');
		await vi.waitFor(() => expect(input.toJiraValue()).toEqual({ status: 'ready', value: 'Local' }));
		vi.spyOn(app.vault, 'read').mockResolvedValue('---\na: 1\na: 2\n---\n');
		await input.note.load(file.path);
		blocked('note_invalid');
		vi.mocked(app.vault.read).mockResolvedValue('---\nother: value\n---\n');
		await input.note.load(file.path);
		blocked('frontmatter.label · note_field_missing');
		vi.mocked(app.vault.read).mockRejectedValue(new Error('private read error'));
		await input.note.load(file.path);
		blocked('note_error');
		input.dispose();
		vi.restoreAllMocks();
	});
	it('treats an empty data_source as the default object and accepts only own JSON objects', () => {
		expect(parseDataSource('')).toEqual({ status: 'empty', value: {} });
		expect(parseDataSource('  \n')).toEqual({ status: 'empty', value: {} });
		expect(parseDataSource('{"note": "MAP-1", "count": 0}')).toEqual({
			status: 'ready',
			value: { note: 'MAP-1', count: 0 },
		});
		for (const invalid of ['[]', '"text"', '0', 'null', 'true', '{"a":', 'function(){}', 'undefined'])
			expect(parseDataSource(invalid).status).toBe('invalid');
	});

	it('rejects data_source above the bounded preview input budget', () => {
		const oversized = `{"value": ${JSON.stringify('x'.repeat(previewPolicy.inputBytes))}}`;
		expect(parseDataSource(oversized).status).toBe('too-large');
	});

	it('reads selected frontmatter and body fields without merging namespaces', () => {
		const data = {
			frontmatter: { text: 'plain', json: '{"a": 1}', number: 7, nested: { deep: [0] } },
			body: { summary: 'Body value' },
		};
		expect(noteFieldValue(data, { namespace: 'frontmatter', name: 'text' })).toEqual({
			status: 'ready',
			value: 'plain',
			text: '"plain"',
		});
		expect(noteFieldValue(data, { namespace: 'frontmatter', name: 'json' })).toEqual({
			status: 'ready',
			value: '{"a": 1}',
			text: JSON.stringify('{"a": 1}'),
		});
		const numberValue = noteFieldValue(data, { namespace: 'frontmatter', name: 'number' });
		expect(numberValue.status === 'ready' && numberValue.value).toBe(7);
		const nestedValue = noteFieldValue(data, { namespace: 'frontmatter', name: 'nested' });
		expect(nestedValue.status === 'ready' && nestedValue.value).toEqual({ deep: [0] });
		const bodyValue = noteFieldValue(data, { namespace: 'body', name: 'summary' });
		expect(bodyValue.status === 'ready' && bodyValue.value).toBe('Body value');
		// A body value is never resolved against the frontmatter and vice versa.
		expect(noteFieldValue(data, { namespace: 'body', name: 'text' })).toEqual({ status: 'missing' });
		expect(noteFieldValue(data, { namespace: 'frontmatter', name: '__proto__' })).toEqual({ status: 'missing' });
	});

	it.each(['123', 'false', 'null', '{"a":1}', '"quoted"'])(
		'preserves note string %s exactly as the production To Jira mapping receives it',
		(raw) => {
			const frontmatter = { label: raw };
			const preview = resolveNoteField({ frontmatter, body: {} }, 'label');
			const sync = localToJiraFields(
				frontmatter,
				{ label: { toJira: (value: unknown) => ({ value, type: typeof value }), fromJira: () => null } },
				'3',
			);
			expect(preview.status).toBe('ready');
			if (preview.status !== 'ready') return;
			expect({ value: preview.value, type: typeof preview.value }).toEqual(sync.label);
		},
	);

	it('notifies value consumers when a delayed note read completes or becomes invalid/stale/empty', async () => {
		const app = new App();
		const file = app.vault.seedFile('selected.md', '---\nlabel: Local\n---\n');
		let resolve!: (text: string) => void;
		vi.spyOn(app.vault, 'read').mockImplementation(() => new Promise((done) => (resolve = done)));
		const states: string[] = [];
		const input = new MappingTestInputs({
			app,
			vault: app.vault,
			templateDirectory: null,
			t: (key) => key,
			getFieldName: () => 'label',
			onDataSource: () => {},
			onValue: () => states.push(input.note.state.status),
		});
		const reading = input.note.load(file.path);
		expect(states).toEqual(['loading']);
		resolve('---\nlabel: Local\n---\n');
		await reading;
		expect(states).toEqual(['loading', 'ready']);
		file.stat.mtime++;
		expect(input.note.state.status).toBe('stale');
		expect(states.at(-1)).toBe('stale');
		const invalid = input.note.load(file.path);
		resolve('---\na: 1\na: 2\n---\n');
		await invalid;
		expect(states.at(-1)).toBe('invalid');
		input.note.clear();
		expect(states.at(-1)).toBe('empty');
		input.dispose();
		const count = states.length;
		await input.note.load(file.path);
		expect(states).toHaveLength(count);
	});

	it('resolves the authored field name from note frontmatter like sync does', () => {
		const data = {
			frontmatter: { label: 'Front', onlyFront: 1 },
			body: { label: 'Body', onlyBody: 'B' },
		};
		expect(resolveNoteField(data, 'label')).toEqual({ status: 'ready', value: 'Front', text: '"Front"' });
		expect(resolveNoteField(data, 'onlyBody')).toEqual({ status: 'missing' });
		expect(resolveNoteField(data, '')).toEqual({ status: 'missing' });
	});

	it('keeps manual JSON parsing bounded and reports invalid input explicitly', () => {
		expect(parseManualValue('{"label": "Local"}')).toEqual({ status: 'ready', value: { label: 'Local' } });
		expect(parseManualValue('"text"')).toEqual({ status: 'ready', value: 'text' });
		expect(parseManualValue('{oops').status).toBe('invalid-json');
		expect(parseManualValue('x'.repeat(previewPolicy.inputBytes + 1)).status).toBe('unsupported-input');
	});

	it('offers both authored roots in From Jira completions without dropping bounds', () => {
		const merged = mergeMappingCompletionIndexes(
			mappingCompletionIndex({ fields: { summary: 'x' } }, 'issue'),
			mappingCompletionIndex({ label: 'L' }, 'data_source'),
		);
		expect(merged.options.map((option) => option.label)).toEqual([
			'issue.fields',
			'issue.fields.summary',
			'data_source.label',
		]);
		expect(merged.partial).toBe(false);
	});

	it('passes extra values to the runtime To Jira mapping as data_source', () => {
		const fields = localToJiraFields(
			{ note: 'value', version: '1.2.3' },
			{
				note: {
					jiraFieldName: 'customfield_1',
					toJira: (value: unknown, api?: '2' | '3', data_source?: Record<string, any>) =>
						`${String(value)}@${String(data_source?.version)}@${api}`,
					fromJira: () => '',
				},
			},
			'3',
		);
		expect(fields.customfield_1).toBe('value@1.2.3@3');
	});

	it('keeps inputs out of settings and evaluation owners', () => {
		const source = readFileSync('src/settings/mappings/MappingTestInputs.ts', 'utf8');
		expect(source).not.toMatch(/saveSettings|saveData|new Function|eval\(|processFrontMatter/);
		const modal = readFileSync('src/settings/mappings/MappingAuthoringModal.ts', 'utf8');
		expect(modal).toContain('this.inputs.toJiraValue()');
		expect(modal).toContain('data_source: ${this.inputs.dataSourceLabel}');
		expect(modal).not.toContain('dataSource: {},');
		expect(modal).toContain('getFieldName: () => this.record.fieldName.trim()');
	});
});
