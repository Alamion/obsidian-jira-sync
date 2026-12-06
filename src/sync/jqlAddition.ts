import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { fetchIssuesByJQL } from '../api/issues';
import { captureRequestContext, resolveContextConnection } from '../tools/kanbanConnection';
import { validJqlAdditionDraft, jqlAdditionPolicy, type JqlAdditionDraft } from './jqlAdditionConfig';

export interface JqlAdditionSource {
	context: RequestContext;
	jql: string;
}
export interface JqlAdditionResult<T> {
	key: string;
	connectionId: string;
	result: T;
}
export function captureJqlAddition(plugin: JiraPlugin, draft: JqlAdditionDraft): JqlAdditionSource[] {
	if (!validJqlAdditionDraft(draft)) throw new Error('invalid-jql-addition');
	if (!draft.enabled) return [];
	if (!draft.rows.length) throw new Error('invalid-jql-addition');
	return draft.rows.map((row) => {
		if (!row.jql.trim() || !row.context) throw new Error('invalid-jql-addition');
		resolveContextConnection(plugin.settings.connections, row.context);
		return { context: captureRequestContext(plugin.settings.connections, row.connectionId), jql: row.jql.trim() };
	});
}

export async function runJqlAddition<T>(
	plugin: JiraPlugin,
	sources: readonly JqlAdditionSource[],
	active: () => boolean,
	importIssue: (connectionId: string, key: string, active: () => boolean) => Promise<T>,
	result: (value: JqlAdditionResult<T>) => void,
	options: {
		beforeDispatch?(source: JqlAdditionSource): void;
		sourceError?(error: unknown, source: JqlAdditionSource): Promise<void>;
		reportAfterCancellation?: boolean;
	} = {},
): Promise<void> {
	if (
		sources.length > jqlAdditionPolicy.maxSources ||
		sources.some((source) => !source.jql.trim() || source.jql.length > jqlAdditionPolicy.maxQueryLength)
	)
		throw new Error('invalid-jql-addition');
	const seen = new Set<string>();
	for (const source of sources) {
		const dispatch = (): void => {
			if (!active()) throw new Error('jql-addition-cancelled');
			resolveContextConnection(plugin.settings.connections, source.context);
			options.beforeDispatch?.(source);
		};
		try {
			dispatch();
			const issues = await fetchIssuesByJQL(
				plugin,
				source.jql,
				jqlAdditionPolicy.maxMatches + 1,
				['key'],
				source.context,
				dispatch,
			);
			dispatch();
			if (issues.length > jqlAdditionPolicy.maxMatches) throw new Error('jql-addition-too-many');
			for (const issue of issues) {
				dispatch();
				if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(issue.key)) throw new Error('invalid-issue-identity');
				const identity = JSON.stringify([source.context, issue.key]);
				if (seen.has(identity)) continue;
				seen.add(identity);
				const imported = await importIssue(source.context.connectionId, issue.key, () => {
					try {
						dispatch();
						return true;
					} catch {
						return false;
					}
				});
				if (active() || options.reportAfterCancellation)
					result({ key: issue.key, connectionId: source.context.connectionId, result: imported });
			}
		} catch (error) {
			if (!options.sourceError) throw error;
			await options.sourceError(error, source);
		}
	}
}
