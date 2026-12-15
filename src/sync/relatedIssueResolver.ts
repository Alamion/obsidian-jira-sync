import type JiraPlugin from '../main';
import type { JiraIssue } from '../interfaces';
import type { RequestContext } from '../interfaces/kanban';
import type { RelatedMappingConfigV1, RelatedSnapshotV1 } from '../interfaces/relatedIssueMapping';
import { fetchIssue, isCompletePullResponse } from '../api/issues';
import { fetchRelatedIssue } from '../api/relatedIssues';
import { ScopedRequestError } from '../api/base';
import { ScopedAuthenticationError } from '../api/auth';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { createLimiter } from '../tools/asyncLimiter';
import { relatedPolicy } from '../tools/relatedMappingConfig';
import { RelatedMappingFailure } from '../tools/relatedMappingContext';
import { discoverRelatedRelations, relatedRelationCount } from '../tools/relatedRelations';

interface ResolverLifecycle {
	active: boolean;
	limit: ReturnType<typeof createLimiter>;
}
const lifecycles = new WeakMap<JiraPlugin, ResolverLifecycle>();

export function initializeRelatedReads(plugin: JiraPlugin): void {
	lifecycle(plugin);
}

/** Preserve throttling even when an expression never consumes the failed alias. */
export function relatedHttpObservation(late?: (status: number, retry?: number) => void) {
	const result: { status?: number; retryAfterAtUtc?: number } = {};
	let finished = false;
	return {
		observe(error: unknown) {
			if (!(error instanceof ScopedRequestError || error instanceof ScopedAuthenticationError)) return;
			const status = error.status ?? (error instanceof ScopedAuthenticationError ? 401 : undefined);
			if (!status) return;
			if (finished) return late?.(status, error.retryAfterAtUtc);
			if (status === 429) {
				result.status = status;
				if (error.retryAfterAtUtc)
					result.retryAfterAtUtc = Math.max(result.retryAfterAtUtc ?? 0, error.retryAfterAtUtc);
			} else if (!result.status || (result.status !== 429 && [401, 403].includes(status))) result.status = status;
		},
		finish() {
			finished = true;
			return result;
		},
	};
}
function lifecycle(plugin: JiraPlugin): ResolverLifecycle {
	let state = lifecycles.get(plugin);
	if (!state) {
		state = { active: true, limit: createLimiter(relatedPolicy.physicalReads) };
		lifecycles.set(plugin, state);
		const captured = state;
		plugin.register(() => {
			captured.active = false;
		});
	}
	return state;
}
const failure = (error: unknown) =>
	error instanceof RelatedMappingFailure
		? error.code
		: error instanceof ScopedAuthenticationError
			? ('auth-failed' as const)
			: error instanceof ScopedRequestError && error.status
				? ('http-failed' as const)
				: ('transport-failed' as const);

