import JiraPlugin from '../main';
import { baseRequest } from './base';
import type { RequestContext } from '../interfaces/kanban';

export async function fetchProjects(
	plugin: JiraPlugin,
	context?: RequestContext,
	beforeDispatch?: () => void,
): Promise<Record<string, any>[]> {
	return await baseRequest(plugin, 'get', '/project', undefined, undefined, 1, context, beforeDispatch);
}

export async function fetchIssueTypes(
	plugin: JiraPlugin,
	projectKey: string,
	context?: RequestContext,
	beforeDispatch?: () => void,
): Promise<Record<string, any>> {
	return await baseRequest(
		plugin,
		'get',
		`/issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes`,
		undefined,
		undefined,
		1,
		context,
		beforeDispatch,
	);
}
