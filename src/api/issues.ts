import JiraPlugin from '../main';
import { JiraIssue, JiraTransitionType } from '../interfaces';
import { baseRequest, postScopedIssueCreation, postScopedSearch, sanitizeObject, ScopedRequestError } from './base';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { captureRequestContext } from '../tools/kanbanConnection';
import type { RequestContext } from '../interfaces/kanban';
import {
	canonicalUser,
	isRecord,
	isSupportedMoveField,
	type CanonicalUser,
	type FieldEditMetadata,
	type TransitionOffer,
} from '../kanban/movePermissions';
import { Notice } from 'obsidian';
import { chunkArray, createLimiter } from '../tools/asyncLimiter';
import { markdownToAdf } from '../tools/markdownToAdf';
import { metadataCache, metadataTtl, invalidateMetadata } from '../kanban/metadataCache';

function scopedIssuePath(issueKey: string): string {
	if (!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(issueKey)) throw new ScopedRequestError('blocked', 'invalid-issue-key');
	return `/issue/${encodeURIComponent(issueKey)}`;
}

function invalidMetadata(): never {
	throw new ScopedRequestError('blocked', 'invalid-jira-metadata');
}

function fieldMetadata(value: unknown): FieldEditMetadata {
	if (!isRecord(value)) return invalidMetadata();
	const schema = isRecord(value.schema) ? value.schema : undefined;
	return {
		name: typeof value.name === 'string' ? value.name : undefined,
		required: typeof value.required === 'boolean' ? value.required : undefined,
		operations:
			Array.isArray(value.operations) && value.operations.every((operation) => typeof operation === 'string')
				? value.operations
				: undefined,
		allowedValues: Array.isArray(value.allowedValues) ? value.allowedValues : undefined,
		clearable: typeof value.clearable === 'boolean' ? value.clearable : undefined,
		hasDefaultValue: typeof value.hasDefaultValue === 'boolean' ? value.hasDefaultValue : undefined,
		schema: schema
			? {
					type: typeof schema.type === 'string' ? schema.type : undefined,
					items: typeof schema.items === 'string' ? schema.items : undefined,
					system: typeof schema.system === 'string' ? schema.system : undefined,
					custom: typeof schema.custom === 'string' ? schema.custom : undefined,
				}
			: undefined,
	};
}

export async function fetchIssueFields(
	plugin: JiraPlugin,
	issueKey: string,
	fields: readonly string[],
	context: RequestContext,
): Promise<{ key: string; fields: Record<string, unknown> }> {
	if (!fields.length || fields.some((field) => !/^[A-Za-z][A-Za-z0-9_]*$/.test(field)))
		throw new ScopedRequestError('blocked', 'invalid-read-fields');
	const result: unknown = await baseRequest(
		plugin,
		'get',
		scopedIssuePath(issueKey),
		undefined,
		{ fields: [...new Set(fields)].join(',') },
		1,
		context,
	);
	if (!isRecord(result) || result.key !== issueKey || !isRecord(result.fields)) return invalidMetadata();
	return { key: issueKey, fields: result.fields };
}

export async function fetchDetailedTransitions(
	plugin: JiraPlugin,
	issueKey: string,
	context: RequestContext,
	generation: number,
	expandFields = true,
): Promise<TransitionOffer[]> {
	const result: unknown = await baseRequest(
		plugin,
		'get',
		`${scopedIssuePath(issueKey)}/transitions`,
		undefined,
		expandFields ? { expand: 'transitions.fields' } : undefined,
		1,
		context,
	);
	if (!isRecord(result) || !Array.isArray(result.transitions)) return invalidMetadata();
	return result.transitions.map((value: unknown): TransitionOffer => {
		if (
			!isRecord(value) ||
			typeof value.id !== 'string' ||
			!value.id ||
			typeof value.name !== 'string' ||
			!isRecord(value.to) ||
			typeof value.to.id !== 'string' ||
			typeof value.to.name !== 'string'
		)
			return invalidMetadata();
		if ('fields' in value && !isRecord(value.fields)) return invalidMetadata();
		const category = isRecord(value.to.statusCategory) ? value.to.statusCategory : undefined;
		return {
			connectionId: context.connectionId,
			issueKey,
			generation,
			actionId: value.id,
			actionName: value.name,
			destination: {
				id: value.to.id,
				name: value.to.name,
				statusCategory: category
					? {
							id:
								typeof category.id === 'number' || typeof category.id === 'string'
									? category.id
									: undefined,
							key: typeof category.key === 'string' ? category.key : undefined,
							name: typeof category.name === 'string' ? category.name : undefined,
						}
					: undefined,
			},
			hasScreen: typeof value.hasScreen === 'boolean' ? value.hasScreen : undefined,
			fields: isRecord(value.fields)
				? Object.fromEntries(Object.entries(value.fields).map(([key, field]) => [key, fieldMetadata(field)]))
				: undefined,
		};
	});
}

