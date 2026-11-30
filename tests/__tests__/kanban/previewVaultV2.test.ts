// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'yaml';
import { prepareV2Preview } from '../../e2e/prepare-v2-preview.mjs';
import { decodeBoardConfig } from '../../../src/kanban/config/boardCodec';
import { readKanbanDefaults } from '../../../src/kanban/config/settingsState';
import { resolveJiraMembershipV2 } from '../../../src/kanban/config/jiraMembership';

describe('offline native V2 review fixture', () => {
	it('creates 429 notes and two independent validated views without real accounts or inferred bindings', async () => {
		const scratch = await mkdtemp(join(tmpdir(), 'kanban-review-fixture-'));
		try {
			const bundle = join(scratch, 'bundle');
			await mkdir(bundle);
			for (const artifact of ['main.js', 'manifest.json', 'styles.css'])
				await writeFile(join(bundle, artifact), artifact);
			const destination = join(scratch, 'review'),
				result = await prepareV2Preview(destination, bundle);
			expect(result.notes).toBe(429);
			expect(await readdir(join(result.vault, 'Notes'))).toHaveLength(429);
			const base = parse(await readFile(join(result.vault, 'V2 Review.base'), 'utf8'));
			expect(base.views).toHaveLength(2);
			expect(
				new Set(
					base.views.map((view: { jiraKanban: string }) => decodeBoardConfig(view.jiraKanban).config?.viewId),
				).size,
			).toBe(2);
			for (const view of base.views) {
				const decoded = decodeBoardConfig(view.jiraKanban);
				expect(decoded.kind).toBe('v2');
				expect(decoded.config?.jira.connectionBindings).toEqual([]);
			}
			const settings = JSON.parse(
				await readFile(join(result.vault, '.obsidian/plugins/jira-sync/data.json'), 'utf8'),
			);
			expect(readKanbanDefaults(settings.kanbanDefaults, true).kind).toBe('ready');
			expect(settings.pendingKanbanSync.entries).toEqual([]);
			expect(settings.outdatedKanbanStatus.entries).toEqual([]);
			const demo = parse(await readFile(join(result.vault, 'Diagnostics Demo.base'), 'utf8'));
			const diagnostic = decodeBoardConfig(demo.views[0].jiraKanban);
			expect(diagnostic.kind).toBe('v2');
			if (diagnostic.kind !== 'v2') throw new Error('Invalid diagnostics demo');
			expect(diagnostic.config.jira.connectionBindings).toHaveLength(12);
			for (const binding of diagnostic.config.jira.connectionBindings) {
				const notePath = join(result.vault, binding.path);
				const fileCtime = (await stat(notePath)).birthtimeMs;
				expect(binding.fileCtime).toBe(0);
				expect(fileCtime).toBeGreaterThan(0);
				expect(
					resolveJiraMembershipV2(
						diagnostic.config,
						{ path: binding.path, fileCtime, issueKey: binding.issueKey },
						['preview-offline'],
					),
				).toEqual({ kind: 'unbound', reason: 'note-identity-changed' });
			}
			expect(await readFile(join(result.vault, 'START HERE.md'), 'utf8')).toContain('[[Diagnostics Demo.base]]');
			for (const connection of settings.connections) {
				expect(new URL(connection.jiraUrl).hostname).toBe('127.0.0.1');
				for (const field of ['apiToken', 'password', 'sessionCookie']) expect(connection[field]).toBe('');
			}
			const note = join(result.vault, 'Notes/card-001.md'),
				before = await readFile(note, 'utf8');
			await expect(prepareV2Preview(destination, bundle)).rejects.toThrow('already exists');
			expect(await readFile(note, 'utf8')).toBe(before);
		} finally {
			await rm(scratch, { recursive: true, force: true });
		}
	});
});
