import type { BoardConfigV1, IssueRef, RequestContext } from '../interfaces/kanban';
import type { ConnectionSettingsInterface } from '../settings/default';

// Keep credential-change guards in memory only, never in serialized request/journal context.
const capturedCredentials = new WeakMap<RequestContext, string>();

function credentialIdentity(connection: ConnectionSettingsInterface): string {
	return connection.authMethod === 'session' ? connection.password || '' : connection.apiToken || '';
}

export class ConnectionContextError extends Error {
	readonly kind = 'scoped-request-error';
	readonly outcome = 'blocked';
	constructor(readonly reason: 'connection-unavailable' | 'connection-changed' | 'invalid-connection-url') {
		super(reason);
	}
}

export function normalizeJiraBaseUrl(value: string): string {
	try {
		const url = new URL(value);
		if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
			throw new Error();
		return url.origin + url.pathname.replace(/\/+$/, '');
	} catch {
		throw new ConnectionContextError('invalid-connection-url');
	}
}

// These configured account labels are non-secret; credentials are resolved afresh by stable ID.
export function connectionAccount(connection: ConnectionSettingsInterface): string {
	return JSON.stringify([
		connection.authMethod || 'bearer',
		connection.username?.trim() || '',
		connection.email?.trim() || '',
		connection.connectionId,
	]);
}

export function captureRequestContext(
	connections: readonly ConnectionSettingsInterface[],
	connectionId: string,
): RequestContext {
	const matches = connections.filter((connection) => connection.connectionId === connectionId);
	if (!connectionId || matches.length !== 1) throw new ConnectionContextError('connection-unavailable');
	const connection = matches[0];
	const context: RequestContext = Object.freeze({
		connectionId,
		expectedBaseUrl: normalizeJiraBaseUrl(connection.jiraUrl),
		expectedAccount: connectionAccount(connection),
		apiVersion: connection.apiVersion,
	});
	capturedCredentials.set(context, credentialIdentity(connection));
	return context;
}

export function resolveContextConnection(
	connections: readonly ConnectionSettingsInterface[],
	context: RequestContext,
): ConnectionSettingsInterface {
	const current = captureRequestContext(connections, context.connectionId);
	const connection = connections.find((candidate) => candidate.connectionId === context.connectionId)!;
	if (
		current.expectedBaseUrl !== context.expectedBaseUrl ||
		current.expectedAccount !== context.expectedAccount ||
		current.apiVersion !== context.apiVersion ||
		(capturedCredentials.has(context) && capturedCredentials.get(context) !== credentialIdentity(connection))
	)
		throw new ConnectionContextError('connection-changed');
	return connection;
}

export interface NoteProvenance {
	filePath: string;
	issueKey: string;
	urls: readonly unknown[];
}

export type ConnectionResolution =
	| { kind: 'resolved'; issueRef: IssueRef; context: RequestContext }
	| { kind: 'blocked'; reason: string };

function evidenceBase(value: unknown, issueKey: string): string | null {
	if (typeof value !== 'string') return null;
	const text = value.trim();
	const match = /^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/.exec(text);
	try {
		const url = new URL(match?.[1] ?? text.replace(/^<(https?:\/\/[^<>]+)>$/, '$1'));
		if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
		const path = /^(.*)\/(?:browse\/([^/]+)|rest\/api\/[23]\/issue\/([^/]+))\/?$/.exec(url.pathname);
		if (!path || decodeURIComponent(path[2] ?? path[3]) !== issueKey) return null;
		return normalizeJiraBaseUrl(url.origin + path[1]);
	} catch {
		return null;
	}
}

/** Resolve only configured destinations; explicit bindings guard both path and expected key. */
export function resolveKanbanConnection(
	note: NoteProvenance,
	connections: readonly ConnectionSettingsInterface[],
	bindings: BoardConfigV1['connectionBindings'],
): ConnectionResolution {
	const blocked = (reason: string): ConnectionResolution => ({ kind: 'blocked', reason });
	if (!note.filePath || !/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(note.issueKey)) return blocked('invalid-issue-identity');
	const explicit = bindings.filter((binding) => binding.path === note.filePath);
	let connectionId: string;
	if (explicit.length) {
		if (explicit.length !== 1 || explicit[0].issueKey !== note.issueKey) return blocked('invalid-binding');
		connectionId = explicit[0].connectionId;
	} else {
		const evidence = note.urls.filter((value) => value !== undefined && value !== null && value !== '');
		if (!evidence.length) {
			if (connections.length !== 1) return blocked('ambiguous-connection');
			connectionId = connections[0].connectionId;
		} else {
			const bases = evidence.map((value) => evidenceBase(value, note.issueKey));
			if (bases.some((base) => base === null) || new Set(bases).size !== 1)
				return blocked('conflicting-provenance');
			const matches = connections.filter((connection) => {
				try {
					return normalizeJiraBaseUrl(connection.jiraUrl) === bases[0];
				} catch {
					return false;
				}
			});
			if (matches.length !== 1) return blocked('ambiguous-connection');
			connectionId = matches[0].connectionId;
		}
	}
	try {
		const context = captureRequestContext(connections, connectionId);
		return {
			kind: 'resolved',
			context,
			issueRef: { connectionId, issueKey: note.issueKey, filePath: note.filePath },
		};
	} catch (error) {
		return blocked(error instanceof ConnectionContextError ? error.reason : 'connection-unavailable');
	}
}

export function resolveKanbanConnections(
	notes: readonly NoteProvenance[],
	connections: readonly ConnectionSettingsInterface[],
	bindings: BoardConfigV1['connectionBindings'],
): Map<string, ConnectionResolution> {
	const results = new Map<string, ConnectionResolution>();
	const scopedPaths = new Map<string, string[]>();
	for (const note of notes) {
		const result = resolveKanbanConnection(note, connections, bindings);
		results.set(note.filePath, result);
		if (result.kind === 'resolved') {
			const key = JSON.stringify([result.issueRef.connectionId, result.issueRef.issueKey]);
			const paths = scopedPaths.get(key) ?? [];
			paths.push(note.filePath);
			scopedPaths.set(key, paths);
		}
	}
	for (const paths of scopedPaths.values())
		if (paths.length > 1)
			for (const path of paths) results.set(path, { kind: 'blocked', reason: 'duplicate-scoped-issue' });
	return results;
}