/** Short-lived UI hints only; dispatch always uses fetchDetailedTransitions directly. */
export async function fetchTransitionHints(
	plugin: JiraPlugin,
	issueKey: string,
	context: RequestContext,
	generation: number,
	fresh = false,
): Promise<TransitionOffer[]> {
	const offers = await metadataCache(plugin).read(
		context,
		`transition-hints:${issueKey}`,
		() => fetchDetailedTransitions(plugin, issueKey, context, 0),
		metadataTtl,
		fresh,
	);
	return offers.map((offer) => ({ ...offer, generation }));
}

/** Cache the complete read-only eligibility hint, not just half of its network reads. */
export async function fetchStatusHints(
	plugin: JiraPlugin,
	issueKey: string,
	context: RequestContext,
	generation: number,
	fresh = false,
): Promise<{ issue: { key: string; fields: Record<string, unknown> }; offers: TransitionOffer[] }> {
	const cache = metadataCache(plugin);
	type Definition = Omit<TransitionOffer, 'connectionId' | 'issueKey' | 'generation'>;
	const result = await cache.read(
		context,
		`status-hints:${issueKey}`,
		async () => {
			const issue = await fetchIssueFields(plugin, issueKey, ['status', 'issuetype', 'project'], context);
			const { project, issuetype, status } = issue.fields;
			if (!isRecord(status) || typeof status.id !== 'string' || typeof status.name !== 'string')
				return invalidMetadata();
			const schemaKey =
				isRecord(project) &&
				typeof project.id === 'string' &&
				isRecord(issuetype) &&
				typeof issuetype.id === 'string'
					? `transition-schema:${JSON.stringify([project.id, issuetype.id, status.id])}`
					: undefined;
			let ownOffers: TransitionOffer[] | undefined;
			const loadDefinitions = async (): Promise<Definition[]> => {
				ownOffers = await fetchDetailedTransitions(plugin, issueKey, context, 0);
				return ownOffers.map(({ actionId, actionName, destination, hasScreen, fields }) => ({
					actionId,
					actionName,
					destination,
					hasScreen,
					fields,
				}));
			};
			const shared = schemaKey
				? await cache.read(context, schemaKey, loadDefinitions, metadataTtl, fresh)
				: await loadDefinitions();
			let offers: TransitionOffer[] | undefined = ownOffers;
			if (!offers) {
				const available = await fetchDetailedTransitions(plugin, issueKey, context, 0, false);
				const matches = available.map((offer) =>
					shared.find(
						(known) =>
							known.actionId === offer.actionId &&
							known.actionName === offer.actionName &&
							known.destination.id === offer.destination.id &&
							known.destination.name === offer.destination.name &&
							known.hasScreen === offer.hasScreen,
					),
				);
				if (matches.every(Boolean))
					offers = available.map((offer, index) => ({ ...offer, fields: matches[index]!.fields }));
			}
			if (!offers) {
				if (schemaKey) await cache.read(context, schemaKey, loadDefinitions, metadataTtl, true);
				else await loadDefinitions();
				offers = ownOffers!;
			}
			if (fresh) {
				const ids = [
					...new Set(
						offers
							.flatMap((offer) => Object.keys(offer.fields ?? {}))
							.filter((id) => /^customfield_\d+$/.test(id) || ['resolution', 'priority'].includes(id)),
					),
				];
				if (ids.length)
					Object.assign(issue.fields, (await fetchIssueFields(plugin, issueKey, ids, context)).fields);
			}
			return { issue, offers };
		},
		metadataTtl,
		fresh,
	);
	return { issue: result.issue, offers: result.offers.map((offer) => ({ ...offer, generation })) };
}

