import type JiraPlugin from '../main';
import type { JiraIssue } from '../interfaces';
import type { IssueRef, ExactNoteIdentity } from '../interfaces/kanban';
import {
	captureKanbanNote,
	canonicalStatus,
	readKanbanFrontmatter,
	parseKanbanFrontmatter,
	validateKanbanIdentity,
	writeKanbanProperties,
	verifyKanbanProperties,
	type KanbanEnvironment,
} from '../file_operations/kanbanMove';
import { fetchIssue, fetchIssueFields } from '../api/issues';
import { getKanbanCoordinator, kanbanProblem } from './moveService';
import {
	isLocalScalar,
	kanbanMappings,
	kanbanMappingSignature,
	mapSingleJiraToLocal,
	updateJiraToLocal,
	captureRegularSyncFile,
} from '../tools/mapObsidianJiraFields';
import type { PendingSyncStore } from './pendingSyncStore';
import { RefreshBaselines, refreshHash, remoteUpdated, type RefreshBaselineBatch } from './refreshBaselines';
import { IncrementalRefreshRun } from './incrementalRefresh';
import { getPropertyOwnership } from './moves/propertyOwnership';
import { mappingFunctionIdentity } from '../tools/convertFunctionString';
import { captureRequestContext } from '../tools/kanbanConnection';

export interface StatusRefreshTarget extends ExactNoteIdentity {
	ref: IssueRef | null;
}
export interface StatusRefreshResult {
	path: string;
	kind: 'updated' | 'current' | 'skipped' | 'failed';
	reason?: string;
	/** Verified baseline/search match: no full issue fetch or note projection was needed. */
	unchangedInJira?: true;
	/** Planning only: exact-note guards passed, but a full fetch is still required. */
	requiresRefresh?: true;
}

