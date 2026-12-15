import JiraPlugin from '../main';
import { requestUrl } from 'obsidian';
import { authenticate, getAuthHeaders, ScopedAuthenticationError } from './auth';
import { debugLog } from '../tools/debugLogging';
import type { RequestContext } from '../interfaces/kanban';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { retryAfterTimestamp } from './retryAfter';
import {
	canRequestScopedMutation,
	MutationTransportUnavailableError,
	requestScopedMutation,
} from './nodeMutationTransport';

export { retryAfterTimestamp } from './retryAfter';

export class ScopedRequestError extends Error {
	readonly kind = 'scoped-request-error';
	constructor(
		readonly outcome: 'blocked' | 'rejected' | 'outcome-unknown',
		readonly reason: string,
		readonly status?: number,
		readonly detail?: string,
		readonly retryAfterAtUtc?: number,
	) {
		super(reason);
	}
}

function rejectionDetail(plugin: JiraPlugin, value: unknown): string | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const data = value as Record<string, unknown>;
	const messages: unknown[] = Array.isArray(data.errorMessages) ? data.errorMessages.slice(0, 3) : [];
	if (data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors))
		messages.push(...Object.values(data.errors).slice(0, 3));
	const secrets = plugin.settings.connections
		.flatMap((connection) => [
			connection.apiToken,
			connection.password,
			connection.sessionCookie,
			btoa(`${connection.email}:${connection.apiToken}`.replace(/[^\x20-\x7e]/g, '')),
		])
		.filter((secret) => secret.length > 0)
		.sort((a, b) => b.length - a.length);
	const safe = messages
		.filter((message): message is string => typeof message === 'string')
		.map((message) => {
			let text = message;
			for (const secret of secrets) text = text.split(secret).join('[redacted]');
			if (/[<>\r\n]|https?:\/\/|authorization|bearer|basic|cookie|password|token|credential/i.test(text))
				return '';
			return Array.from(text)
				.filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
				.join('')
				.slice(0, 240);
		})
		.filter(Boolean)
		.join('; ')
		.slice(0, 240);
	return safe || undefined;
}

export function scopedRequestUrl(baseUrl: string, path: string): string {
	const base = new URL(baseUrl);
	if (
		!path.startsWith('/') ||
		path.startsWith('//') ||
		path.includes('\\') ||
		/[?#\s]/.test(path) ||
		/(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(path) ||
		/%2f|%5c/i.test(path)
	)
		throw new ScopedRequestError('blocked', 'invalid-request-path');
	const url = new URL(baseUrl + path);
	if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname.replace(/\/$/, '') + '/'))
		throw new ScopedRequestError('blocked', 'invalid-request-origin');
	return url.toString();
}

/** Scoped calls never pass requests, responses or thrown transport errors into legacy logging. */
async function scopedBaseRequest(
	plugin: JiraPlugin,
	method: string,
	path: string,
	body: string | undefined,
	params: Record<string, unknown> | undefined,
	retries: number,
	context: RequestContext,
	responseMode: 'mutation' | 'creation' | 'search' = 'mutation',
	beforeDispatch?: () => void,
): Promise<unknown> {
	resolveContextConnection(plugin.settings.connections, context);
	const search = responseMode === 'search';
	if (
		search &&
		(method.toLowerCase() !== 'post' || !['/search', '/search/jql', '/search/approximate-count'].includes(path))
	)
		throw new ScopedRequestError('blocked', 'invalid-request-path');
	const mutation = !search && ['post', 'put'].includes(method.toLowerCase());
	if (mutation && !canRequestScopedMutation())
		throw new ScopedRequestError('blocked', 'mutation-transport-unavailable');
	const url = scopedRequestUrl(context.expectedBaseUrl, `/rest/api/${context.apiVersion}${path}`);
	// Validate the relative resource separately so it cannot escape the API prefix.
	scopedRequestUrl(`${context.expectedBaseUrl}/rest/api/${context.apiVersion}`, path);
	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(params ?? {})) query.set(key, String(value));
	beforeDispatch?.();
	const headers = await getAuthHeaders(plugin, context, beforeDispatch);
	resolveContextConnection(plugin.settings.connections, context);
	let response;
	beforeDispatch?.();
	try {
		const request = {
			url: url + (query.size ? '?' + query.toString() : ''),
			method,
			headers,
			contentType: 'application/json',
			throw: false,
			body,
		};
		response = mutation ? await requestScopedMutation(plugin, request) : await requestUrl(request);
	} catch (error) {
		if (error instanceof MutationTransportUnavailableError)
			throw new ScopedRequestError('blocked', 'mutation-transport-unavailable');
		throw new ScopedRequestError('outcome-unknown', 'transport-uncertain');
	}
	if (response.status === 401) {
		const connection = resolveContextConnection(plugin.settings.connections, context);
		if (connection.authMethod === 'session' && retries > 0) {
			beforeDispatch?.();
			await authenticate(plugin, context, beforeDispatch);
			return scopedBaseRequest(plugin, method, path, body, params, 0, context, responseMode, beforeDispatch);
		}
		throw new ScopedAuthenticationError(
			connection.authMethod === 'session' ? 'session-expired' : 'authentication-failed',
		);
	}
	if (response.status < 200 || response.status >= 300) {
		// Only definite client rejections establish non-application. Proxies/timeouts/5xx do not.
		const rejected = [400, 403, 404, 405, 409, 410, 412, 415, 422, 429].includes(response.status);
		let detail: string | undefined;
		if (rejected) {
			try {
				detail = rejectionDetail(plugin, response.json as unknown);
			} catch {
				// An unreadable error body cannot turn a definite HTTP rejection into success.
			}
		}
		throw new ScopedRequestError(
			rejected ? 'rejected' : 'outcome-unknown',
			`jira-http-${response.status}`,
			response.status,
			detail,
			response.status === 429 && 'headers' in response
				? retryAfterTimestamp(response.headers, Date.now())
				: undefined,
		);
	}
	if (response.status === 204) return null;
	// A successful mutation needs canonical GET readback, not a possibly absent response body.
	if (responseMode === 'mutation' && mutation) return null;
	resolveContextConnection(plugin.settings.connections, context);
	try {
		return response.json as unknown;
	} catch {
		throw new ScopedRequestError('outcome-unknown', 'invalid-jira-response');
	}
}

