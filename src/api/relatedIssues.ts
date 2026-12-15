import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { fetchIssue } from './issues';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { RelatedMappingFailure } from '../tools/relatedMappingContext';

/** Related reads use the captured Jira scope and validated keys, never response URLs. */
export async function fetchRelatedIssue(
	plugin: JiraPlugin,
	key: string,
	context: RequestContext,
	current: () => void,
	dispatch = current,
) {
	const issue = await fetchIssue(plugin, key, context, ['*all'], dispatch);
	current();
	try {
		assertJiraIssueResponse(issue, context, key);
	} catch {
		throw new RelatedMappingFailure('identity-mismatch');
	}
	if (!issue.fields || typeof issue.fields !== 'object' || Array.isArray(issue.fields))
		throw new RelatedMappingFailure('source-unavailable');
	return issue;
}
