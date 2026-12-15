import { TFolder, TFile } from 'obsidian';
import type JiraPlugin from '../main';
import { parseKanbanFrontmatter } from '../file_operations/kanbanMove';
import { automaticNoteIssueResolution, scopedIssueCacheKey } from '../tools/cacheUtils';
import { PullService, type PullTarget } from '../sync/pullService';
import {
	AutomationStore,
	automationPolicy,
	type AutomationClaim,
	type AutomationRule,
	type AutomationResult,
} from './automationStore';
import { emptyAutomationResult, type AutomationProgress } from './scheduler';
import type { RequestContext } from '../interfaces/kanban';
import { captureJqlAddition, runJqlAddition, type JqlAdditionSource } from '../sync/jqlAddition';
import { importFolderIssue, folderImportFailure } from '../sync/folderIssueImport';
import { isVaultConfigPath } from '../tools/filesUtils';

export function inAutomationFolder(path: string, folder: string): boolean {
	return folder === '' || path.startsWith(folder + '/');
}
export class FolderRefresh {
	private readonly pull: PullService;
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly store: AutomationStore,
	) {
		this.pull = new PullService(plugin);
	}
	async run(
		rule: AutomationRule,
		claim: AutomationClaim,
		active: () => boolean,
		progress: (value: AutomationProgress) => void = () => {},
	): Promise<AutomationResult> {
		if (this.store.dispatchBlocked) throw new Error('automation-cooldown-save-failed');
		const result = emptyAutomationResult(claim, Date.now(), 'success');
		const problem = (reason: string, path?: string, connectionId?: string): void => {
			if (result.problems.length < automationPolicy.maxDetails)
				result.problems.push({ reason, ...(path ? { path } : {}), ...(connectionId ? { connectionId } : {}) });
			else result.omittedProblems++;
		};
		const folder =
			rule.folder === ''
				? this.plugin.app.vault.getRoot()
				: this.plugin.app.vault.getAbstractFileByPath(rule.folder);
		if (!(folder instanceof TFolder) || isVaultConfigPath(this.plugin.app.vault, rule.folder)) {
			result.kind = 'failed';
			problem('automation-folder-missing');
			return result;
		}
		const files: TFile[] = [],
			folders = [folder];
		while (folders.length)
			for (const child of folders.pop()!.children) {
				if (isVaultConfigPath(this.plugin.app.vault, child.path)) continue;
				if (child instanceof TFolder) folders.push(child);
				else if (
					child instanceof TFile &&
					child.extension === 'md' &&
					inAutomationFolder(child.path, rule.folder)
				)
					files.push(child);
			}
		result.counts.discovered = files.length;
		progress({ ruleId: rule.id, processed: 0, total: files.length });
		const targets = new Map<TFile, PullTarget>(),
			scopes = new Map<string, TFile[]>();
		let processed = 0;
		for (const file of files) {
			if (!active()) break;
			try {
				const path = file.path,
					fileCtime = file.stat.ctime;
				const fm = parseKanbanFrontmatter(await this.plugin.app.vault.read(file), true);
				if (fm.key === undefined || fm.key === null || fm.key === '') {
					result.counts.local++;
					continue;
				}
				const resolution = automaticNoteIssueResolution(this.plugin, file, fm);
				if (resolution.kind !== 'resolved') {
					result.counts.skipped++;
					problem(resolution.reason, path);
					continue;
				}
				const target = {
					file,
					path,
					fileCtime,
					issueKey: resolution.issueRef.issueKey,
					context: resolution.context,
				};
				targets.set(file, target);
				const key = scopedIssueCacheKey(target.context, target.issueKey);
				scopes.set(key, [...(scopes.get(key) ?? []), file]);
			} catch {
				result.counts.failed++;
				problem('automation-note-unreadable', file.path);
			} finally {
				if (++processed % automationPolicy.yieldEvery === 0)
					await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
			}
		}
		const halted = new Set<string>();
		const observe = async (context: RequestContext, status?: number, retryAfterAtUtc?: number): Promise<void> => {
			if ([401, 403, 429].includes(status ?? 0)) halted.add(JSON.stringify(context));
			if (status === 429) {
				try {
					await this.store.cooldown(
						context,
						retryAfterAtUtc ?? Date.now() + automationPolicy.retryAfterFallbackMs,
					);
				} catch {
					problem('automation-cooldown-save-failed');
					result.kind = 'failed';
					throw new Error('automation-cooldown-save-failed');
				}
			}
		};
		let dispatched = 0;
		const lateObservation = (context: RequestContext) => (status: number, retry?: number) => {
			// A physical GET may outlive its logical deadline. The store fails closed on save failure.
			void observe(context, status, retry).catch(() => {});
		};
		for (const target of targets.values()) {
			if (!active()) break;
			const scope = JSON.stringify(target.context);
			if (scopes.get(scopedIssueCacheKey(target.context, target.issueKey))!.length !== 1) {
				result.counts.skipped++;
				problem('ambiguous-issue-note', target.path);
				continue;
			}
			if (dispatched >= automationPolicy.maxTargets) {
				problem('automation-target-limit');
				break;
			}
			if (halted.has(scope) || this.store.notBefore(target.context) > Date.now()) {
				result.counts.skipped++;
				problem('account-cooldown', target.path, target.context.connectionId);
				continue;
			}
			const refreshed = await this.pull.refresh(
				target,
				() =>
					active() &&
					inAutomationFolder(target.file.path, rule.folder) &&
					!isVaultConfigPath(this.plugin.app.vault, rule.folder) &&
					!isVaultConfigPath(this.plugin.app.vault, target.file.path),
				() => {
					if (this.store.dispatchBlocked) throw new Error('automation-cooldown-save-failed');
					if (this.store.notBefore(target.context) > Date.now()) throw new Error('account-cooldown');
					if (halted.has(scope)) throw new Error('account-cooldown');
				},
				lateObservation(target.context),
			);
			if (this.store.dispatchBlocked) throw new Error('automation-cooldown-save-failed');
			dispatched++;
			result.counts[refreshed.kind]++;
			if (refreshed.status && (refreshed.reason === 'mapping-failed' || !refreshed.reason))
				problem('related-read-failed', target.path, target.context.connectionId);
			else if (refreshed.reason) problem(refreshed.reason, target.path, target.context.connectionId);
			await observe(target.context, refreshed.status, refreshed.retryAfterAtUtc);
			const done =
				result.counts.local +
				result.counts.updated +
				result.counts.current +
				result.counts.skipped +
				result.counts.failed;
			progress({ ruleId: rule.id, processed: done, total: files.length });
			if (dispatched % automationPolicy.yieldEvery === 0)
				await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
		}
		if (rule.jqlAddition?.enabled && active()) {
			result.counts.created = 0;
			const sources: JqlAdditionSource[] = [];
			for (const row of rule.jqlAddition.rows) {
				try {
					sources.push(...captureJqlAddition(this.plugin, { enabled: true, rows: [row] }));
				} catch {
					problem('jql-account-unavailable', undefined, row.connectionId);
				}
			}
			const current = (): boolean =>
				active() &&
				!isVaultConfigPath(this.plugin.app.vault, rule.folder) &&
				(rule.folder === ''
					? this.plugin.app.vault.getRoot()
					: this.plugin.app.vault.getAbstractFileByPath(rule.folder)) === folder;
			const dispatch = (context: RequestContext): void => {
				if (this.store.dispatchBlocked) throw new Error('automation-cooldown-save-failed');
				if (!current()) throw new Error('automation-folder-missing');
				if (dispatched >= automationPolicy.maxTargets) throw new Error('automation-target-limit');
				if (halted.has(JSON.stringify(context)) || this.store.notBefore(context) > Date.now())
					throw new Error('account-cooldown');
			};
			await runJqlAddition(
				this.plugin,
				sources,
				current,
				async (connectionId, key, allowed) => {
					const source = sources.find((value) => value.context.connectionId === connectionId)!;
					dispatch(source.context);
					const imported = await importFolderIssue(
						this.plugin,
						folder,
						rule.folder,
						source.context,
						key,
						allowed,
						() => dispatch(source.context),
						lateObservation(source.context),
					);
					dispatched++;
					if (imported.status && (imported.reason === 'mapping-failed' || !imported.reason))
						problem('related-read-failed', imported.path ?? key, connectionId);
					await observe(source.context, imported.status, imported.retryAfterAtUtc);
					return imported;
				},
				({ key, connectionId, result: imported }) => {
					if (imported.kind === 'existing') return;
					result.counts.discovered++;
					if (imported.kind === 'created') result.counts.created!++;
					else {
						result.counts[imported.kind]++;
						if (!imported.status || imported.reason !== 'mapping-failed')
							problem(imported.reason ?? 'jql-import-blocked', imported.path ?? key, connectionId);
					}
					progress({
						ruleId: rule.id,
						total: result.counts.discovered,
						processed:
							result.counts.local +
							result.counts.updated +
							result.counts.current +
							result.counts.skipped +
							result.counts.failed +
							(result.counts.created ?? 0),
					});
				},
				{
					beforeDispatch: (source) => dispatch(source.context),
					reportAfterCancellation: true,
					sourceError: async (error, source) => {
						if (this.store.dispatchBlocked) throw error;
						if (!active()) return;
						const failed = folderImportFailure(error);
						await observe(source.context, failed.status, failed.retryAfterAtUtc);
						problem(failed.reason ?? 'jql-search-failed', undefined, source.context.connectionId);
					},
				},
			);
		}
		result.counts.unprocessed =
			result.counts.discovered -
			result.counts.local -
			result.counts.updated -
			result.counts.current -
			result.counts.skipped -
			result.counts.failed -
			(result.counts.created ?? 0);
		result.finishedAtUtc = Date.now();
		result.kind = !active()
			? 'cancelled'
			: result.counts.skipped ||
				  result.counts.failed ||
				  result.counts.unprocessed ||
				  result.problems.length ||
				  result.omittedProblems
				? result.counts.discovered
					? 'partial'
					: 'failed'
				: 'success';
		return result;
	}
}
