import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { transform_string_to_functions_mappings } from '../../../src/tools/convertFunctionString';
import { fetchIssue } from '../../../src/api/issues';
import { updateJiraToLocal } from '../../../src/tools/mapObsidianJiraFields';
import { createOrUpdateIssueNote } from '../../../src/file_operations/getIssue';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
});
async function fixture() {
	const h = moveHarness();
	owned.push(h.dispose);
	const context = captureRequestContext(h.settings.connections, 'a');
	h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
		{
			spec_url: {
				fromJira: 'related.one()?.fields.customfield_1 ?? issue.fields.description',
				toJira: 'null',
				related: {
					schemaVersion: 1,
					sources: [
						{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } },
					],
				},
			},
		},
		false,
	);
	h.remote.set('ENG-101', {
		description: 'https://docs.invalid/fallback',
		issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ANA-201' } }],
	});
	h.remote.set('ANA-201', { customfield_1: 'https://docs.invalid/spec' });
	const main = await fetchIssue(h.plugin, 'ENG-101', context, ['*all']);
	return { ...h, context, main };
}
describe('projection', () => {
	it('preserves note bytes when unnamed access has multiple configured sources', async () => {
		const h = await fixture();
		h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
			{
				spec_url: {
					fromJira: 'try { return related.one()?.fields.customfield_1; } catch {} return "not allowed";',
					toJira: 'null',
					related: {
						schemaVersion: 1,
						sources: ['a', 'b'].map((alias) => ({
							alias,
							selector: { kind: 'link', typeName: 'Relates', direction: 'outward' },
						})),
					},
				},
			},
			false,
		);
		const file = h.app.vault.seedFile('main.md', '---\nkey: ENG-101\nspec_url: old\n---\n', 100);
		const before = await h.app.vault.read(file);
		await expect(
			updateJiraToLocal(h.plugin, file, h.main, undefined, undefined, h.context, 'ordinary'),
		).rejects.toThrow('mapping-failed');
		expect(await h.app.vault.read(file)).toBe(before);
	});
	it('prepares frontmatter/body once and commits one exact write with receipt', async () => {
		const h = await fixture();
		const file = h.app.vault.seedFile(
			'eng.md',
			'---\nkey: ENG-101\nspec_url: old\n---\n`jira-sync-line-spec_url` old\n',
			100,
		);
		const process = vi.spyOn(h.app.vault, 'process');
		const fm = vi.spyOn(h.app.fileManager, 'processFrontMatter');
		const receipt = vi.fn();
		await updateJiraToLocal(h.plugin, file, h.main, undefined, undefined, h.context, 'ordinary', undefined, {
			receipt,
		});
		const content = await h.app.vault.read(file);
		expect(content.match(/https:\/\/docs.invalid\/spec/g)).toHaveLength(2);
		expect(process).toHaveBeenCalledTimes(1);
		expect(fm).not.toHaveBeenCalled();
		expect(receipt).toHaveBeenCalledWith(expect.objectContaining({ kind: 'verified', committedContent: content }));
		expect(h.ledger.filter((r) => r.key === 'ANA-201')).toHaveLength(1);
	});
	for (const [value, expected] of [
		[null, 'fallback'],
		[0, '0'],
		[false, 'false'],
		['', "''"],
	] as const) {
		it(`keeps nullish semantics for ${value}`, async () => {
			const h = await fixture();
			h.remote.set('ANA-201', { customfield_1: value });
			const file = h.app.vault.seedFile('eng.md', '---\nkey: ENG-101\nspec_url: old\n---\n', 100);
			await updateJiraToLocal(h.plugin, file, h.main, undefined, undefined, h.context, 'ordinary');
			const content = await h.app.vault.read(file);
			if (value === '') expect(content).toMatch(/spec_url: (?:''|"")/);
			else expect(content).toContain(expected);
		});
	}
	it('preserves exact bytes on consumed source failure, including caught failure', async () => {
		const h = await fixture();
		h.settings.fieldMapping.fieldMappings.spec_url.fromJira = (_issue, _version, _data, related) => {
			try {
				related!.one('unknown');
			} catch {
				/* cannot bypass latch */
			}
			return 'not allowed';
		};
		const file = h.app.vault.seedFile('eng.md', '---\nkey: ENG-101\nspec_url: old\n---\n', 100);
		const before = await h.app.vault.read(file);
		await expect(
			updateJiraToLocal(h.plugin, file, h.main, undefined, undefined, h.context, 'ordinary'),
		).rejects.toThrow('mapping-failed');
		expect(await h.app.vault.read(file)).toBe(before);
	});
	it('does not overwrite intervening bytes and never reexecutes mappings inside commit', async () => {
		const h = await fixture();
		const file = h.app.vault.seedFile('eng.md', '---\nkey: ENG-101\nspec_url: old\n---\n', 100);
		const original = h.app.vault.process.bind(h.app.vault);
		vi.spyOn(h.app.vault, 'process').mockImplementation(async (file, callback) => {
			await original(file, (text) => text + 'user edit\n');
			return original(file, callback);
		});
		await expect(
			updateJiraToLocal(h.plugin, file, h.main, undefined, undefined, h.context, 'ordinary'),
		).rejects.toThrow('intervening-edit');
		expect(await h.app.vault.read(file)).toContain('user edit');
		expect(await h.app.vault.read(file)).toContain('spec_url: old');
	});
});
describe('import', () => {
	it('creates only prepared bytes and preserves scoped cache/readback policy', async () => {
		const h = await fixture();
		h.app.vault.seedFile('template.md', '---\nkey: ""\nspec_url: old\n---\n`jira-sync-line-spec_url`\n', 101);
		h.settings.global.templatePath = 'template.md';
		h.settings.global.issuesFolder = 'issues';
		h.settings.fetchIssue.filenameTemplate = '{key}';
		const create = vi.spyOn(h.app.vault, 'create');
		await createOrUpdateIssueNote(h.plugin, h.main, undefined, undefined, h.context, false);
		expect(create).toHaveBeenCalledTimes(1);
		expect(create.mock.calls[0][1].match(/https:\/\/docs.invalid\/spec/g)).toHaveLength(2);
		expect(h.plugin.setFilePathForIssueKey).toHaveBeenCalledWith('ENG-101', 'issues/ENG-101.md', h.context);
	});
	it('preserves a modified template instead of creating from stale prepared bytes', async () => {
		const h = await fixture();
		const template = h.app.vault.seedFile('template.md', '---\nkey: ""\nspec_url: old\n---\n', 101);
		h.settings.global.templatePath = template.path;
		h.settings.global.issuesFolder = 'issues';
		h.delay(async () => {
			h.app.vault.contents.set(template, 'user edited template');
		});
		await expect(createOrUpdateIssueNote(h.plugin, h.main, undefined, undefined, h.context, false)).rejects.toThrow(
			'creation-template-changed',
		);
		expect(h.app.vault.getMarkdownFiles().map((f) => f.path)).toEqual(['template.md']);
	});
	it('does not create the note when related preparation fails', async () => {
		const h = await fixture();
		const template = h.app.vault.seedFile('template.md', '---\nkey: ""\nspec_url: old\n---\n', 101);
		h.settings.global.templatePath = template.path;
		h.settings.global.issuesFolder = 'issues';
		h.remote.set('ENG-101', { description: 'fallback' });
		const main = await fetchIssue(h.plugin, 'ENG-101', h.context, ['*all']);
		await expect(createOrUpdateIssueNote(h.plugin, main, undefined, undefined, h.context, false)).rejects.toThrow();
		expect(h.app.vault.getMarkdownFiles().map((f) => f.path)).toEqual(['template.md']);
	});
});