/** One operation prepares all active records, so dedup and budgets are note-wide. */
export async function prepareRelatedIssues(
	plugin: JiraPlugin,
	main: JiraIssue,
	configs: Record<string, RelatedMappingConfigV1>,
	context: RequestContext,
	options: { current?(): void; observe?(error: unknown): void; deadlineMs?: number } = {},
): Promise<{ main: JiraIssue; snapshots: Record<string, RelatedSnapshotV1> }> {
	const state = lifecycle(plugin);
	const mainKey = main.key;
	const current = () => {
		if (!state.active) throw new RelatedMappingFailure('stale-context');
		resolveContextConnection(plugin.settings.connections, context);
		options.current?.();
	};
	current();
	if (!isCompletePullResponse(plugin, main, context))
		main = await fetchIssue(plugin, main.key, context, ['*all'], current);
	assertJiraIssueResponse(main, context, mainKey);
	current();
	const deadline = Date.now() + (options.deadlineMs ?? relatedPolicy.deadlineMs);
	let stopped: 'auth-failed' | 'http-failed' | undefined;
	const active = () => {
		current();
		if (Date.now() >= deadline) throw new RelatedMappingFailure('deadline');
	};
	const dispatch = () => {
		active();
		if (stopped) throw new RelatedMappingFailure(stopped);
	};
	const snapshots: Record<string, RelatedSnapshotV1> = Object.create(null);
	const candidates = new Map<string, { id?: string; promise?: Promise<JiraIssue> }>();
	const conflictingKeys = new Set<string>();
	const collections: Array<{
		source: RelatedSnapshotV1['sources'];
		alias: string;
		keys: string[];
		relationsByKey: Record<string, unknown[]>;
	}> = [];
	let relations = 0;
	const countedKinds = new Set<string>();
	for (const [field, config] of Object.entries(configs)) {
		const snapshot: RelatedSnapshotV1 = {
			schemaVersion: 1,
			policyRevision: relatedPolicy.revision,
			sources: Object.create(null),
		};
		snapshots[field] = snapshot;
		for (const source of config.sources) {
			try {
				active();
				if (!countedKinds.has(source.selector.kind)) {
					relations += relatedRelationCount(main.fields, source.selector.kind);
					countedKinds.add(source.selector.kind);
				}
				if (relations > relatedPolicy.relations) throw new RelatedMappingFailure('source-limit');
				const discovered = discoverRelatedRelations(main.fields, source.selector);
				for (const [key, id] of discovered.ids) {
					const existing = candidates.get(key);
					if (existing?.id && id && existing.id !== id) conflictingKeys.add(key);
					candidates.set(key, { ...existing, id: existing?.id ?? id });
				}
				if (candidates.size - Number(candidates.has(main.key)) > relatedPolicy.issues)
					throw new RelatedMappingFailure('source-limit');
				collections.push({
					source: snapshot.sources,
					alias: source.alias,
					keys: discovered.keys,
					relationsByKey: discovered.relationsByKey,
				});
			} catch (error) {
				snapshot.sources[source.alias] = { state: 'failed', reason: failure(error) };
			}
		}
	}
	// Shared input cannot be proved complete after an operation-wide overflow.
	if (
		candidates.size - Number(candidates.has(main.key)) > relatedPolicy.issues ||
		relations > relatedPolicy.relations
	) {
		for (const { source, alias } of collections) source[alias] = { state: 'failed', reason: 'source-limit' };
		return { main, snapshots };
	}
	let timer: ReturnType<typeof setTimeout> | undefined;
	const expired = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new RelatedMappingFailure('deadline')), Math.max(0, deadline - Date.now()));
	});
	const read = (key: string) => {
		const candidate = candidates.get(key)!;
		if (conflictingKeys.has(key)) return Promise.reject(new RelatedMappingFailure('identity-mismatch'));
		if (key === main.key)
			return candidate.id && candidate.id !== main.id
				? Promise.reject(new RelatedMappingFailure('identity-mismatch'))
				: Promise.resolve(main);
		return (candidate.promise ??= state.limit(async () => {
			dispatch();
			try {
				const result = await fetchRelatedIssue(plugin, key, context, active, dispatch);
				if (candidate.id && result.id !== candidate.id) throw new RelatedMappingFailure('identity-mismatch');
				return result;
			} catch (error) {
				if (error instanceof ScopedAuthenticationError) stopped = 'auth-failed';
				else if (
					options.observe &&
					error instanceof ScopedRequestError &&
					[401, 403, 429].includes(error.status ?? 0)
				)
					stopped = 'http-failed';
				options.observe?.(error);
				throw error;
			}
		}));
	};
	try {
		await Promise.all(
			collections.map(async ({ source, alias, keys, relationsByKey }) => {
				try {
					const settled = await Promise.race([Promise.allSettled(keys.map(read)), expired]);
					const issues = settled.map((entry) => {
						if (entry.status === 'rejected') throw entry.reason;
						return entry.value;
					});
					current();
					source[alias] = { state: 'ready', issues, relationsByKey };
				} catch (error) {
					source[alias] = { state: 'failed', reason: failure(error) };
				}
			}),
		);
	} finally {
		clearTimeout(timer);
	}
	current();
	return { main, snapshots };
}