export async function fetchIssueEditMetadata(
	plugin: JiraPlugin,
	issueKey: string,
	context: RequestContext,
): Promise<Record<string, FieldEditMetadata>> {
	const result: unknown = await baseRequest(
		plugin,
		'get',
		`${scopedIssuePath(issueKey)}/editmeta`,
		undefined,
		undefined,
		1,
		context,
	);
	if (!isRecord(result) || !isRecord(result.fields)) return invalidMetadata();
	return Object.fromEntries(Object.entries(result.fields).map(([key, value]) => [key, fieldMetadata(value)]));
}

export async function fetchAssignableUsers(
	plugin: JiraPlugin,
	issueKey: string,
	query: string,
	identityKind: CanonicalUser['kind'],
	context: RequestContext,
): Promise<CanonicalUser[]> {
	scopedIssuePath(issueKey);
	if (!query.trim() || query.length > 256) throw new ScopedRequestError('blocked', 'invalid-user-query');
	const result: unknown = await baseRequest(
		plugin,
		'get',
		'/user/assignable/search',
		undefined,
		{
			issueKey,
			[identityKind === 'cloud' ? 'query' : 'username']: query,
		},
		1,
		context,
	);
	if (!Array.isArray(result)) return invalidMetadata();
	return result
		.map(canonicalUser)
		.filter((user): user is CanonicalUser => user !== null && user.kind === identityKind);
}

export async function postIssueTransition(
	plugin: JiraPlugin,
	issueKey: string,
	actionId: string,
	context: RequestContext,
	fields?: Record<string, unknown>,
): Promise<null> {
	if (!actionId.trim() || actionId.length > 128 || Array.from(actionId).some((char) => char.charCodeAt(0) < 32))
		throw new ScopedRequestError('blocked', 'invalid-transition-id');
	invalidateMetadata(plugin, context, issueKey);
	await baseRequest(
		plugin,
		'post',
		`${scopedIssuePath(issueKey)}/transitions`,
		JSON.stringify({ transition: { id: actionId }, ...(fields && Object.keys(fields).length ? { fields } : {}) }),
		undefined,
		1,
		context,
	);
	return null;
}

export async function putIssueField(
	plugin: JiraPlugin,
	issueKey: string,
	field: string,
	value: unknown,
	context: RequestContext,
): Promise<null> {
	const objectTarget =
		isRecord(value) &&
		Object.keys(value).length === 1 &&
		Object.entries(value).every(
			([key, entry]) =>
				(field === 'assignee' ? ['accountId', 'name', 'key'].includes(key) : key === 'id') &&
				typeof entry === 'string' &&
				entry.trim().length > 0,
		);
	const scalarTarget =
		/^customfield_\d+$/.test(field) &&
		((typeof value === 'string' && value.trim().length > 0) ||
			typeof value === 'boolean' ||
			(typeof value === 'number' && Number.isFinite(value)));
	if (!isSupportedMoveField(field) || !(value === null || objectTarget || scalarTarget))
		throw new ScopedRequestError('blocked', 'invalid-field-target');
	invalidateMetadata(plugin, context, issueKey);
	await baseRequest(
		plugin,
		'put',
		scopedIssuePath(issueKey),
		JSON.stringify({ fields: { [field]: value } }),
		undefined,
		1,
		context,
	);
	return null;
}

/**
 * Fetch an issue from Jira by its key
 * @param plugin The plugin instance
 * @param issueKey The issue key to fetch
 * @returns The issue data
 */
