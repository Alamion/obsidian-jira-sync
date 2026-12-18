import type { RequestContext } from '../../interfaces/kanban';
import type { CreateField } from './createMetadata';
import type { CreationRecordV1 } from './creationJournal';
import { createIssuePayload } from './createFields';
import { isRecord } from '../boardConfig';
import { moveReasonCode } from '../moveMessages';
import { ScopedRequestError } from '../../api/base';

export interface JiraCreateIntent {
	record: CreationRecordV1;
	/** Keep the original captured credential guard, not the serializable journal copy. */
	context: RequestContext;
	metadata: readonly CreateField[];
	values: ReadonlyMap<string, unknown>;
}
export interface JiraCreateHost {
	locked?(key: string, context: RequestContext, run: () => Promise<JiraCreateResult>): Promise<JiraCreateResult>;
	current(intent: JiraCreateIntent): Promise<boolean>;
	fields(intent: JiraCreateIntent): Promise<CreateField[]>;
	begin(record: CreationRecordV1): Promise<void>;
	advance(
		operationId: string,
		change: Pick<CreationRecordV1, 'state'> & Partial<Pick<CreationRecordV1, 'issueKey' | 'noteCtime'>>,
	): Promise<void>;
	finish(operationId: string): Promise<void>;
	post(payload: { fields: Record<string, unknown> }, context: RequestContext): Promise<unknown>;
	read(issueKey: string, context: RequestContext): Promise<{ key: string; fields: Record<string, unknown> }>;
	materialize(
		intent: JiraCreateIntent,
		issue: { key: string; fields: Record<string, unknown> },
	): Promise<{ path: string; ctime: number; errors?: string[] }>;
	bind(intent: JiraCreateIntent, issueKey: string, note: { path: string; ctime: number }): Promise<boolean>;
}
export type JiraCreateResult =
	| { kind: 'blocked'; reason: string }
	| { kind: 'unknown'; operationId: string }
	| {
			kind: 'created-unbound';
			operationId: string;
			issueKey: string;
			reason: string;
			notePath?: string;
			errors?: string[];
	  }
	| { kind: 'confirmed'; operationId: string; issueKey: string; notePath: string };

