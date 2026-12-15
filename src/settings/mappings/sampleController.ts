import type JiraPlugin from '../../main';
import type { JiraIssue } from '../../interfaces';
import type { RequestContext } from '../../interfaces/kanban';
import { fetchIssue, isCompletePullResponse } from '../../api/issues';
import { ScopedRequestError } from '../../api/base';
import { ScopedAuthenticationError } from '../../api/auth';
import { captureRequestContext, resolveContextConnection } from '../../tools/kanbanConnection';
import { mappingAssistanceDelayMs } from './preview/policy';

export interface MappingSample {
	readonly issueKey: string;
	readonly connectionId: string;
	readonly connectionLabel: string;
	readonly apiVersion: '2' | '3';
	readonly fetchedAt: number;
	readonly sourceRevision: number;
	readonly fields: readonly string[];
	readonly expand: readonly string[];
	readonly issue: JiraIssue;
}
export interface MappingSampleState {
	readonly status: 'empty' | 'loading' | 'ready' | 'stale' | 'error';
	readonly generation: number;
	readonly sample?: MappingSample;
	readonly reason?: 'fetch-failed' | 'invalid-sample' | 'connection-changed' | 'source-changed';
	readonly httpStatus?: number;
	readonly authenticationFailed?: boolean;
}
interface SampleIntent {
	context: RequestContext;
	fields: readonly string[];
	expand: readonly string[];
	generation: number;
}
function freezeJson<T>(value: T): T {
	if (value && typeof value === 'object') {
		for (const child of Object.values(value)) freezeJson(child);
		Object.freeze(value);
	}
	return value;
}

/** One settings-session sample authority. Network operations retain captured intent across awaits. */
export class MappingSampleController {
	private value: MappingSampleState = Object.freeze({ status: 'empty', generation: 0 });
	private intent?: SampleIntent;
	private generation = 0;
	private revision = 0;
	private disposed = false;
	private listeners = new Set<() => void>();
	private selected?: { issueKey: string; connectionId: string };
	private fetchTimer?: number;
	private original?: JiraIssue;

	constructor(
		private readonly plugin: JiraPlugin,
		private readonly timers: Pick<Window, 'setTimeout' | 'clearTimeout'> = window,
	) {}

	get selection(): Readonly<{ issueKey: string; connectionId: string }> {
		return this.selected ?? { issueKey: '', connectionId: this.plugin.getCurrentConnection()?.connectionId ?? '' };
	}

	select(issueKey: string, connectionId: string): void {
		if (this.selected?.issueKey === issueKey && this.selected.connectionId === connectionId) return;
		this.selected = Object.freeze({ issueKey, connectionId });
		this.timers.clearTimeout(this.fetchTimer);
		this.invalidate();
	}

	schedule(issueKey: string, connectionId: string): void {
		this.select(issueKey, connectionId);
		this.timers.clearTimeout(this.fetchTimer);
		if (!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(issueKey)) return;
		const execute = this.prepare(issueKey, connectionId);
		this.fetchTimer = this.timers.setTimeout(() => {
			void execute();
		}, mappingAssistanceDelayMs);
	}

	get state(): MappingSampleState {
		if (this.value.status === 'ready' || this.value.status === 'loading') {
			try {
				if (this.intent) this.guard(this.intent);
			} catch {
				this.publish({
					status: 'stale',
					generation: ++this.generation,
					sample: this.value.sample,
					reason: 'source-changed',
				});
			}
		}
		return this.value;
	}

