import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import type { StatusRefreshTarget } from './statusRefresh';
import { baseRequest, ScopedRequestError } from '../api/base';
import { captureRequestContext, resolveContextConnection } from '../tools/kanbanConnection';
import { refreshHash, remoteUpdated } from './refreshBaselines';
import { isRecord } from './movePermissions';

const policy = { batchSize: 40, jqlLength: 1600 };

/** One manual invocation only: no metadata cache, global watermark or background work. */
export class IncrementalRefreshRun {
	private readonly groups = new Map<string, { context: RequestContext; batches: string[][] }>();
	private readonly checks = new Map<string[], Promise<Map<string, string>>>();
	private readonly failures = new Map<string, unknown>();
	private readonly contracts = new Map<string, Promise<string | null>>();
	constructor(
		private readonly plugin: JiraPlugin,
		targets: readonly StatusRefreshTarget[],
	) {
		for (const target of targets) {
			const ref = target.ref;
			if (!ref || !/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(ref.issueKey) || ref.issueKey.length > 128) continue;
			try {
				let group = this.groups.get(ref.connectionId);
				if (!group) {
					group = {
						context: captureRequestContext(plugin.settings.connections, ref.connectionId),
						batches: [[]],
					};
					this.groups.set(ref.connectionId, group);
				}
				if (group.batches.some((batch) => batch.includes(ref.issueKey))) continue;
				let batch = group.batches[group.batches.length - 1];
				if (batch.length >= policy.batchSize || [...batch, ref.issueKey].join(',').length > policy.jqlLength) {
					batch = [];
					group.batches.push(batch);
				}
				batch.push(ref.issueKey);
			} catch {
				// The ordinary exact-note guard reports missing/ambiguous connections.
			}
		}
	}
	contractHash(input: string): Promise<string | null> {
		let hash = this.contracts.get(input);
		if (!hash) {
			hash = refreshHash(input);
			this.contracts.set(input, hash);
		}
		return hash;
	}
	assertContext(context: RequestContext): void {
		const group = this.groups.get(context.connectionId);
		if (!group || JSON.stringify(group.context) !== JSON.stringify(context)) throw new Error('connection-changed');
		resolveContextConnection(this.plugin.settings.connections, group.context);
		if (this.failures.has(context.connectionId)) throw this.failures.get(context.connectionId);
	}
	async updated(context: RequestContext, issueKey: string, active: () => boolean): Promise<string | undefined> {
		this.assertContext(context);
		const group = this.groups.get(context.connectionId)!;
		const batch = group.batches.find((keys) => keys.includes(issueKey));
		if (!batch) return undefined;
		// A rejected promise stays cached: an unavailable account never fans out to per-note reads.
		let check = this.checks.get(batch);
		if (!check) {
			check = this.search(group.context, batch, active).catch((error) => {
				this.failures.set(context.connectionId, error);
				throw error;
			});
			this.checks.set(batch, check);
		}
		const result = await check;
		resolveContextConnection(this.plugin.settings.connections, group.context);
		if (!active()) throw new Error('stale-source');
		return result.get(issueKey);
	}
	private async search(context: RequestContext, keys: string[], active: () => boolean): Promise<Map<string, string>> {
		const enhanced = new URL(context.expectedBaseUrl).hostname.endsWith('.atlassian.net');
		const found = new Map<string, string>();
		const seen = new Set<string>();
		let nextPageToken: string | undefined;
		let startAt = 0;
		const tokens = new Set<string>();
		for (let page = 0; page <= keys.length; page++) {
			if (!active()) throw new Error('stale-source');
			const response: unknown = await baseRequest(
				this.plugin,
				'get',
				enhanced ? '/search/jql' : '/search',
				undefined,
				{
					jql: `key in (${keys.map((key) => `"${key}"`).join(',')}) ORDER BY key ASC`,
					fields: 'updated',
					maxResults: keys.length,
					...(enhanced ? (nextPageToken ? { nextPageToken } : {}) : { startAt }),
				},
				1,
				context,
			);
			if (!isRecord(response) || !Array.isArray(response.issues)) return this.invalid();
			for (const issue of response.issues) {
				if (
					!isRecord(issue) ||
					typeof issue.key !== 'string' ||
					!keys.includes(issue.key) ||
					seen.has(issue.key) ||
					!isRecord(issue.fields)
				)
					return this.invalid();
				seen.add(issue.key);
				const updated = remoteUpdated(issue.fields.updated);
				if (updated) found.set(issue.key, updated);
			}
			if (enhanced) {
				if (response.isLast === true) return found;
				if (
					typeof response.nextPageToken !== 'string' ||
					!response.nextPageToken ||
					tokens.has(response.nextPageToken) ||
					!response.issues.length
				)
					return this.invalid();
				nextPageToken = response.nextPageToken;
				tokens.add(nextPageToken);
			} else {
				if (
					response.startAt !== startAt ||
					typeof response.total !== 'number' ||
					!Number.isSafeInteger(response.total) ||
					response.total < 0 ||
					response.total > keys.length
				)
					return this.invalid();
				startAt += response.issues.length;
				if (startAt > response.total) return this.invalid();
				if (startAt >= response.total) return found;
				if (!response.issues.length) return this.invalid();
			}
		}
		return this.invalid();
	}
	private invalid(): never {
		throw new ScopedRequestError('blocked', 'invalid-jira-metadata');
	}
}