/** One POST after durable intent; every post-dispatch error is a partial/unknown creation, never retry. */
export class JiraCreateService {
	private used = new Set<string>();
	private active = new Set<string>();
	constructor(private readonly host: JiraCreateHost) {}
	private async complete(
		intent: JiraCreateIntent,
		key: string,
		issue: Awaited<ReturnType<JiraCreateHost['read']>>,
	): Promise<JiraCreateResult> {
		const operationId = intent.record.operationId;
		const note = await this.host.materialize(intent, issue);
		const notePath = note.path;
		await this.host.advance(operationId, { state: 'note-created', issueKey: key, noteCtime: note.ctime });
		if (note.errors?.length)
			return {
				kind: 'created-unbound',
				operationId,
				issueKey: key,
				notePath,
				errors: note.errors,
				reason: 'mapping-failed',
			};
		if (!(await this.host.bind(intent, key, note)))
			return {
				kind: 'created-unbound',
				operationId,
				issueKey: key,
				notePath,
				reason: 'creation-binding-unconfirmed',
			};
		await this.host.finish(operationId);
		return { kind: 'confirmed', operationId, issueKey: key, notePath };
	}
	/** Explicit association/repair reads one issue and finishes local work; it never invokes post(). */
	async recover(input: JiraCreateIntent, key: string): Promise<JiraCreateResult> {
		const id = input.record.operationId;
		const scope = JSON.stringify([input.record.boardPath, input.record.boardCtime, input.record.viewId]);
		if (
			this.active.has(scope) ||
			!/^[A-Z][A-Z0-9_]*-\d+$/.test(key) ||
			(input.record.issueKey && input.record.issueKey !== key)
		)
			return { kind: 'blocked', reason: 'creation-already-pending' };
		this.active.add(scope);
		let remoteKnown = false;
		try {
			const run = async (): Promise<JiraCreateResult> => {
				if (!(await this.host.current(input))) return { kind: 'blocked', reason: 'creation-source-changed' };
				const issue = await this.host.read(key, input.context),
					fields = issue.fields;
				if (
					issue.key !== key ||
					!isRecord(fields.project) ||
					fields.project.id !== input.record.projectId ||
					!isRecord(fields.issuetype) ||
					fields.issuetype.id !== input.record.issueTypeId
				)
					return { kind: 'blocked', reason: 'creation-readback-mismatch' };
				remoteKnown = true;
				if (
					!isRecord(fields.status) ||
					typeof fields.status.id !== 'string' ||
					!fields.status.id.trim() ||
					(input.record.state !== 'note-created' &&
						input.record.initialStatusId !== undefined &&
						fields.status.id !== input.record.initialStatusId)
				)
					return {
						kind: 'created-unbound',
						operationId: id,
						issueKey: key,
						reason: 'creation-initial-status-mismatch',
					};
				if (!(await this.host.current(input))) return { kind: 'blocked', reason: 'creation-source-changed' };
				if (!input.record.issueKey) await this.host.advance(id, { state: 'created', issueKey: key });
				return this.complete(input, key, issue);
			};
			return await (this.host.locked ? this.host.locked(key, input.context, run) : run());
		} catch (error) {
			if (!remoteKnown) return { kind: 'blocked', reason: 'request-failed' };
			return {
				kind: 'created-unbound',
				operationId: id,
				issueKey: key,
				notePath: input.record.notePath,
				reason: moveReasonCode(error instanceof Error ? error.message : 'creation-binding-unconfirmed'),
			};
		} finally {
			this.active.delete(scope);
		}
	}
	async create(input: JiraCreateIntent): Promise<JiraCreateResult> {
		const record = structuredClone(input.record),
			id = record.operationId;
		const scope = JSON.stringify([record.boardPath, record.boardCtime, record.viewId]);
		if (this.used.has(id) || this.active.has(scope)) return { kind: 'blocked', reason: 'creation-already-pending' };
		// A stale callback cannot reuse an operation ID, even after confirmed cleanup.
		if (this.used.size >= 10000) return { kind: 'blocked', reason: 'creation-journal-unavailable' };
		this.used.add(id);
		this.active.add(scope);
		const intent: JiraCreateIntent = {
			record,
			context: input.context,
			metadata: structuredClone(input.metadata),
			values: new Map([...input.values].map(([key, value]) => [key, structuredClone(value)])),
		};
		let dispatched = false,
			issueKey: string | undefined;
		try {
			if (
				JSON.stringify(record.context) !== JSON.stringify(input.context) ||
				record.state !== 'dispatching' ||
				!(await this.host.current(intent))
			)
				return { kind: 'blocked', reason: 'creation-source-changed' };
			const current = await this.host.fields(intent);
			if (JSON.stringify(current) !== JSON.stringify(intent.metadata))
				return { kind: 'blocked', reason: 'creation-metadata-changed' };
			const payload = createIssuePayload(
				current,
				intent.values,
				record.projectId,
				record.issueTypeId,
				intent.context.apiVersion,
			);
			if (!(await this.host.current(intent))) return { kind: 'blocked', reason: 'creation-source-changed' };
			await this.host.begin(record);
			if (!(await this.host.current(intent))) {
				await this.host.finish(id);
				return { kind: 'blocked', reason: 'creation-source-changed' };
			}
			dispatched = true;
			const response = await this.host.post(payload, intent.context);
			if (!isRecord(response) || typeof response.key !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(response.key))
				throw new Error('creation-response-unknown');
			issueKey = response.key;
			await this.host.advance(id, { state: 'created', issueKey });
			const run = async (issueKey: string): Promise<JiraCreateResult> => {
				const issue = await this.host.read(issueKey, intent.context),
					fields = issue.fields;
				if (
					issue.key !== issueKey ||
					!isRecord(fields.project) ||
					fields.project.id !== record.projectId ||
					!isRecord(fields.issuetype) ||
					fields.issuetype.id !== record.issueTypeId
				)
					throw new Error('creation-readback-mismatch');
				if (
					!isRecord(fields.status) ||
					typeof fields.status.id !== 'string' ||
					!fields.status.id.trim() ||
					(record.initialStatusId !== undefined && fields.status.id !== record.initialStatusId)
				)
					return {
						kind: 'created-unbound',
						issueKey,
						operationId: id,
						reason: 'creation-initial-status-mismatch',
					};
				if (!(await this.host.current(intent)))
					return { kind: 'created-unbound', issueKey, operationId: id, reason: 'creation-source-changed' };
				return this.complete(intent, issueKey, issue);
			};
			const key = issueKey;
			return await (this.host.locked ? this.host.locked(key, intent.context, () => run(key)) : run(key));
		} catch (error) {
			if (!dispatched)
				return {
					kind: 'blocked',
					reason: moveReasonCode(error instanceof Error ? error.message : 'creation-journal-unavailable'),
				};
			if (!issueKey && error instanceof ScopedRequestError && error.outcome === 'rejected') {
				try {
					await this.host.finish(id);
					return { kind: 'blocked', reason: moveReasonCode(error.message) };
				} catch {
					/* Failed cleanup retains the durable possibly-sent record. */
				}
			}
			if (issueKey)
				return {
					kind: 'created-unbound',
					operationId: id,
					issueKey,
					notePath: record.notePath,
					reason: moveReasonCode(error instanceof Error ? error.message : 'creation-binding-unconfirmed'),
				};
			try {
				await this.host.advance(id, { state: 'unknown' });
			} catch {
				/* Durable dispatching record remains authoritative. */
			}
			return { kind: 'unknown', operationId: id };
		} finally {
			this.active.delete(scope);
		}
	}
}
