import type JiraPlugin from '../main';
import type { JiraIssue } from '../interfaces';
import type { IssueRef, ExactNoteIdentity } from '../interfaces/kanban';
import {
	captureKanbanNote,
	canonicalStatus,
	readKanbanFrontmatter,
	validateKanbanIdentity,
	writeKanbanProperties,
	verifyKanbanProperties,
	type KanbanEnvironment,
} from '../file_operations/kanbanMove';
import { fetchIssueFields } from '../api/issues';
import { getKanbanCoordinator, kanbanProblem } from './moveService';
import { isLocalScalar, kanbanMappings, mapSingleJiraToLocal } from '../tools/mapObsidianJiraFields';
import type { PendingSyncStore } from './pendingSyncStore';

export interface StatusRefreshTarget extends ExactNoteIdentity {
	ref: IssueRef | null;
}
export interface StatusRefreshResult {
	path: string;
	kind: 'updated' | 'current' | 'skipped' | 'failed';
	reason?: string;
}

/** Explicit inbound status repair; never dispatches Jira mutations or pending recovery. */
export class StatusRefreshService {
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly environment: KanbanEnvironment,
		private readonly store: PendingSyncStore,
	) {}
	async refresh(target: StatusRefreshTarget, active: () => boolean): Promise<StatusRefreshResult> {
		const skipped = (reason: string): StatusRefreshResult => ({ path: target.path, kind: 'skipped', reason });
		const ref = target.ref;
		if (!ref) return skipped('note-connection-changed');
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
