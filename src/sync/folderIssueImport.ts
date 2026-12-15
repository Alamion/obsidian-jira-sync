import type { TFile, TFolder } from 'obsidian';
import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { fetchIssue } from '../api/issues';
import { ScopedRequestError } from '../api/base';
import { ScopedAuthenticationError } from '../api/auth';
import { JiraFieldMappingError, type PullCommitReceipt } from '../tools/mapObsidianJiraFields';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { findFileByIssueKey, materializeImportedIssue } from '../file_operations/getIssue';
import { withIssueImport } from '../file_operations/issueImportCoordinator';
import { pullContractInput, publishPullReceipt } from './pullEvidence';
import { assertBackgroundJournals, hasActiveEditor } from './pullService';
import { isVaultConfigPath } from '../tools/filesUtils';
import { relatedHttpObservation } from './relatedIssueResolver';

export interface FolderIssueImportResult {
	kind: 'created' | 'existing' | 'skipped' | 'failed';
	path?: string;
	reason?: string;
	status?: number;
	retryAfterAtUtc?: number;
}
export function folderImportFailure(error: unknown): FolderIssueImportResult {
	if (error instanceof ScopedRequestError || error instanceof ScopedAuthenticationError)
		return {
			kind: 'failed',
			reason: 'jql-search-http-failed',
			status: error.status ?? (error instanceof ScopedAuthenticationError ? 401 : undefined),
			retryAfterAtUtc: error.retryAfterAtUtc,
		};
	if (error instanceof JiraFieldMappingError) return { kind: 'failed', reason: 'mapping-failed' };
	const reason = error instanceof Error ? error.message : '';
	const safe = [
		'account-cooldown',
		'issue-busy',
		'issue-already-pending',
		'note-outdated',
		'creation-pending',
		'creation-journal-unavailable',
		'pending-store-unavailable',
		'automation-rule-changed',
		'automation-folder-missing',
		'mapping-changed',
		'note-being-edited',
		'connection-changed',
		'connection-unavailable',
		'jql-addition-too-many',
	];
	return { kind: 'skipped', reason: safe.includes(reason) ? reason : 'jql-import-blocked' };
}

export async function importFolderIssue(
	plugin: JiraPlugin,
	folder: TFolder,
	path: string,
	context: RequestContext,
	key: string,
	active: () => boolean,
	beforeDispatch: () => void,
	late?: (status: number, retry?: number) => void,
): Promise<FolderIssueImportResult> {
	const http = relatedHttpObservation(late);
	let artifact: { file: TFile; path: string; ctime: number; content: string } | undefined;
	try {
		const result = await withIssueImport<FolderIssueImportResult>(plugin, context, key, async (lease) => {
			const templatePath = plugin.settings.global.templatePath;
			const signature = (): string =>
				JSON.stringify([
					pullContractInput(plugin, 'key', 'status'),
					plugin.settings.fetchIssue,
					plugin.settings.global,
				]);
			const expected = signature();
			const check = (): void => {
				if (!active()) throw new Error('automation-rule-changed');
				resolveContextConnection(plugin.settings.connections, context);
				if (
					isVaultConfigPath(plugin.app.vault, path) ||
					(path === '' ? plugin.app.vault.getRoot() : plugin.app.vault.getAbstractFileByPath(path)) !== folder
				)
					throw new Error('automation-folder-missing');
				if (signature() !== expected) throw new Error('mapping-changed');
				assertBackgroundJournals(plugin, { context, issueKey: key, path: artifact?.path ?? '' });
				if (artifact && hasActiveEditor(plugin, artifact.file)) throw new Error('note-being-edited');
			};
			check();
			beforeDispatch();
			const existing = await findFileByIssueKey(plugin, key, context);
			check();
			if (existing) return { kind: 'existing', path: existing.path };
			const issue = await fetchIssue(plugin, key, context, ['*all'], () => {
				check();
				beforeDispatch();
			});
			check();
			assertJiraIssueResponse(issue, context, key);
			let receipt: PullCommitReceipt | undefined;
			await materializeImportedIssue(plugin, issue, context, lease, {
				name: '',
				folder: path,
				folderTarget: folder,
				templatePath,
				observe: http.observe,
				checkDispatch: () => {
					check();
					beforeDispatch();
				},
				current: async () => {
					check();
					beforeDispatch();
				},
				created: (file, content) => {
					artifact = { file, path: file.path, ctime: file.stat.ctime, content };
				},
				receipt: (value) => {
					receipt = value;
				},
			});
			const created = artifact!;
			const verify = async (): Promise<void> => {
				check();
				const bytes = await plugin.app.vault.read(created.file);
				check();
				if (
					created.file.path !== created.path ||
					created.file.stat.ctime !== created.ctime ||
					plugin.app.vault.getFileByPath(created.path) !== created.file ||
					bytes !== created.content
				)
					throw new Error('import-note-changed');
			};
			await verify();
			beforeDispatch();
			await plugin.setFilePathForIssueKey(key, created.path, context, created.file);
			await verify();
			try {
				await publishPullReceipt(plugin, receipt);
			} catch {
				/* Optional evidence, never rollback. */
			}
			return { kind: 'created', path: created.path };
		});
		return { ...result, ...http.finish() };
	} catch (error) {
		const result: FolderIssueImportResult = artifact
			? { kind: 'failed', path: artifact.path, reason: 'jql-import-unconfirmed' }
			: folderImportFailure(error);
		return { ...result, ...http.finish() };
	}
}
