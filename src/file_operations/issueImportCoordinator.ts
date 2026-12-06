import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { getKanbanCoordinator } from '../kanban/moveService';
import { resolveContextConnection } from '../tools/kanbanConnection';

export interface IssueImportLease {
	readonly scope: string;
}
const leases = new WeakMap<IssueImportLease, { plugin: JiraPlugin; context: RequestContext }>();
export function assertImportLease(
	plugin: JiraPlugin,
	context: RequestContext,
	key: string,
	lease: IssueImportLease,
): void {
	const owner = leases.get(lease);
	if (
		!owner ||
		owner.plugin !== plugin ||
		owner.context !== context ||
		lease.scope !== JSON.stringify([context.connectionId, key])
	)
		throw new Error('issue-busy');
	resolveContextConnection(plugin.settings.connections, context);
}
export async function withIssueImport<T>(
	plugin: JiraPlugin,
	context: RequestContext,
	key: string,
	operation: (lease: IssueImportLease) => Promise<T>,
): Promise<T> {
	resolveContextConnection(plugin.settings.connections, context);
	const result = await getKanbanCoordinator(plugin).run(
		{ connectionId: context.connectionId, issueKey: key },
		async () => {
			const lease = Object.freeze({ scope: JSON.stringify([context.connectionId, key]) });
			leases.set(lease, { plugin, context });
			try {
				return { value: await operation(lease) };
			} finally {
				leases.delete(lease);
			}
		},
	);
	if (!result) throw new Error('issue-busy');
	return result.value;
}