/** Explicit inbound status repair; never dispatches Jira mutations or pending recovery. */
export class StatusRefreshService {
	private readonly baselines: RefreshBaselines;
	createIncrementalRun(targets: readonly StatusRefreshTarget[]): IncrementalRefreshRun {
		return new IncrementalRefreshRun(this.plugin, targets);
	}
	createBaselineBatch(targets: readonly StatusRefreshTarget[], active: () => boolean): Promise<RefreshBaselineBatch> {
		const keys = new Set<string>();
		for (const target of targets) {
			if (!target.ref) continue;
			try {
				keys.add(
					JSON.stringify([
						captureRequestContext(this.plugin.settings.connections, target.ref.connectionId),
						target.path,
						target.fileCtime,
						target.ref.issueKey,
					]),
				);
			} catch {
				/* Invalid accounts remain ordinary skipped/failed refresh targets. */
			}
		}
		return this.baselines.begin(keys, active);
	}
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly environment: KanbanEnvironment,
		private readonly store: PendingSyncStore,
	) {
		this.baselines = new RefreshBaselines(plugin);
	}
	async refresh(
		target: StatusRefreshTarget,
		active: () => boolean,
		scope: 'status' | 'all' = 'status',
		incremental?: IncrementalRefreshRun,
		batch?: RefreshBaselineBatch,
		prepareOnly = false,
	): Promise<StatusRefreshResult> {
		const skipped = (reason: string): StatusRefreshResult => ({ path: target.path, kind: 'skipped', reason });
		const ref = target.ref;
		if (!ref) return skipped(scope === 'all' ? 'note-not-jira-bound' : 'note-connection-changed');
		const pending = (): boolean =>
			this.store.isPending(ref) || this.store.pending().some((entry) => entry.filePath === target.path);
		try {
			const result = await getKanbanCoordinator(this.plugin).run(ref, async (): Promise<StatusRefreshResult> => {
				if (!active()) return skipped('stale-source');
				this.store.assertWritable();
				if (pending()) return skipped('issue-already-pending');
				const source = this.environment.resolveSource(ref);
				if (!source || source.file.path !== target.path || source.file.stat.ctime !== target.fileCtime)
					return skipped('source-membership-changed');
				const capture = await captureKanbanNote(
					this.plugin,
					this.environment,
					ref,
					source.config.fields.status,
				);
				if (capture.keyProperty === capture.statusProperty) return skipped('field-read-only');
				if (capture.fileCtime !== target.fileCtime || capture.file.path !== target.path)
					return skipped('note-missing-or-reused');
				if (scope === 'all') {
					incremental?.assertContext(capture.context);
					const syncPolicy = (): string =>
						JSON.stringify([
							this.plugin.settings.fetchIssue.expand,
							Object.keys(getPropertyOwnership(this.plugin).state().properties).sort(),
						]);
					const signature = (): string =>
						JSON.stringify([
							kanbanMappingSignature(
								this.plugin,
								Object.keys(kanbanMappings(this.plugin)),
								capture.context.apiVersion,
								capture.keyProperty,
							),
							syncPolicy(),
						]);
					const mappings = signature();
					const original = await this.plugin.app.vault.read(capture.file);
					validateKanbanIdentity(this.plugin, this.environment, capture, parseKanbanFrontmatter(original));
					if (signature() !== mappings) throw new Error('mapping-changed');
					const baselines = batch ?? this.baselines;
					const baselineKey = JSON.stringify([capture.context, target.path, target.fileCtime, ref.issueKey]);
					const contractInput = JSON.stringify([
						'full-refresh-v2',
						capture.keyProperty,
						capture.statusProperty,
						syncPolicy(),
						Object.entries(kanbanMappings(this.plugin))
							.sort(([a], [b]) => a.localeCompare(b))
							.map(([key, mapping]) => [
								key,
								mapping.jiraFieldName,
								mappingFunctionIdentity(mapping.fromJira),
								mappingFunctionIdentity(mapping.toJira),
							]),
					]);
					const contract = incremental
						? await incremental.contractHash(contractInput)
						: await refreshHash(contractInput);
					const baseline = baselines.get(baselineKey);
					if (
						incremental &&
						baseline &&
						contract &&
						baseline.contract === contract &&
						baseline.contentHash === (await refreshHash(original)) &&
						!this.store.outdated().some((entry) => entry.filePath === target.path)
					) {
						const updated = await incremental.updated(capture.context, ref.issueKey, active);
						// Revalidate after search, including user edits while awaiting the batch.
						if (!active() || pending()) return skipped('stale-source');
						this.store.assertWritable();
						const current = await this.plugin.app.vault.read(capture.file);
						if (!active() || pending()) return skipped('stale-source');
						this.store.assertWritable();
						validateKanbanIdentity(this.plugin, this.environment, capture, parseKanbanFrontmatter(current));
						if (signature() !== mappings) throw new Error('mapping-changed');
						if (current !== original) throw new Error('note-action-stale');
						if (updated === baseline.updated) {
							if (batch) await batch.put(baseline, active);
							return { path: target.path, kind: 'current', unchangedInJira: true };
						}
					}
					if (prepareOnly) return { path: target.path, kind: 'current', requiresRefresh: true };
					await baselines.forget(baselineKey);
					if (!active()) return skipped('stale-source');
					const issue = await fetchIssue(this.plugin, ref.issueKey, capture.context, ['*all']);
					if (issue.key !== ref.issueKey) throw new Error('note-key-or-roles-changed');
					if (!canonicalStatus(issue.fields.status)) throw new Error('canonical-status-unavailable');
					if (!active()) return skipped('stale-source');
					const committed = await updateJiraToLocal(
						this.plugin,
						capture.file,
						issue,
						captureRegularSyncFile(
							{
								...capture.context,
								issueKey: capture.issueKey,
								filePath: capture.file.path,
								fileCtime: capture.fileCtime,
								statusProperty: capture.statusProperty,
								mappingSignature: capture.statusMappingSignature,
								canonicalStatus: canonicalStatus(issue.fields.status) ?? undefined,
							},
							capture.file,
							capture.context,
						),
						(content, projected) => {
							if (!active()) throw new Error('stale-source');
							this.store.assertWritable();
							if (pending()) throw new Error('issue-already-pending');
							if (signature() !== mappings) throw new Error('mapping-changed');
							if (content !== original) throw new Error('note-action-stale');
							if (projected && projected[capture.keyProperty] !== capture.issueKey)
								throw new Error('note-key-or-roles-changed');
							validateKanbanIdentity(
								this.plugin,
								this.environment,
								capture,
								parseKanbanFrontmatter(content),
							);
						},
					);
					if (!(await this.store.clearOutdatedAfterRepair(capture, issue)))
						throw new Error('status-repair-unconfirmed');
					const readback = await this.plugin.app.vault.read(capture.file);
					const updated = remoteUpdated(issue.fields.updated);
					const contentHash =
						committed !== undefined && readback === committed ? await refreshHash(committed) : null;
					if (contract && updated && contentHash && active() && !pending() && signature() === mappings) {
						validateKanbanIdentity(
							this.plugin,
							this.environment,
							capture,
							parseKanbanFrontmatter(readback),
						);
						await baselines.put({ key: baselineKey, contract, updated, contentHash }, active);
					}
					return {
						path: target.path,
						kind: readback === original ? 'current' : 'updated',
					};
				}
				const before = await readKanbanFrontmatter(this.plugin, capture.file);
				validateKanbanIdentity(this.plugin, this.environment, capture, before);
				const previous = before[capture.statusProperty];
				if (previous !== undefined && previous !== null && !isLocalScalar(previous))
					return skipped('invalid-local-value');
				if (!active()) return skipped('stale-source');
				const response = await fetchIssueFields(this.plugin, ref.issueKey, ['status'], capture.context);
				if (!canonicalStatus(response.fields.status)) throw new Error('canonical-status-unavailable');
				if (!active()) return skipped('stale-source');
				this.store.assertWritable();
				if (pending()) return skipped('issue-already-pending');
				const frontmatter = await readKanbanFrontmatter(this.plugin, capture.file);
				validateKanbanIdentity(this.plugin, this.environment, capture, frontmatter);
				if (frontmatter[capture.statusProperty] !== previous) return skipped('local-status-changed');
				const issue = response as JiraIssue;
				const mapped = mapSingleJiraToLocal(
					capture.statusProperty,
					'status',
					issue,
					kanbanMappings(this.plugin),
					capture.context.apiVersion,
					frontmatter,
				);
				if (!isLocalScalar(mapped) || mapped === '') throw new Error('canonical-status-unavailable');
				// Recheck lifecycle/pending state inside the atomic writer as well as after GET.
				const environment: KanbanEnvironment = {
					resolveSource: (...args) =>
						active() && !pending() ? this.environment.resolveSource(...args) : null,
				};
				if (previous === mapped)
					await verifyKanbanProperties(this.plugin, environment, capture, {
						[capture.statusProperty]: mapped,
					});
				else
					await writeKanbanProperties(
						this.plugin,
						environment,
						capture,
						{ [capture.statusProperty]: mapped },
						{ [capture.statusProperty]: previous },
					);
				if (!(await this.store.clearOutdatedAfterRepair(capture, issue)))
					throw new Error('status-repair-unconfirmed');
				return { path: target.path, kind: previous === mapped ? 'current' : 'updated' };
			});
			return result ?? skipped('issue-busy');
		} catch (error) {
			return { path: target.path, kind: 'failed', reason: kanbanProblem(error) };
		}
	}
}
