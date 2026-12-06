import type { RequestContext } from '../interfaces/kanban';

export interface JiraIssueUrl {
	baseUrl: string;
	kind: 'browse' | 'rest';
	identity: string;
}

/** URL evidence identifies a Jira base and either a public key or an opaque REST ID. */
export function parseJiraIssueUrl(value: unknown, allowQueryAndFragment = false): JiraIssueUrl | null {
	if (typeof value !== 'string') return null;
	const text = value.trim();
	const markdown = /^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/.exec(text);
	try {
		const url = new URL(markdown?.[1] ?? text.replace(/^<(https?:\/\/[^<>]+)>$/, '$1'));
		if (
			!['http:', 'https:'].includes(url.protocol) ||
			url.username ||
			url.password ||
			(!allowQueryAndFragment && (url.search || url.hash))
		)
			return null;
		const path = /^(.*)\/(?:browse\/([^/]+)|rest\/api\/[23]\/issue\/([^/]+))\/?$/.exec(url.pathname);
		if (!path) return null;
		const identity = decodeURIComponent(path[2] ?? path[3]);
		if (!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(identity) && !(path[3] && /^\d+$/.test(identity))) return null;
		return {
			baseUrl: url.origin + path[1].replace(/\/+$/, ''),
			kind: path[2] ? 'browse' : 'rest',
			identity,
		};
	} catch {
		return null;
	}
}

/** Missing self is allowed; a present response self must corroborate its structured identity. */
export function assertJiraIssueResponse(
	issue: { key: string; id?: unknown; self?: unknown },
	context: RequestContext,
	expectedKey = issue.key,
): void {
	if (
		typeof issue.key !== 'string' ||
		issue.key.toUpperCase() !== expectedKey.toUpperCase() ||
		!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(issue.key)
	)
		throw new Error('issue-response-scope-mismatch');
	if (issue.self === undefined || issue.self === null || issue.self === '') return;
	if (typeof issue.self !== 'string' || !/^https?:\/\//i.test(issue.self))
		throw new Error('issue-response-scope-mismatch');
	const parsed = parseJiraIssueUrl(issue.self);
	if (
		!parsed ||
		parsed.kind !== 'rest' ||
		parsed.baseUrl !== context.expectedBaseUrl ||
		(parsed.identity !== issue.key &&
			(!/^\d+$/.test(parsed.identity) || typeof issue.id !== 'string' || parsed.identity !== issue.id))
	)
		throw new Error('issue-response-scope-mismatch');
}
