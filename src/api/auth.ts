import { Notice, requestUrl } from 'obsidian';
import JiraPlugin from '../main';
import type { RequestContext, ScopedAuthError } from '../interfaces/kanban';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { retryAfterTimestamp } from './retryAfter';

export class ScopedAuthenticationError extends Error implements ScopedAuthError {
	readonly kind = 'scoped-auth-error';
	constructor(
		readonly code: ScopedAuthError['code'],
		readonly status?: 401 | 403 | 429,
		readonly retryAfterAtUtc?: number,
	) {
		super(code);
	}
}

export function scopedAuthMessageKey(error: ScopedAuthError): `auth.${ScopedAuthError['code']}` {
	return `auth.${error.code}`;
}

async function authenticateScoped(
	plugin: JiraPlugin,
	context: RequestContext,
	beforeDispatch?: () => void,
): Promise<boolean> {
	const connection = resolveContextConnection(plugin.settings.connections, context);
	if (!connection.username || !connection.password) throw new ScopedAuthenticationError('session-expired');
	let cookie: unknown;
	beforeDispatch?.();
	try {
		const response = await requestUrl({
			url: `${context.expectedBaseUrl}/rest/auth/1/session`,
			method: 'post',
			body: JSON.stringify({ username: connection.username, password: connection.password }),
			contentType: 'application/json',
			headers: { 'Content-type': 'application/json', Origin: new URL(context.expectedBaseUrl).origin },
			throw: false,
		});
		if (response.status === 429)
			throw new ScopedAuthenticationError(
				'authentication-failed',
				429,
				retryAfterTimestamp(response.headers, Date.now()),
			);
		if (response.status === 401 || response.status === 403)
			throw new ScopedAuthenticationError('authentication-failed', response.status);
		if (response.status < 200 || response.status >= 300) throw new Error();
		cookie = response.json?.session?.value as unknown;
		if (typeof cookie !== 'string' || !cookie || /[\r\n;]/.test(cookie)) throw new Error();
	} catch (error) {
		if (error instanceof ScopedAuthenticationError) throw error;
		throw new ScopedAuthenticationError('authentication-failed');
	}
	beforeDispatch?.();
	const current = resolveContextConnection(plugin.settings.connections, context);
	current.sessionCookie = cookie;
	try {
		await plugin.saveSettings();
	} catch {
		throw new ScopedAuthenticationError('authentication-failed');
	}
	resolveContextConnection(plugin.settings.connections, context);
	return true;
}

// Session cookie only
export async function authenticate(
	plugin: JiraPlugin,
	context?: RequestContext,
	beforeDispatch?: () => void,
): Promise<boolean> {
	if (context) return authenticateScoped(plugin, context, beforeDispatch);
	try {
		if (!validateSettings(plugin)) {
			return false;
		}

		const conn = plugin.getCurrentConnection();
		if (!conn) return false;

		const response = await requestUrl({
			url: `${conn.jiraUrl}/rest/auth/1/session`,
			method: 'post',
			body: JSON.stringify({
				username: conn.username,
				password: conn.password,
			}),
			contentType: 'application/json',
			headers: {
				'Content-type': 'application/json',
				Origin: conn.jiraUrl,
			},
		});

		conn.sessionCookie = response.json.session.value;
		await plugin.saveSettings();
		return true;
	} catch {
		new Notice('Authentication failed. Check the Jira connection and credentials.');
		return false;
	}
}

export function validateSettings(plugin: JiraPlugin, context?: RequestContext): boolean {
	if (context) {
		const connection = resolveContextConnection(plugin.settings.connections, context);
		const method = connection.authMethod || 'bearer';
		const valid =
			method === 'session'
				? !!connection.sessionCookie || !!(connection.username && connection.password)
				: !!connection.apiToken?.trim() && (method !== 'basic' || !!connection.email?.trim());
		if (!valid) throw new ScopedAuthenticationError('missing-credentials');
		return true;
	}
	const conn = plugin.getCurrentConnection();
	if (!conn || !conn.jiraUrl) {
		new Notice('Please configure Jira URL in plugin settings');
		return false;
	}
	if ((!conn.username || !conn.password) && !conn.apiToken) {
		new Notice('Please configure Jira username and password or PAT API token in plugin settings');
		return false;
	}
	return true;
}

// Helper function to create Basic Auth header
function createBasicAuthHeader(email: string, token: string): string {
	const credentials = `${email}:${token}`;
	// Convert to base64
	const base64Credentials = btoa(credentials);
	return `Basic ${base64Credentials}`;
}

export async function getAuthHeaders(
	plugin: JiraPlugin,
	context?: RequestContext,
	beforeDispatch?: () => void,
): Promise<Record<string, string>> {
	if (context) {
		validateSettings(plugin, context);
		let connection = resolveContextConnection(plugin.settings.connections, context);
		const headers: Record<string, string> = {
			'Content-type': 'application/json',
			Origin: new URL(context.expectedBaseUrl).origin,
		};
		if (connection.authMethod === 'session') {
			if (!connection.sessionCookie) await authenticate(plugin, context, beforeDispatch);
			connection = resolveContextConnection(plugin.settings.connections, context);
			if (/[\r\n;]/.test(connection.sessionCookie) || /[\r\n;=]/.test(plugin.settings.sessionCookieName))
				throw new ScopedAuthenticationError('authentication-failed');
			headers.Cookie = `${plugin.settings.sessionCookieName}=${connection.sessionCookie}`;
		} else {
			try {
				headers.Authorization =
					connection.authMethod === 'basic'
						? createBasicAuthHeader(connection.email.trim(), connection.apiToken.trim())
						: `Bearer ${connection.apiToken.trim()}`;
				if (/[\r\n]/.test(headers.Authorization)) throw new Error();
			} catch {
				throw new ScopedAuthenticationError('authentication-failed');
			}
		}
		return headers;
	}
	const conn = plugin.getCurrentConnection();
	if (!conn) throw new Error('No connection configured');

	// Common headers
	const commonHeaders = {
		'Content-type': 'application/json',
		Origin: conn.jiraUrl,
	};

	// Personal Access Token
	const pat = conn.apiToken?.trim() || '';

	// Option 1: Bearer token (PAT)
	if (conn.authMethod === 'bearer' || !conn.authMethod) {
		return {
			...commonHeaders,
			Authorization: `Bearer ${pat}`,
		};
	}

	// Option 2: Basic Auth with API token
	else if (conn.authMethod === 'basic') {
		return {
			...commonHeaders,
			Authorization: createBasicAuthHeader(conn.email || '', pat),
		};
	} else if (conn.authMethod === 'session') {
		// Option 3: Session cookie
		let cookie = conn.sessionCookie;
		if (!cookie) {
			await authenticate(plugin);
			cookie = conn.sessionCookie;
		}

		if (cookie) {
			return {
				...commonHeaders,
				Cookie: `${plugin.settings.sessionCookieName}=${cookie}`,
			};
		}
	}

	// No valid auth method found
	throw new Error('No valid authentication method available');
}