	get currentIssue(): JiraIssue | null {
		const state = this.state;
		return state.status === 'ready' ? state.sample!.issue : null;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private publish(state: MappingSampleState): void {
		this.value = Object.freeze(state);
		for (const listener of this.listeners) listener();
	}

	private guard(intent: SampleIntent): void {
		if (this.disposed || intent.generation !== this.generation) throw new Error('sample-superseded');
		resolveContextConnection(this.plugin.settings.connections, intent.context);
		if (
			JSON.stringify(intent.fields) !== JSON.stringify(this.plugin.settings.fetchIssue.fields) ||
			JSON.stringify(intent.expand) !== JSON.stringify(this.plugin.settings.fetchIssue.expand)
		)
			throw new Error('sample-source-changed');
	}

	prepare(
		issueKey: string,
		connectionId = this.plugin.getCurrentConnection()?.connectionId ?? '',
	): () => Promise<void> {
		if (this.disposed) return async () => {};
		this.selected = Object.freeze({ issueKey, connectionId });
		const generation = ++this.generation;
		const previous = this.value.sample;
		let intent: SampleIntent;
		try {
			if (!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(issueKey)) throw new Error('invalid-sample');
			intent = {
				context: captureRequestContext(this.plugin.settings.connections, connectionId),
				fields: Object.freeze([...this.plugin.settings.fetchIssue.fields]),
				expand: Object.freeze([...this.plugin.settings.fetchIssue.expand]),
				generation,
			};
			this.intent = intent;
			this.publish({ status: 'loading', generation, sample: previous });
		} catch {
			this.publish({ status: 'error', generation, sample: previous, reason: 'invalid-sample' });
			return async () => {};
		}
		let started = false;
		return async () => {
			if (started) return;
			started = true;
			await this.readSample(issueKey, intent, previous);
		};
	}

	async load(issueKey: string, connectionId = this.plugin.getCurrentConnection()?.connectionId ?? ''): Promise<void> {
		await this.prepare(issueKey, connectionId)();
	}

	/** Explicit related-fetch upgrade, with the same sample authority and captured config guards. */
	async ensureFull(current: () => void): Promise<{ issue: JiraIssue; context: RequestContext; revision: number }> {
		const sample = this.state.sample,
			intent = this.intent;
		if (this.state.status !== 'ready' || !sample || !intent) throw new Error('sample-unavailable');
		this.guard(intent);
		current();
		if (this.original && isCompletePullResponse(this.plugin, this.original, intent.context))
			return { issue: this.original, context: intent.context, revision: sample.sourceRevision };
		const read = await fetchIssue(this.plugin, sample.issueKey, intent.context, ['*all'], () => {
			this.guard(intent);
			current();
		});
		this.guard(intent);
		current();
		if (!read || read.key !== sample.issueKey || !read.fields) throw new Error('invalid-sample');
		this.original = read;
		const upgraded = Object.freeze({
			...sample,
			issue: freezeJson(JSON.parse(JSON.stringify(read)) as JiraIssue),
			fields: Object.freeze(['*all']),
			fetchedAt: Date.now(),
			sourceRevision: ++this.revision,
		});
		this.publish({ status: 'ready', generation: this.generation, sample: upgraded });
		return { issue: read, context: intent.context, revision: upgraded.sourceRevision };
	}

	private async readSample(issueKey: string, intent: SampleIntent, previous?: MappingSample): Promise<void> {
		const { generation, context } = intent;
		try {
			this.guard(intent);
			const read = await fetchIssue(this.plugin, issueKey, intent.context, intent.fields, () =>
				this.guard(intent),
			);
			if (this.disposed || generation !== this.generation) return;
			this.guard(intent);
			if (!read || read.key !== issueKey || !read.fields || typeof read.fields !== 'object')
				throw new Error('invalid-sample');
			const issue = freezeJson(JSON.parse(JSON.stringify(read)) as JiraIssue);
			this.original = read;
			const connection = resolveContextConnection(this.plugin.settings.connections, intent.context);
			const sample: MappingSample = Object.freeze({
				issue,
				issueKey,
				connectionId: context.connectionId,
				connectionLabel: connection.name,
				apiVersion: intent.context.apiVersion,
				fetchedAt: Date.now(),
				sourceRevision: ++this.revision,
				fields: intent.fields,
				expand: intent.expand,
			});
			this.publish({ status: 'ready', generation, sample });
		} catch (error) {
			if (this.disposed || generation !== this.generation) return;
			const code = error instanceof Error ? error.message : '';
			const reason = code === 'invalid-sample' ? 'invalid-sample' : 'fetch-failed';
			const httpStatus =
				error instanceof ScopedRequestError &&
				Number.isInteger(error.status) &&
				error.status! >= 400 &&
				error.status! <= 599
					? error.status
					: undefined;
			this.publish({
				status: 'error',
				generation,
				sample: previous,
				reason,
				httpStatus,
				authenticationFailed: error instanceof ScopedAuthenticationError || undefined,
			});
		}
	}

	invalidate(): void {
		if (this.disposed) return;
		this.publish({
			status: this.value.sample ? 'stale' : 'empty',
			generation: ++this.generation,
			sample: this.value.sample,
			reason: 'source-changed',
		});
	}

	clear(): void {
		this.original = undefined;
		this.timers.clearTimeout(this.fetchTimer);
		this.intent = undefined;
		this.publish({ status: 'empty', generation: ++this.generation });
	}

	dispose(): void {
		this.disposed = true;
		this.clear();
		this.listeners.clear();
	}
}
