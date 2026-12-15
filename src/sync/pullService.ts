import type JiraPlugin from '../main';
import type { TFile } from 'obsidian';
import type { RequestContext, RegularSyncEvidence } from '../interfaces/kanban';
import type { JiraIssue } from '../interfaces';
import { fetchIssue } from '../api/issues';
import { ScopedRequestError } from '../api/base';
import { ScopedAuthenticationError } from '../api/auth';
import { withIssueImport } from '../file_operations/issueImportCoordinator';
import { parseKanbanFrontmatter } from '../file_operations/kanbanMove';
import { automaticNoteIssueResolution } from '../tools/cacheUtils';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import {
	activeRelatedConfigs,
	projectJiraNote,
	updateJiraToLocal,
	JiraFieldMappingError,
	kanbanMappings,
	isLocalScalar,
} from '../tools/mapObsidianJiraFields';
import { readPendingKanbanEntries, readOutdatedKanbanEntries } from '../kanban/pendingSyncStore';
import { readCreationJournal } from '../kanban/creation/creationJournal';
import { RefreshBaselines, refreshHash, remoteUpdated } from '../kanban/refreshBaselines';
import { pullBaselineKey, pullContractInput, pullMappingSignature } from './pullEvidence';
import { relatedHttpObservation } from './relatedIssueResolver';

export interface PullTarget {
	file: TFile;
	path: string;
	fileCtime: number;
	issueKey: string;
	context: RequestContext;
}
export interface PullResult {
	path: string;
	kind: 'updated' | 'current' | 'skipped' | 'failed';
	reason?: string;
	status?: number;
	retryAfterAtUtc?: number;
}
export function hasActiveEditor(plugin: JiraPlugin, file: TFile): boolean {
	return (plugin.app.workspace.getLeavesOfType?.('markdown') ?? []).some((leaf) => {
		const view = leaf.view as unknown as { file?: TFile; getMode?: () => string };
		return view.file === file && view.getMode?.() !== 'preview';
	});
}
export function assertBackgroundJournals(
	plugin: JiraPlugin,
	target: Pick<PullTarget, 'context' | 'issueKey' | 'path'>,
): void {
	const matches = (entry: { filePath: string; connectionId: string; issueKey: string }): boolean =>
		entry.filePath === target.path ||
		(entry.connectionId === target.context.connectionId && entry.issueKey === target.issueKey);
	let pending: ReturnType<typeof readPendingKanbanEntries>, outdated: ReturnType<typeof readOutdatedKanbanEntries>;
	try {
		pending = readPendingKanbanEntries(plugin.settings.pendingKanbanSync);
		outdated = readOutdatedKanbanEntries(plugin.settings.outdatedKanbanStatus);
	} catch {
		throw new Error('pending-store-unavailable');
	}
	if (pending.some(matches)) throw new Error('issue-already-pending');
	if (outdated.some(matches)) throw new Error('note-outdated');
	if (
		readCreationJournal(plugin.settings.pendingKanbanCreation).some(
			(entry) =>
				entry.notePath === target.path ||
				(entry.context.connectionId === target.context.connectionId && entry.issueKey === target.issueKey),
		)
	)
		throw new Error('creation-pending');
}

/** Strict pull writer shared with explicit refresh adapters; UI observers are opt-in. */
export function commitPull(
	plugin: JiraPlugin,
	target: PullTarget,
	issue: JiraIssue,
	evidence: RegularSyncEvidence | undefined,
	guard: (content: string, projected?: Readonly<Record<string, unknown>>) => void,
	background = true,
	requireUnchanged = false,
	observe?: (error: unknown) => void,
): Promise<string | undefined> {
	return updateJiraToLocal(
		plugin,
		target.file,
		issue,
		evidence,
		guard,
		target.context,
		'strict',
		undefined,
		background ? { silent: true, skipUnchanged: true, requireUnchanged, notifyCompletion: false, observe } : {},
	);
}

