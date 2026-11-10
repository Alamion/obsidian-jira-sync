import JiraPlugin from '../main';
import { baseRequest, ScopedRequestError } from './base';
import type { RequestContext } from '../interfaces/kanban';
import { canonicalUser, type CanonicalUser } from '../kanban/movePermissions';

export async function fetchScopedSelf(plugin: JiraPlugin, context: RequestContext): Promise<CanonicalUser> {
	const result: unknown = await baseRequest(plugin, 'get', '/myself', undefined, undefined, 1, context);
	const user = canonicalUser(result);
	if (!user) throw new ScopedRequestError('blocked', 'invalid-user-identity');
	return user;
}

export async function fetchSelf(plugin: JiraPlugin): Promise<Record<string, any>[]> {
	return await baseRequest(plugin, 'get', '/myself');
}