const fullPullResponses = new WeakMap<JiraIssue, { context: string; expand: string }>();
export function isCompletePullResponse(plugin: JiraPlugin, issue: JiraIssue, context: RequestContext): boolean {
	const captured = fullPullResponses.get(issue);
	return (
		captured?.context === JSON.stringify(context) &&
		captured.expand === JSON.stringify(plugin.settings.fetchIssue.expand)
	);
}
export async function fetchIssue(
	plugin: JiraPlugin,
	issueKey: string,
	context?: RequestContext,
	fields?: readonly string[],
	beforeDispatch?: () => void,
): Promise<JiraIssue> {
	const requested = fields ?? (plugin.settings.fetchIssue.fields || ['*all']);
	const expand = [...plugin.settings.fetchIssue.expand];
	const result = (await baseRequest(
		plugin,
		'get',
		context ? scopedIssuePath(issueKey) : `/issue/${issueKey}`,
		undefined,
		{
			fields: requested,
			expand: expand.join(',') || '',
		},
		1,
		context,
		beforeDispatch,
	)) as JiraIssue;
	if (context && requested.includes('*all') && result && typeof result === 'object')
		fullPullResponses.set(result, { context: JSON.stringify(context), expand: JSON.stringify(expand) });
	return result;
}

/**
 * Fetch issues by JQL with optional field selection.
 * Returns only issues array for convenience.
 */
export async function fetchIssuesByJQL(
	plugin: JiraPlugin,
	jql: string,
	limit?: number,
	fields?: string[],
	context = captureRequestContext(plugin.settings.connections, plugin.getCurrentConnection()?.connectionId ?? ''),
	beforeDispatch?: () => void,
): Promise<JiraIssue[]> {
	if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new Error('invalid-search-limit');
	if (limit === 0) return [];
	const actualLimit = limit ?? Infinity;
	const useNextPageToken = context.apiVersion === '3';
	if (useNextPageToken && !fields) fields = ['*all'];
	let startAt = 0;
	let nextPageToken: string | undefined = undefined;
	const issues: JiraIssue[] = [];
	const tokens = new Set<string>();
	const keys = new Set<string>();
	// Jira Server omits the whole `fields` property when a search asks for no real
	// issue fields (for example only the pseudo-field `key`). That page is complete
	// for key-only callers; a page missing requested real fields is still malformed.
	const keyOnlySearch = !!fields && fields.length > 0 && fields.every((field) => field === 'key');
	// Bounded even when Jira keeps returning unique cursors or a changing total.
	for (let page = 0; page < 10000 && issues.length < actualLimit; page++) {
		const remaining = actualLimit - issues.length;
		const maxResults = Math.min(remaining, 1000);
		const result = await fetchIssuesByJQLRaw(
			plugin,
			jql,
			maxResults,
			fields,
			useNextPageToken ? undefined : startAt,
			nextPageToken,
			context,
			beforeDispatch,
		);
		if (!isRecord(result) || !Array.isArray(result.issues) || result.issues.length > maxResults)
			throw new Error('invalid-search-page');
		for (const raw of result.issues) {
			if (!isRecord(raw) || typeof raw.key !== 'string' || keys.has(raw.key))
				throw new Error('invalid-search-page');
			if (!isRecord(raw.fields) && !keyOnlySearch) throw new Error('invalid-search-page');
			const issue = isRecord(raw.fields) ? raw : { ...raw, fields: {} };
			keys.add(issue.key as string);
			issues.push(issue as unknown as JiraIssue);
		}
		if (issues.length >= actualLimit) return issues;
		if (useNextPageToken) {
			if (result.isLast === true || result.nextPageToken === undefined || result.nextPageToken === null)
				return issues;
			if (
				typeof result.nextPageToken !== 'string' ||
				!result.nextPageToken ||
				tokens.has(result.nextPageToken) ||
				!result.issues.length
			)
				throw new Error('invalid-search-pagination');
			nextPageToken = result.nextPageToken;
			tokens.add(nextPageToken);
		} else {
			if (result.startAt !== startAt || !Number.isSafeInteger(result.total) || (result.total as number) < 0)
				throw new Error('invalid-search-pagination');
			startAt += result.issues.length;
			if (startAt >= (result.total as number)) return issues;
			if (!result.issues.length) throw new Error('search-pagination-no-progress');
		}
	}
	throw new Error('search-pagination-limit');
}