export class PullService {
	private readonly baselines: RefreshBaselines;
	constructor(private readonly plugin: JiraPlugin) {
		this.baselines = new RefreshBaselines(plugin);
	}
	async refresh(
		target: PullTarget,
		active: () => boolean,
		beforeDispatch?: () => void,
		late?: (status: number, retry?: number) => void,
	): Promise<PullResult> {
		const http = relatedHttpObservation(late);
		const result = await this.pull(target, active, beforeDispatch, http.observe);
		return { ...result, ...http.finish() };
	}
	private async pull(
		target: PullTarget,
		active: () => boolean,
		beforeDispatch: (() => void) | undefined,
		observe: (error: unknown) => void,
	): Promise<PullResult> {
		const skipped = (reason: string): PullResult => ({ path: target.path, kind: 'skipped', reason });
		try {
			return await withIssueImport(this.plugin, target.context, target.issueKey, async () => {
				const signature = (): string => pullMappingSignature(this.plugin, target.context, 'key');
				const mapping = signature();
				const check = (content: string, projected?: Readonly<Record<string, unknown>>): void => {
					if (!active()) throw new Error('automation-rule-changed');
					resolveContextConnection(this.plugin.settings.connections, target.context);
					if (
						target.file.path !== target.path ||
						target.file.stat.ctime !== target.fileCtime ||
						this.plugin.app.vault.getFileByPath(target.path) !== target.file
					)
						throw new Error('note-missing-or-reused');
					if (hasActiveEditor(this.plugin, target.file)) throw new Error('note-being-edited');
					assertBackgroundJournals(this.plugin, target);
					const frontmatter = parseKanbanFrontmatter(content);
					const mappings = kanbanMappings(this.plugin);
					const keyRoles = Object.keys(frontmatter).filter(
						(property) => (mappings[property]?.jiraFieldName ?? property) === 'key',
					);
					const statusRoles = Object.keys(frontmatter).filter(
						(property) => (mappings[property]?.jiraFieldName ?? property) === 'status',
					);
					if (
						keyRoles.length !== 1 ||
						keyRoles[0] !== 'key' ||
						(statusRoles.length && (statusRoles.length !== 1 || statusRoles[0] !== 'status'))
					)
						throw new Error('pull-role-unavailable');
					const resolution = automaticNoteIssueResolution(this.plugin, target.file, frontmatter);
					if (
						frontmatter.key !== target.issueKey ||
						resolution.kind !== 'resolved' ||
						JSON.stringify(resolution.context) !== JSON.stringify(target.context)
					)
						throw new Error('note-scope-unproven');
					if (signature() !== mapping) throw new Error('mapping-changed');
					if (projected) {
						if (
							projected.key !== target.issueKey ||
							(projected.status !== undefined && !isLocalScalar(projected.status))
						)
							throw new Error('note-key-or-roles-changed');
						const projectedScope = automaticNoteIssueResolution(this.plugin, target.file, { ...projected });
						if (
							projectedScope.kind !== 'resolved' ||
							JSON.stringify(projectedScope.context) !== JSON.stringify(target.context)
						)
							throw new Error('note-scope-unproven');
					}
				};
				const original = await this.plugin.app.vault.read(target.file);
				check(original);
				const key = pullBaselineKey(target.context, target.path, target.fileCtime, target.issueKey);
				const contract = await refreshHash(pullContractInput(this.plugin, 'key', 'status'));
				const hash = await refreshHash(original);
				if (!contract || !hash) return skipped('safe-hash-unavailable');
				const baseline = this.baselines.get(key);
				if (baseline && baseline.contentHash !== hash) return skipped('locally-modified');
				if (baseline && baseline.contract !== contract) return skipped('pull-contract-changed');
				const beforeFetch = await this.plugin.app.vault.read(target.file);
				check(beforeFetch);
				if (beforeFetch !== original) return skipped('locally-modified');
				const issue = await fetchIssue(this.plugin, target.issueKey, target.context, ['*all'], () => {
					check(original);
					beforeDispatch?.();
				});
				const current = await this.plugin.app.vault.read(target.file);
				check(current);
				if (current !== original) return skipped('locally-modified');
				if (issue.key !== target.issueKey) throw new Error('note-key-or-roles-changed');
				assertJiraIssueResponse(issue, target.context, target.issueKey);
				if (!Object.keys(activeRelatedConfigs(this.plugin, original)).length) {
					const projected = projectJiraNote(this.plugin, original, issue, target.context.apiVersion);
					check(original, projected.frontmatter);
					if (!baseline && projected.content !== original) return skipped('initial-pull-required');
				}
				const committed = await commitPull(
					this.plugin,
					target,
					issue,
					undefined,
					(content, mapped) => {
						check(content, mapped);
						beforeDispatch?.();
						if (content !== original) throw new Error('locally-modified');
					},
					true,
					!baseline,
					observe,
				);
				const readback = await this.plugin.app.vault.read(target.file);
				check(readback);
				if (committed === undefined || readback !== committed) return skipped('commit-unverifiable');
				const updated = remoteUpdated(issue.fields.updated),
					contentHash = await refreshHash(committed);
				if (updated && contentHash) {
					const verified = await this.plugin.app.vault.read(target.file);
					check(verified);
					if (verified !== readback) return skipped('commit-unverifiable');
					await this.baselines.put({ key, contract, updated, contentHash }, () => {
						try {
							check(readback);
							return true;
						} catch {
							return false;
						}
					});
				}
				return { path: target.path, kind: committed === original ? 'current' : 'updated' };
			});
		} catch (error) {
			if (error instanceof ScopedRequestError)
				return {
					path: target.path,
					kind: 'failed',
					reason: 'pull-http-failed',
					status: error.status,
					retryAfterAtUtc: error.retryAfterAtUtc,
				};
			if (error instanceof ScopedAuthenticationError)
				return {
					path: target.path,
					kind: 'failed',
					reason: 'pull-auth-failed',
					status: error.status ?? 401,
					retryAfterAtUtc: error.retryAfterAtUtc,
				};
			if (error instanceof JiraFieldMappingError)
				return { path: target.path, kind: 'failed', reason: 'mapping-failed' };
			const safeReasons = [
				'issue-busy',
				'locally-modified',
				'mapping-changed',
				'note-being-edited',
				'note-scope-unproven',
				'issue-already-pending',
				'note-outdated',
				'creation-pending',
				'creation-journal-unavailable',
				'pending-store-unavailable',
				'automation-rule-changed',
				'note-missing-or-reused',
				'note-key-or-roles-changed',
				'pull-role-unavailable',
				'initial-pull-required',
				'account-cooldown',
			];
			const reason =
				error instanceof Error && safeReasons.includes(error.message) ? error.message : 'pull-failed';
			return { path: target.path, kind: reason === 'pull-failed' ? 'failed' : 'skipped', reason };
		}
	}
}