/** Creation alone needs its returned key; this response is not canonical issue/status confirmation. */
export async function postScopedIssueCreation(
	plugin: JiraPlugin,
	payload: { fields: Record<string, unknown> },
	context: RequestContext,
	beforeDispatch?: () => void,
): Promise<unknown> {
	return scopedBaseRequest(
		plugin,
		'post',
		'/issue',
		JSON.stringify(payload),
		undefined,
		0,
		context,
		'creation',
		beforeDispatch,
	);
}

export async function postScopedSearch(
	plugin: JiraPlugin,
	path: '/search' | '/search/jql' | '/search/approximate-count',
	body: string,
	context: RequestContext,
	beforeDispatch?: () => void,
): Promise<any> {
	return scopedBaseRequest(plugin, 'post', path, body, undefined, 1, context, 'search', beforeDispatch);
}

export async function baseRequest(
	plugin: JiraPlugin,
	method: string,
	additional_url_path: string,
	body?: string,
	params?: Record<string, any>,
	retries: number = 1,
	context?: RequestContext,
	beforeDispatch?: () => void,
): Promise<any> {
	if (context)
		return scopedBaseRequest(
			plugin,
			method,
			additional_url_path,
			body,
			params,
			retries,
			context,
			'mutation',
			beforeDispatch,
		);
	const queryString = params && Object.keys(params).length > 0 ? '?' + new URLSearchParams(params).toString() : '';

	const conn = plugin.getCurrentConnection();
	if (!conn) throw new Error('No connection configured');

	const url = `${conn.jiraUrl}/rest/api/${conn.apiVersion}${additional_url_path}${queryString}`;
	const requestParams = {
		url,
		method: method,
		headers: await getAuthHeaders(plugin),
		contentType: 'application/json',
		accept: 'application/json',
		throw: false,
		body,
	};
	debugLog('Jira request', { method });
	let response;
	try {
		response = await requestUrl(requestParams);
	} catch {
		throw new Error('Jira request failed: transport error');
	}
	debugLog('Jira response', { method, status: response.status });
	if (response.status < 200 || response.status >= 300) {
		if (response.status === 401 && retries > 0) {
			await authenticate(plugin);
			return await baseRequest(plugin, method, additional_url_path, body, params, retries - 1);
		}
		// Ordinary errors may reach native notices and console. Never echo payloads
		// or arbitrary server text, even when debug logging is disabled.
		throw new Error(`Jira request failed: HTTP ${response.status}`);
	}
	return response.status === 204 ? null : response.json;
}

export function sanitizeObject(obj: any): any {
	if (Array.isArray(obj)) {
		obj = obj.map((item: any) => sanitizeObject(item));
	} else if (typeof obj === 'object') {
		obj = Object.entries(obj)
			.filter(([, v]) => v !== null && v !== undefined)
			.reduce(
				(acc, [k, v]) => {
					acc[k] = sanitizeObject(v);
					return acc;
				},
				{} as Record<string, any>,
			);
	}

	return obj;
}
