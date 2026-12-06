import { describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { projectJiraNote } from '../../../src/tools/mapObsidianJiraFields';
import type { JiraIssue } from '../../../src/interfaces';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const issue = { key: 'BOARD-1', fields: { status: { name: 'Done' }, priority: { name: 'High' } } } as JiraIssue;
describe('shared strict note projection', () => {
	it('projects frontmatter and sections without writing the source', async () => {
		const h = moveHarness(),
			{ file } = h.add();
		const original = await h.app.vault.read(file);
		const projected = projectJiraNote(h.plugin, original, issue, '2');
		expect(projected.content).toContain('status: Done');
		expect(projected.content).toContain('`jira-sync-line-status`Done');
		expect(projected.frontmatter.keep).toBe('intact');
		expect(await h.app.vault.read(file)).toBe(original);
		expect(projectJiraNote(h.plugin, projected.content, issue, '2').content).toBe(projected.content);
	});
	it('fails the whole detached projection on converter errors', () => {
		const h = moveHarness();
		h.settings.fieldMapping.fieldMappings.status = {
			fromJira: () => {
				throw new Error('fixture');
			},
			toJira: () => null,
		};
		expect(() => projectJiraNote(h.plugin, '---\nstatus: Open\n---\n', issue, '2')).toThrow('mapping-failed');
	});
	it('rejects invalid YAML rather than publishing a partial note', () => {
		const h = moveHarness();
		expect(() => projectJiraNote(h.plugin, '---\nstatus: [\n---\n', issue, '2')).toThrow('frontmatter-unavailable');
	});
});
