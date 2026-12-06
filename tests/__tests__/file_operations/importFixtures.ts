import { vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import type { JiraIssue } from '../../../src/interfaces';

export function importHarness() {
	const h = moveHarness();
	h.settings.global.issuesFolder = '';
	for (const c of h.settings.connections) c.jiraUrl = `https://jira.invalid/${c.connectionId}`;
	const context = captureRequestContext(h.settings.connections, 'a');
	const issue = {
		key: 'IMP-1',
		self: 'https://jira.invalid/a/rest/api/2/issue/IMP-1',
		fields: { summary: 'Import', status: { id: '1', name: 'To Do' }, description: null },
	} as JiraIssue;
	vi.mocked(h.plugin.setFilePathForIssueKey).mockImplementation(async (key, path, scope) => {
		h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(scope!, key)] = {
			path,
			ctime: h.app.vault.getFileByPath(path)!.stat.ctime,
		};
	});
	const options = {
		name: '',
		folder: '',
		templatePath: '',
		sourceRevision: JSON.stringify([{ filters: { and: ['file.ext == "md"'] } }, {}]),
		current: async () => {},
	};
	return { ...h, context, issue, options };
}