// export async function fetchIssuesByJQLParallel(
// 	plugin: JiraPlugin,
// 	jql: string,
// 	limit?: number,
// 	fields?: string[]
// ): Promise<JiraIssue[]> {
// 	const test = await fetchIssuesByJQLRaw(plugin, jql, 1, fields);
// 	const totalAvailable = test.total;
// 	const actualLimit = Math.min(limit || totalAvailable, totalAvailable);
//
// 	const tasks: (() => Promise<JiraIssue[]>)[] = [];
// 	for (let startAt = 0; startAt < actualLimit; startAt += 1000) {
// 		tasks.push(async () => {
// 			const result = await fetchIssuesByJQLRaw(plugin, jql, 1000, fields, startAt);
// 			return result.issues;
// 		});
// 	}
//
// 	const limitConcurrency = createLimiter(5);
// 	const results = await Promise.all(tasks.map(t => limitConcurrency(t)));
// 	return results.flat();
// }

/**
 * Fetch issues by JQL and return the raw search response (includes total, startAt, etc.).
 * Useful for previewing results and counts.
 */
export async function fetchIssuesByJQLRaw(
	plugin: JiraPlugin,
	jql: string,
	maxResults?: number,
	fields?: string[],
	startAt?: number,
	nextPageToken?: string,
	context = captureRequestContext(plugin.settings.connections, plugin.getCurrentConnection()?.connectionId ?? ''),
	beforeDispatch?: () => void,
): Promise<any> {
	const requestBody: any = {
		jql,
		maxResults,
		startAt,
		nextPageToken,
		fields: fields && fields.length > 0 ? fields : plugin.settings.fetchIssue.fields || [],
	};
	if (context.apiVersion === '3') {
		requestBody.nextPageToken = nextPageToken;
		requestBody.expand = plugin.settings.fetchIssue.expand.join(',') || '';
	} else {
		requestBody.startAt = startAt;
		requestBody.expand = plugin.settings.fetchIssue.expand || [];
	}
	const body = JSON.stringify(sanitizeObject(requestBody));
	return await postScopedSearch(
		plugin,
		context.apiVersion === '3' ? '/search/jql' : '/search',
		body,
		context,
		beforeDispatch,
	);
}

export async function fetchCountIssuesByJQL(
	plugin: JiraPlugin,
	jql: string,
	context = captureRequestContext(plugin.settings.connections, plugin.getCurrentConnection()?.connectionId ?? ''),
	beforeDispatch?: () => void,
): Promise<number> {
	const body = JSON.stringify(sanitizeObject({ jql }));
	return (await postScopedSearch(plugin, '/search/approximate-count', body, context, beforeDispatch)).count;
}

/**
 * Fetch an issue from Jira by its key
 * @param plugin The plugin instance
 * @param issueKey The issue key to fetch
 * @returns The issue data
 */
export async function fetchIssueTransitions(plugin: JiraPlugin, issueKey: string): Promise<JiraTransitionType[]> {
	const result = await baseRequest(plugin, 'get', `/issue/${issueKey}/transitions`);
	return result.transitions.map(({ id, name, to }: { id: string; name: string; to: { name: string } }) => ({
		id,
		action: name,
		status: to.name,
	})) as JiraTransitionType[];
}

/**
 * Update an issue in Jira
 * @param plugin The plugin instance
 * @param issueKey The issue key to update
 * @param fields The fields to update
 */
export async function updateJiraIssue(
	plugin: JiraPlugin,
	issueKey: string,
	fields: Record<string, any>,
): Promise<JiraIssue> {
	const body = JSON.stringify({ fields });
	return (await baseRequest(plugin, 'put', `/issue/${issueKey}`, body)) as Promise<JiraIssue>;
}

