import { describe, expect, it, vi } from 'vitest';
import { importHarness } from './importFixtures';
import { findFileByIssueKey, materializeImportedIssue } from '../../../src/file_operations/getIssue';
import { withIssueImport } from '../../../src/file_operations/issueImportCoordinator';
import { projectBoardNote, projectJiraNote } from '../../../src/tools/mapObsidianJiraFields';
import { automaticNoteIssueResolution } from '../../../src/tools/cacheUtils';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
describe('create-only issue materialization', () => {
	it('matches ordinary projection for shared targets and the populated control for absent mappings', async () => {
		const h = importHarness();
		for (const name of ['existing', 'absent', 'body'])
			h.settings.fieldMapping.fieldMappings[name] = {
				fromJira: (issue) => `${name}-${issue.key}`,
				toJira: () => null,
			};
		const template = '---\nexisting: old\nsummary:\n---\n`jira-sync-line-body`old\n';
		const ordinary = (text: string) => projectJiraNote(h.plugin, text, h.issue, h.context.apiVersion);
		const control = ordinary(template.replace('summary:', 'absent:\nsummary:'));
		for (const partial of [false, true]) {
			const result = await projectBoardNote(h.plugin, template, h.issue, h.context, {
				keyProperty: 'key',
				statusProperty: 'status',
				partial,
				current: () => {},
			});
			expect(result.errors).toEqual([]);
			expect(result.frontmatter).toMatchObject(ordinary(template).frontmatter);
			expect(result.frontmatter.absent).toBe(control.frontmatter.absent);
			expect(result.content.split('---')[2]).toBe(control.content.split('---')[2]);
			expect(result.frontmatter).not.toHaveProperty('body');
		}
	});
	it('isolates failed converters, preserves their targets and projects missing user fields once', async () => {
		const h = importHarness();
		const first = vi.fn(() => 42);
		const fail = () => {
			throw new Error('private data');
		};
		const mappings = h.settings.fieldMapping.fieldMappings;
		for (const [name, fromJira] of Object.entries({
			first,
			problem: (issue: typeof h.issue, _version: unknown, fields: Record<string, unknown>) => {
				fields.first = 'corrupt';
				issue.key = 'OTHER-2';
				return fail();
			},
			missing: fail,
			marker: () => 'mapped',
			last: () => 'last',
			key: fail,
		}))
			mappings[name] = { fromJira, toJira: () => null };
		const timers = '```timekeep\r\n`jira-sync-line-first`x\r\n```\r\n~~~simple-time-tracker\ninvalid\n~~~\n';
		const template =
			'---\nkey:\nproblem: old\nparent: OLD-1\nopenlink:\n---\n`jira-sync-line-problem`old marker\n`jira-sync-line-marker`old\n' +
			timers;
		const project = () =>
			projectBoardNote(h.plugin, template, h.issue, h.context, {
				keyProperty: 'key',
				statusProperty: 'status',
				partial: true,
				current: () => {},
			});
		const result = await project();
		expect(result.errors.sort()).toEqual(['key', 'missing', 'problem']);
		expect(result.frontmatter).toMatchObject({
			key: null,
			problem: 'old',
			parent: '',
			first: 42,
			last: 'last',
			openlink: '[IMP-1](https://jira.invalid/a/browse/IMP-1)',
		});
		expect(result.frontmatter).not.toHaveProperty('missing');
		expect(result.frontmatter).not.toHaveProperty('marker');
		expect(result.content).toContain(
			'`jira-sync-line-problem`old marker\n`jira-sync-line-marker`mapped\n' + timers,
		);
		expect(first).toHaveBeenCalledTimes(1);
		expect(h.issue.key).toBe('IMP-1');
		expect(result.frontmatter.first).toBe(
			projectJiraNote(h.plugin, '---\nfirst:\n---\n', h.issue, h.context.apiVersion).frontmatter.first,
		);
	});
	it('skips exact local-origin notes even with canonical REST identity and a single connection', async () => {
		const h = importHarness();
		const file = h.app.vault.seedFile('Local.md', `---\nkey: ${h.issue.key}\nself: ${h.issue.self}\n---\n`);
		h.settings.localCardOrigins = { [file.path]: file.stat.ctime };
		for (const connections of [h.settings.connections, h.settings.connections.slice(0, 1)]) {
			h.settings.connections = connections;
			expect(automaticNoteIssueResolution(h.plugin, file, h.issue).kind).toBe('blocked');
			expect(await findFileByIssueKey(h.plugin, h.issue.key, h.context)).toBeNull();
		}
		h.settings.localCardOrigins[file.path]--;
		expect(await findFileByIssueKey(h.plugin, h.issue.key, h.context)).toBe(file);
	});
	it('rechecks configDir after projection and before creating folders or notes', async () => {
		const h = importHarness();
		const fromJira = vi.fn(() => {
			h.app.vault.configDir = 'Destination';
			return 'Import';
		});
		h.settings.fieldMapping.fieldMappings.summary = { fromJira, toJira: (value: unknown) => value };
		const createFolder = vi.spyOn(h.app.vault, 'createFolder');
		await expect(
			withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
				materializeImportedIssue(h.plugin, h.issue, h.context, lease, {
					...h.options,
					folder: 'Destination',
					sourceRevision: JSON.stringify([{ filters: 'file.inFolder("Destination")' }, {}]),
				}),
			),
		).rejects.toThrow('creation-source-changed');
		expect(fromJira).toHaveBeenCalled();
		expect(createFolder).not.toHaveBeenCalled();
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});

	it('rejects the actual custom config directory before creating a note', async () => {
		const h = importHarness();
		h.app.vault.configDir = 'Meta/Settings';
		for (const folder of ['Meta/Settings', 'Meta/Settings/plugins']) {
			await expect(
				withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
					materializeImportedIssue(h.plugin, h.issue, h.context, lease, { ...h.options, folder }),
				),
			).rejects.toThrow('creation-source-changed');
		}
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});

	it('rejects a converter that changes canonical key even when the board uses an alias', async () => {
		const h = importHarness();
		h.settings.fieldMapping.fieldMappings.key = { fromJira: () => 'WRONG-999', toJira: () => null };
		await expect(
			withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
				materializeImportedIssue(h.plugin, h.issue, h.context, lease, { ...h.options, keyProperty: 'jiraKey' }),
			),
		).rejects.toThrow('mapping-unavailable');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
	});
	it('rejects a template edited after projection but before commit', async () => {
		const h = importHarness(),
			template = h.app.vault.seedFile('Template.md', '---\nstatus: To Do\n---\nOriginal template\n');
		h.options.templatePath = template.path;
		let checks = 0;
		h.options.current = async () => {
			if (++checks === 2)
				await h.app.vault.process(template, () => '---\nstatus: To Do\n---\nChanged template\n');
		};
		await expect(
			withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
				materializeImportedIssue(h.plugin, h.issue, h.context, lease, h.options),
			),
		).rejects.toThrow('creation-source-changed');
		expect(h.app.vault.getFileByPath('Import (IMP-1).md')).toBeNull();
	});

	it('finds an existing canonical note outside the target folder and refuses a duplicate', async () => {
		const h = importHarness();
		const existing = h.app.vault.seedFile(
			'Elsewhere/Existing.md',
			`---\nkey: ${h.issue.key}\nself: ${h.issue.self}\n---\nKeep\n`,
		);
		await expect(
			withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
				materializeImportedIssue(h.plugin, h.issue, h.context, lease, h.options),
			),
		).rejects.toThrow('issue-note-already-exists');
		expect(await h.app.vault.read(existing)).toContain('Keep');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(1);
	});
	it('writes a complete mapped note and canonical scope with no workspace side effects', async () => {
		const h = importHarness(),
			open = vi.spyOn(h.app.workspace, 'openLinkText');
		const file = await withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
			materializeImportedIssue(h.plugin, h.issue, h.context, lease, h.options),
		);
		const bytes = await h.app.vault.read(file);
		expect(file.path).toBe('Import (IMP-1).md');
		expect(bytes).toContain('key: IMP-1');
		expect(bytes).toContain('status: To Do');
		expect(bytes).toContain(h.issue.self);
		expect(open).not.toHaveBeenCalled();
	});
	it('does not overwrite colliding files, create on conversion failure, or accept an expired lease', async () => {
		const h = importHarness();
		const file = h.app.vault.seedFile('Import (IMP-1).md', 'User data');
		await expect(
			withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
				materializeImportedIssue(h.plugin, h.issue, h.context, lease, h.options),
			),
		).rejects.toThrow('creation-path-exists');
		expect(await h.app.vault.read(file)).toBe('User data');
		await h.app.vault.delete(file);
		h.settings.fieldMapping.fieldMappings.status = {
			fromJira: () => {
				throw new Error('test');
			},
			toJira: () => null,
		};
		await expect(
			withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
				materializeImportedIssue(h.plugin, h.issue, h.context, lease, h.options),
			),
		).rejects.toThrow('mapping-failed');
		expect(h.app.vault.getMarkdownFiles()).toHaveLength(0);
		let expired;
		await withIssueImport(h.plugin, h.context, h.issue.key, async (lease) => {
			expired = lease;
		});
		await expect(materializeImportedIssue(h.plugin, h.issue, h.context, expired!, h.options)).rejects.toThrow(
			'issue-busy',
		);
	});
});
