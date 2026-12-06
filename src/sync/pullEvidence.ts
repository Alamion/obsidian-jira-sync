import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import type { PullCommitReceipt } from '../tools/mapObsidianJiraFields';
import { pullContractInput } from '../tools/mappingContract';
import { RefreshBaselines, refreshHash, remoteUpdated } from '../kanban/refreshBaselines';
import { assertIssueNoteScope } from '../tools/cacheUtils';
import { parseKanbanFrontmatter } from '../file_operations/kanbanMove';
import { resolveContextConnection } from '../tools/kanbanConnection';

export { pullSyncPolicy, pullMappingSignature, pullContractInput } from '../tools/mappingContract';
export function pullBaselineKey(context: RequestContext, path: string, ctime: number, issueKey: string): string {
	return JSON.stringify([context, path, ctime, issueKey]);
}
/** Unavailable receipts never fall back to a post-command snapshot. */
export async function publishPullReceipt(plugin: JiraPlugin, receipt: PullCommitReceipt | undefined): Promise<boolean> {
	if (!receipt || receipt.kind !== 'verified') return false;
	const updated = remoteUpdated(receipt.updated);
	const contract = await refreshHash(receipt.contractInput),
		contentHash = await refreshHash(receipt.committedContent);
	if (!updated || !contract || !contentHash) return false;
	const check = (): boolean => {
		try {
			resolveContextConnection(plugin.settings.connections, receipt.context);
			return (
				receipt.file.path === receipt.path &&
				receipt.file.stat.ctime === receipt.fileCtime &&
				plugin.app.vault.getFileByPath(receipt.path) === receipt.file &&
				pullContractInput(plugin, 'key', 'status') === receipt.contractInput
			);
		} catch {
			return false;
		}
	};
	if (!check()) return false;
	const content = await plugin.app.vault.read(receipt.file);
	if (content !== receipt.committedContent || !check()) return false;
	assertIssueNoteScope(
		plugin,
		receipt.file,
		receipt.issueKey,
		receipt.context,
		parseKanbanFrontmatter(content),
		true,
	);
	const baselines = new RefreshBaselines(plugin);
	const key = pullBaselineKey(receipt.context, receipt.path, receipt.fileCtime, receipt.issueKey);
	await baselines.put(
		{
			key,
			contract,
			contentHash,
			updated,
		},
		check,
	);
	const persisted = baselines.get(key);
	return persisted?.contract === contract && persisted.contentHash === contentHash && persisted.updated === updated;
}