export async function bulkUpdateJiraIssues(
	plugin: JiraPlugin,
	updates: { issueKey: string; fields: Record<string, any> }[],
): Promise<any[]> {
	const limit = createLimiter(5);
	const promises = updates.map((update) => limit(() => updateJiraIssue(plugin, update.issueKey, update.fields)));
	return await Promise.allSettled(promises);
}

/**
 * Create a new issue in Jira
 * @param plugin The plugin instance
 * @param fields The fields for the new issue
 * @returns The created issue key
 */
export async function createJiraIssue(
	plugin: JiraPlugin,
	fields: Record<string, any>,
	context?: RequestContext,
	beforeDispatch?: () => void,
): Promise<JiraIssue> {
	// Ensure required fields are present
	if (!fields.project || !fields.issuetype || !fields.summary) {
		throw new Error('Missing required fields: project, issuetype, and summary are required');
	}
	if (context) {
		const created = (await postScopedIssueCreation(plugin, { fields }, context, beforeDispatch)) as JiraIssue;
		assertJiraIssueResponse(created, context);
		return created;
	}
	const body = JSON.stringify({ fields });
	return (await baseRequest(plugin, 'post', `/issue/`, body)) as Promise<JiraIssue>;
}

export async function bulkCreateJiraIssues(plugin: JiraPlugin, issues: Record<string, any>[]): Promise<any[]> {
	const chunks = chunkArray(issues, 50);
	let results: any[] = [];
	for (const chunk of chunks) {
		const body = JSON.stringify({ issueUpdates: chunk });
		const res = await baseRequest(plugin, 'post', '/issue/bulk', body);
		results.push(res);
	}
	return results;
}

/**
 * Update an issue status in Jira
 * @param plugin The plugin instance
 * @param issueKey The issue key to update
 * @param status The status to update the issue to
 */
export async function updateJiraStatus(plugin: JiraPlugin, issueKey: string, status: string): Promise<JiraIssue> {
	const body = JSON.stringify({ transition: { id: status } });
	return (await baseRequest(plugin, 'post', `/issue/${issueKey}/transitions`, body)) as Promise<JiraIssue>;
}

/**
 * Add a work log entry to a Jira issue
 */
export async function addWorkLog(
	plugin: JiraPlugin,
	issueKey: string,
	timeSpent: string,
	startedAt: string,
	comment: string = '',
	showNotice: boolean = true,
): Promise<any> {
	const apiVersion = plugin.getCurrentConnection()?.apiVersion;
	const payload = {
		timeSpent,
		started: startedAt,
		...(comment ? { comment: apiVersion === '3' ? markdownToAdf(comment) : comment } : {}),
	};
	const response = await baseRequest(plugin, 'post', `/issue/${issueKey}/worklog`, JSON.stringify(payload));

	if (showNotice) {
		new Notice(`Work log added successfully to ${issueKey}`);
	}

	return response;
}

/**
 * Add a comment to a Jira issue
 */
export async function addComment(plugin: JiraPlugin, issueKey: string, markdownText: string): Promise<any> {
	let body: any;
	const conn = plugin.getCurrentConnection();
	if (!conn) throw new Error('No connection configured');

	if (conn.apiVersion === '3') {
		body = markdownToAdf(markdownText);
	} else {
		body = markdownText;
	}
	const payload = JSON.stringify({ body });
	const response = await baseRequest(plugin, 'post', `/issue/${issueKey}/comment`, payload);
	new Notice(`Comment added to ${issueKey}`);
	return response;
}

export async function bulkAddWorkLog(
	plugin: JiraPlugin,
	worklogs: {
		issueKey: string;
		timeSpent: string;
		startedAt: string;
		comment: string;
	}[],
	showNotice: boolean = true,
): Promise<any[]> {
	const limit = createLimiter(5);
	const promises = worklogs.map((worklog) =>
		limit(() =>
			addWorkLog(plugin, worklog.issueKey, worklog.timeSpent, worklog.startedAt, worklog.comment, showNotice),
		),
	);
	return await Promise.allSettled(promises);
}
