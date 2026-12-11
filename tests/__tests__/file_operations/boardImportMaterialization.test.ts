import { describe, expect, it, vi } from 'vitest';
import { importHarness } from './importFixtures';
import { materializeImportedIssue } from '../../../src/file_operations/getIssue';
import { withIssueImport } from '../../../src/file_operations/issueImportCoordinator';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
describe('create-only issue materialization', () => {
	it('rechecks configDir after projection and before creating folders or notes', async () => {
		const h = importHarness();
		const fromJira = vi.fn(() => {
			h.app.vault.configDir = 'Destination';
			return 'Import';
		});
		h.settings.fieldMapping.fieldMappings.summary = { fromJira, toJira: (value: unknown) => value };
		const createFolder = vi.spyOn(h.app.vault, 'createFolder');
		await expect(withIssueImport(h.plugin, h.context, h.issue.key, (lease) =>
			materializeImportedIssue(h.plugin, h.issue, h.context, lease, {
				...h.options, folder: 'Destination',
				sourceRevision: JSON.stringify([{ filters: 'file.inFolder("Destination")' }, {}]),
			}),
		)).rejects.toThrow('creation-source-changed');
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
