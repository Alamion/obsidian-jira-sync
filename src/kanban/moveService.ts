import type JiraPlugin from '../main';
import type { JiraIssue } from '../interfaces';
import type {
	IssueRef,
	MoveRequest,
	MoveResult,
	OutdatedStatusDiagnosticV1,
	PendingKanbanSyncV1,
	Scalar,
	TargetPermission,
	ColumnDefinitionV2,
	BoardConfigV2,
} from '../interfaces/kanban';
import type { PendingSyncStore } from './pendingSyncStore';
import {
	captureKanbanNote,
	canonicalStatus,
	readKanbanFrontmatter,
	validateKanbanIdentity,
	writeKanbanProperties,
	type KanbanEnvironment,
	type KanbanNoteCapture,
	type KanbanSource,
} from '../file_operations/kanbanMove';
import {
	fetchAssignableUsers,
	fetchDetailedTransitions,
	fetchTransitionHints,
	fetchStatusHints,
	fetchIssueEditMetadata,
	fetchIssueFields,
	postIssueTransition,
	putIssueField,
} from '../api/issues';
import { ScopedRequestError } from '../api/base';
import { canRequestScopedMutation } from '../api/nodeMutationTransport';
import { ScopedAuthenticationError } from '../api/auth';
import { ConnectionContextError } from '../tools/kanbanConnection';
import { createLimiter } from '../tools/asyncLimiter';
import { NO_VALUE_ID, UNLISTED_ID } from './boardConfig';
import { getPropertyOwnership } from './moves/propertyOwnership';
import { indexStatusOffers, resolveStatusCandidates, statusRoutingPermission } from './moves/statusRouting';
import { boardRevisionsV2 } from './config/operationConfig';
import { transitionPayload, transitionInitialValues, type TransitionInput } from './transitionFields';
import {
	canonicalUser,
	evaluateFieldTarget,
	evaluateStatusTarget,
	isRecord,
	isSupportedMoveField,
	type TransitionOffer,
} from './movePermissions';
import {
	isLocalScalar,
	kanbanMappings,
	mapSingleJiraToLocal,
	mapSingleLocalToJira,
} from '../tools/mapObsidianJiraFields';

const problemCodes = new Set([
	'transition-input-changed',
	'creation-required-field',
	'creation-invalid-field',
	'v2-moves-not-ready',
	'local-stage-registry-unavailable',
	'property-reserved-local',
	'property-mapping-conflict',
	'property-pending-conflict',
	'local-property-not-owned',
	'ownership-disposed',
	'mutation-transport-unavailable',
	'field-read-only',
	'field-not-clearable',
	'invalid-local-value',
	'mapping-failed',
	'mapping-unavailable',
	'note-missing-or-reused',
	'source-membership-changed',
	'note-key-or-roles-changed',
	'mapping-changed',
	'note-connection-changed',
	'not-a-board-member',
	'invalid-write-properties',
	'persisted-value-mismatch',
	'frontmatter-unavailable',
	'unsupported-kanban-store',
	'invalid-pending-entry',
	'issue-already-pending',
	'invalid-status-diagnostic',
	'pending-identity-changed',
	'canonical-status-unavailable',
	'kanban-persistence-failed',
	'stale-source',
	'invalid-move-request',
	'invalid-target-column',
	'issue-busy',
	'transition-unavailable',
	'unbound-target',
	'ambiguous-status',
	'action-choice-required',
	'invalid-field-target',
	'ambiguous-field-target',
	'outdated-status-persistence-failed',
	'local-status-changed',
	'status-repair-unconfirmed',
]);
export function kanbanProblem(error: unknown): string {
	if (error instanceof ScopedRequestError) return error.detail ? `${error.reason}: ${error.detail}` : error.reason;
	if (error instanceof ScopedAuthenticationError) return `auth.${error.code}`;
	if (error instanceof ConnectionContextError) return error.reason;
	if (error instanceof Error && problemCodes.has(error.message)) return error.message;
	return 'kanban-operation-failed';
}

/** A plugin-wide lock covers queued work too, including GET-only reconciliation. */
export class KanbanIssueCoordinator {
	private readonly busy = new Set<string>();
	private readonly operations = new Set<string>();
	private readonly limit: ReturnType<typeof createLimiter>;
	constructor(concurrency = 3) {
		if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20)
			throw new Error('invalid-concurrency');
		this.limit = createLimiter(concurrency);
	}
	async run<T>(ref: Pick<IssueRef, 'connectionId' | 'issueKey'>, task: () => Promise<T>): Promise<T | undefined> {
		const key = JSON.stringify([ref.connectionId, ref.issueKey]);
		if (this.busy.has(key)) return undefined;
		this.busy.add(key);
		try {
			return await this.limit(task);
		} finally {
			this.busy.delete(key);
		}
	}
	claimOperation(id: string): boolean {
		if (this.operations.has(id)) return false;
		this.operations.add(id);
		if (this.operations.size > 1000) this.operations.delete(this.operations.values().next().value!);
		return true;
	}
}
const coordinators = new WeakMap<JiraPlugin, KanbanIssueCoordinator>();
export function getKanbanCoordinator(plugin: JiraPlugin, concurrency = 3): KanbanIssueCoordinator {
	let coordinator = coordinators.get(plugin);
	if (!coordinator) {
		coordinator = new KanbanIssueCoordinator(concurrency);
		coordinators.set(plugin, coordinator);
	}
	return coordinator;
}
interface Target {
	columnId: string;
	value: Scalar | null;
	statusId?: string;
	statusName?: string;
	bound?: boolean;
	jiraValue?: unknown;
	operationalRevision?: string;
	route?: {
		column: ColumnDefinitionV2;
		bindings: BoardConfigV2['jira']['statusBindings'];
		rules: BoardConfigV2['jira']['routing'];
	};
}
interface Validation {
	issue: JiraIssue;
	permission: TargetPermission;
	value?: unknown;
	transitionFields?: Record<string, unknown>;
	alreadyCurrent: boolean;
}

function fieldMatches(current: unknown, target: unknown): boolean {
	if (current === target) return true;
	return (
		isRecord(current) &&
		isRecord(target) &&
		Object.keys(target).length === 1 &&
		Object.entries(target).every(
			([key, value]) => ['id', 'accountId', 'name', 'key'].includes(key) && current[key] === value,
		)
	);
}

export class MoveService {
	constructor(
		readonly plugin: JiraPlugin,
		readonly environment: KanbanEnvironment,
		readonly store: PendingSyncStore,
	) {}
	private target(source: KanbanSource, id: string, capture: KanbanNoteCapture): Target {
		const config = source.boardConfigV2;
		if (config && capture.jiraField === 'status') {
			const columns = config.columnsByProperty[source.groupingProperty] ?? [],
				matches = columns.filter((column) => column.id === id);
			if ([UNLISTED_ID, NO_VALUE_ID].includes(id) || matches.length !== 1)
				throw new Error('invalid-target-column');
			return {
				columnId: id,
				value: null,
				operationalRevision: boardRevisionsV2(config).operational,
				route: structuredClone({
					column: { id, representedValues: matches[0].representedValues, label: '', collapsed: false },
					bindings: config.jira.statusBindings,
					rules: config.jira.routing,
				}),
			};
		}
		if (id === UNLISTED_ID) throw new Error('invalid-target-column');
		if (id === NO_VALUE_ID) {
			if (capture.jiraField === 'status') throw new Error('invalid-target-column');
			return {
				columnId: id,
				value: null,
				...(config ? { operationalRevision: boardRevisionsV2(config).operational } : {}),
			};
		}
		const columns = source.config.columnsByProperty[source.groupingProperty] ?? [];
		const matches = columns.filter((column) => column.id === id);
		if (
			matches.length !== 1 ||
			!isLocalScalar(matches[0].value) ||
			(typeof matches[0].value === 'string' && !matches[0].value.trim())
		)
			throw new Error('invalid-target-column');
		const value = matches[0].value;
		const bindings = source.config.fieldTargets.filter(
			(binding) =>
				binding.connectionId === capture.context.connectionId &&
				binding.property === source.groupingProperty &&
				binding.localValue === value,
		);
		if (bindings.length > 1) throw new Error('ambiguous-field-target');
		const binding = bindings[0];
		if (binding && binding.jiraField !== capture.jiraField) throw new Error('invalid-field-target');
		const statusId =
			capture.jiraField === 'status' && isRecord(binding?.jiraValue) && typeof binding.jiraValue.id === 'string'
				? binding.jiraValue.id
				: undefined;
		if (capture.jiraField === 'status' && typeof value !== 'string' && !statusId)
			throw new Error('invalid-target-column');
		return {
			columnId: id,
			value,
			statusId,
			statusName: typeof value === 'string' ? value : undefined,
			bound: !!binding,
			jiraValue: binding ? structuredClone(binding.jiraValue) : undefined,
			...(config ? { operationalRevision: boardRevisionsV2(config).operational } : {}),
		};
	}
	private async observeStatus(
		capture: KanbanNoteCapture,
		issue: JiraIssue,
	): Promise<OutdatedStatusDiagnosticV1 | undefined> {
		const retained = this.store.diagnostic(capture),
			status = canonicalStatus(issue.fields.status);
		if (!status) return retained;
		let local: unknown, mapped: unknown;
		try {
			const fm = await readKanbanFrontmatter(this.plugin, capture.file);
			validateKanbanIdentity(this.plugin, this.environment, capture, fm);
			local = fm[capture.statusProperty];
			mapped = mapSingleJiraToLocal(
				capture.statusProperty,
				'status',
				issue,
				kanbanMappings(this.plugin),
				capture.context.apiVersion,
				fm,
			);
		} catch {
			return retained;
		}
		if (!isLocalScalar(local) || !isLocalScalar(mapped) || local === '' || mapped === '' || local === mapped)
			return retained;
		const diagnostic: OutdatedStatusDiagnosticV1 = {
			connectionId: capture.context.connectionId,
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: capture.issueKey,
			filePath: capture.file.path,
			fileCtime: capture.fileCtime,
			statusProperty: capture.statusProperty,
			mappingSignature: capture.statusMappingSignature,
			observedLocalStatus: String(local),
			observedJiraStatus: status,
			observedAt: Date.now(),
		};
		try {
			await this.store.recordOutdated(diagnostic);
		} catch {
			throw Object.assign(new Error('outdated-status-persistence-failed'), { diagnostic });
		}
		return diagnostic;
	}
	private async validate(
		capture: KanbanNoteCapture,
		target: Target,
		generation: number,
		chosen?: string,
		chosenDestination?: string,
		localValue?: Scalar | null,
		input?: TransitionInput,
	): Promise<Validation> {
		const issue = await this.readCurrent(capture, !!target.route);
		await this.observeStatus(capture, issue);
		if (!canonicalStatus(issue.fields.status)) throw new Error('canonical-status-unavailable');
		if (capture.jiraField === 'status') {
			const status = canonicalStatus(issue.fields.status);
			if (!status) throw new Error('canonical-status-unavailable');
			if (target.route) {
				if (!!chosen !== !!chosenDestination) throw new Error('invalid-move-request');
				const issueType: unknown = issue.fields.issuetype;
				const context = {
					connectionId: capture.context.connectionId,
					issueKey: capture.issueKey,
					generation,
					issueTypeId: isRecord(issueType) && typeof issueType.id === 'string' ? issueType.id : undefined,
					localValue: isLocalScalar(localValue)
						? { kind: 'scalar' as const, value: localValue }
						: { kind: 'no-value' as const },
					statusBindings: target.route.bindings,
					currentStatusId: status.id,
					currentStatusName: status.name,
				};
				const choice =
					chosen && chosenDestination
						? { ...context, transitionId: chosen, statusId: chosenDestination }
						: undefined;
				const current = resolveStatusCandidates(target.route.column, context, [], target.route.rules, choice);
				if (current.state === 'already-current')
					return {
						issue,
						permission: statusRoutingPermission(target.columnId, current),
						alreadyCurrent: true,
					};
				const offers = await fetchDetailedTransitions(
					this.plugin,
					capture.issueKey,
					capture.context,
					generation,
				);
				const resolution = resolveStatusCandidates(
					target.route.column,
					context,
					offers,
					target.route.rules,
					choice,
				);
				const selected =
					resolution.candidates.find((c) => c.transitionId === chosen) ??
					(resolution.candidates.length === 1 ? resolution.candidates[0] : undefined);
				const fields = selected?.inputFields ?? [];
				const currentFields =
					fields.length && resolution.state === 'allowed'
						? (
								await fetchIssueFields(
									this.plugin,
									capture.issueKey,
									fields.map((field) => field.id),
									capture.context,
								)
							).fields
						: {};
				const transitionValues =
					resolution.state === 'allowed' && selected
						? transitionPayload(
								fields,
								input,
								capture.context.apiVersion,
								transitionInitialValues(fields, currentFields, capture.context.apiVersion),
							)
						: undefined;
				return {
					issue,
					permission: statusRoutingPermission(target.columnId, resolution),
					alreadyCurrent: false,
					transitionFields: transitionValues,
				};
			}
			const already = target.statusId ? status.id === target.statusId : status.name === target.statusName;
			if (already)
				return {
					issue,
					permission: { columnId: target.columnId, state: 'allowed', actionIds: [] },
					alreadyCurrent: true,
				};
			const offers = await fetchDetailedTransitions(this.plugin, capture.issueKey, capture.context, generation);
			const permission = evaluateStatusTarget(
				offers,
				{ columnId: target.columnId, statusId: target.statusId, statusName: target.statusName ?? '' },
				{ connectionId: capture.context.connectionId, issueKey: capture.issueKey, generation },
				chosen,
			);
			return { issue, permission, alreadyCurrent: false };
		}
		if (!isSupportedMoveField(capture.jiraField)) throw new Error('field-read-only');
		const metadata = await fetchIssueEditMetadata(this.plugin, capture.issueKey, capture.context);
		const converted = mapSingleLocalToJira(
			capture.localProperty,
			capture.jiraField,
			target.value,
			kanbanMappings(this.plugin),
			capture.context.apiVersion,
			target.value === null,
		);
		let value: unknown = target.bound ? target.jiraValue : converted[capture.jiraField];
		if (target.value === null) value = null;
		let users: Awaited<ReturnType<typeof fetchAssignableUsers>> = [];
		if (capture.jiraField === 'assignee' && value !== null) {
			const user = canonicalUser(value);
			if (!user) throw new Error('invalid-field-target');
			const query = user.kind === 'cloud' ? user.accountId : (user.name ?? user.key!);
			users = await fetchAssignableUsers(this.plugin, capture.issueKey, query, user.kind, capture.context);
		}
		const evaluated = evaluateFieldTarget(capture.jiraField, metadata[capture.jiraField], value, users);
		return {
			issue,
			value,
			alreadyCurrent: fieldMatches(issue.fields[capture.jiraField], value),
			permission: { columnId: target.columnId, state: evaluated.state, reason: evaluated.reason, actionIds: [] },
		};
	}
	async preflight(
		ref: IssueRef,
		targetColumnIds: readonly string[],
		publish?: (permissions: TargetPermission[]) => void,
		fresh = false,
	): Promise<TargetPermission[]> {
		const checking = targetColumnIds.map((columnId) => ({ columnId, state: 'checking' as const, actionIds: [] }));
		publish?.(checking);
		const blocked = (reason: string) =>
			targetColumnIds.map((columnId) => ({ columnId, state: 'blocked' as const, actionIds: [], reason }));
		let permissions: TargetPermission[];
		try {
			this.store.assertWritable();
			if (!canRequestScopedMutation()) throw new Error('mutation-transport-unavailable');
			if (this.store.isPending(ref)) throw new Error('issue-already-pending');
			permissions =
				(await getKanbanCoordinator(this.plugin).run(ref, async () => {
					const source = this.environment.resolveSource(ref);
					if (!source) throw new Error('not-a-board-member');
					if (source.boardConfigV2) return this.preflightV2(source, ref, targetColumnIds, fresh);
					const capture = await captureKanbanNote(
						this.plugin,
						this.environment,
						ref,
						source.groupingProperty,
					);
					// Share one current-state and permission fetch across all columns of a preflight.
					const targets = targetColumnIds.map((id): Target | TargetPermission => {
						try {
							return this.target(source, id, capture);
						} catch (error) {
							return { columnId: id, state: 'blocked', actionIds: [], reason: kanbanProblem(error) };
						}
					});
					const current = await this.readCurrent(capture);
					await this.observeStatus(capture, current as JiraIssue);
					if (!canonicalStatus(current.fields.status)) throw new Error('canonical-status-unavailable');
					if (capture.jiraField === 'status') {
						const offers: TransitionOffer[] = await fetchTransitionHints(
							this.plugin,
							capture.issueKey,
							capture.context,
							source.dataGeneration,
						);
						const status = canonicalStatus(current.fields.status);
						return targets.map((target) => {
							if ('state' in target) return target;
							if (
								status &&
								(target.statusId ? status.id === target.statusId : status.name === target.statusName)
							)
								return { columnId: target.columnId, state: 'allowed' as const, actionIds: [] };
							return evaluateStatusTarget(
								offers,
								{
									columnId: target.columnId,
									statusId: target.statusId,
									statusName: target.statusName ?? '',
								},
								{
									connectionId: ref.connectionId,
									issueKey: ref.issueKey,
									generation: source.dataGeneration,
								},
							);
						});
					}
					return Promise.all(
						targets.map(async (target) => {
							if ('state' in target) return target;
							try {
								return (await this.validate(capture, target, source.dataGeneration)).permission;
							} catch (error) {
								return {
									columnId: target.columnId,
									state: 'blocked' as const,
									actionIds: [],
									reason: kanbanProblem(error),
								};
							}
						}),
					);
				})) ?? blocked('issue-busy');
		} catch (error) {
			permissions = blocked(kanbanProblem(error));
		}
		publish?.(permissions);
		return permissions;
	}
	/** Read-only V2 routing. Dispatch always reacquires identity and fresh offers independently. */
	private async preflightV2(
		source: KanbanSource,
		ref: IssueRef,
		ids: readonly string[],
		fresh = false,
	): Promise<TargetPermission[]> {
		const config = structuredClone(source.boardConfigV2!);
		if (config.mode !== 'jira') throw new Error('v2-moves-not-ready');
		const generation = source.dataGeneration,
			revision = boardRevisionsV2(config).operational,
			property = source.groupingProperty;
		const capture = await captureKanbanNote(this.plugin, this.environment, ref, property);
		const fm = await readKanbanFrontmatter(this.plugin, capture.file),
			local = fm[capture.localProperty];
		const assertCurrent = async (): Promise<void> => {
			const currentFm = await readKanbanFrontmatter(this.plugin, capture.file);
			const current = validateKanbanIdentity(this.plugin, this.environment, capture, currentFm);
			if (
				!current.boardConfigV2 ||
				current.dataGeneration !== generation ||
				current.groupingProperty !== property ||
				boardRevisionsV2(current.boardConfigV2).operational !== revision ||
				currentFm[capture.localProperty] !== local ||
				this.store.isPending(ref)
			)
				throw new Error('stale-source');
		};
		await assertCurrent();
		if (capture.jiraField !== 'status') {
			const permissions = await Promise.all(
				ids.map(async (columnId) => {
					try {
						const target = this.target(source, columnId, capture);
						const actual =
							local === undefined || local === null || (typeof local === 'string' && !local.trim())
								? null
								: local;
						if (target.value === actual) return { columnId, state: 'allowed' as const, actionIds: [] };
						return (await this.validate(capture, target, generation)).permission;
					} catch (error) {
						return { columnId, state: 'blocked' as const, actionIds: [], reason: kanbanProblem(error) };
					}
				}),
			);
			await assertCurrent();
			return permissions;
		}
		const columns = config.columnsByProperty[property] ?? [];
		const targets = ids.map((columnId): ColumnDefinitionV2 | TargetPermission => {
			const matches = columns.filter((column) => column.id === columnId);
			if ([NO_VALUE_ID, UNLISTED_ID].includes(columnId) || matches.length !== 1)
				return { columnId, state: 'blocked', actionIds: [], reason: 'invalid-target-column' };
			return matches[0];
		});
		const isCurrent = (column: ColumnDefinitionV2): boolean =>
			isLocalScalar(local) && column.representedValues.some((value) => value === local);
		const needsOffers = targets.some((target) => !('state' in target) && !isCurrent(target));
		let offers: TransitionOffer[] = [],
			issueTypeId: string | undefined,
			currentStatus: ReturnType<typeof canonicalStatus> | undefined,
			currentFields: Record<string, unknown> | undefined;
		if (needsOffers) {
			const hints = await fetchStatusHints(this.plugin, capture.issueKey, capture.context, generation, fresh);
			const issue = hints.issue;
			if (fresh) currentFields = issue.fields;
			currentStatus = canonicalStatus(issue.fields.status);
			if (!currentStatus) throw new Error('canonical-status-unavailable');
			if (isRecord(issue.fields.issuetype) && typeof issue.fields.issuetype.id === 'string')
				issueTypeId = issue.fields.issuetype.id;
			await assertCurrent();
			offers = hints.offers;
		}
		await assertCurrent();
		const index = indexStatusOffers(
			{
				connectionId: ref.connectionId,
				issueKey: ref.issueKey,
				generation,
				statusBindings: config.jira.statusBindings,
			},
			offers,
		);
		return targets.map((target) => {
			if ('state' in target) return target;
			const resolution = resolveStatusCandidates(
				target,
				{
					connectionId: ref.connectionId,
					issueKey: ref.issueKey,
					generation,
					issueTypeId,
					currentStatusId: currentStatus?.id,
					currentStatusName: currentStatus?.name,
					currentFields,
					apiVersion: capture.context.apiVersion,
					localValue: isLocalScalar(local) ? { kind: 'scalar', value: local } : { kind: 'no-value' },
					statusBindings: config.jira.statusBindings,
				},
				index,
				config.jira.routing,
			);
			return statusRoutingPermission(target.id, resolution);
		});
	}
	private async readCurrent(capture: KanbanNoteCapture, issueType = false): Promise<JiraIssue> {
		try {
			return (await fetchIssueFields(
				this.plugin,
				capture.issueKey,
				[...new Set(['status', capture.jiraField, ...(issueType ? ['issuetype'] : [])])],
				capture.context,
			)) as JiraIssue;
		} catch (error) {
			if (error instanceof ScopedRequestError && error.status === 404) {
				validateKanbanIdentity(
					this.plugin,
					this.environment,
					capture,
					await readKanbanFrontmatter(this.plugin, capture.file),
				);
				await this.store.confirmIssueDisappeared(capture);
			}
			throw error;
		}
	}
	private journal(capture: KanbanNoteCapture, operationId: string): PendingKanbanSyncV1 {
		return {
			operationId,
			connectionId: capture.context.connectionId,
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: capture.issueKey,
			filePath: capture.file.path,
			fileCtime: capture.fileCtime,
			originBasePath: capture.originBasePath,
			originViewName: capture.originViewName,
			localProperty: capture.localProperty,
			jiraField: capture.jiraField,
			statusProperty: capture.statusProperty,
			mappingSignature: capture.mappingSignature,
			reason: 'dispatching',
			createdAt: Date.now(),
		};
	}
	private async pending(
		capture: KanbanNoteCapture,
		request: MoveRequest,
		cause: 'outcome-unknown' | 'local-sync-failed',
		reason: string,
		remoteConfirmed: boolean,
	): Promise<MoveResult> {
		try {
			await this.store.update(request.operationId, cause, reason);
		} catch {
			reason += '; kanban-persistence-failed';
		}
		return {
			kind: 'pending-sync',
			operationId: request.operationId,
			cause,
			journalId: request.operationId,
			reason,
			remoteConfirmed,
			outdatedStatus: this.store.diagnostic(capture),
		};
	}
	private checkRequest(request: MoveRequest): void {
		if (
			!isRecord(request) ||
			!isRecord(request.source) ||
			typeof request.operationId !== 'string' ||
			!/^[A-Za-z0-9_-]{1,128}$/.test(request.operationId) ||
			typeof request.source.connectionId !== 'string' ||
			typeof request.source.issueKey !== 'string' ||
			typeof request.source.filePath !== 'string' ||
			typeof request.groupingProperty !== 'string' ||
			typeof request.targetColumnId !== 'string' ||
			!Number.isInteger(request.dataGeneration) ||
			!(request.sourceValue === null || isLocalScalar(request.sourceValue)) ||
			[request.chosenTransitionId, request.chosenDestinationStatusId].some(
				(value) => value !== undefined && (typeof value !== 'string' || !value || value.length > 2048),
			)
		)
			throw new Error('invalid-move-request');
	}
	private async latest(capture: KanbanNoteCapture, request: MoveRequest, target: Target): Promise<void> {
		const fm = await readKanbanFrontmatter(this.plugin, capture.file);
		const source = validateKanbanIdentity(this.plugin, this.environment, capture, fm);
		const value = fm[capture.localProperty];
		const actual =
			value === undefined || value === null || (typeof value === 'string' && !value.trim()) ? null : value;
		if (
			source.groupingProperty !== request.groupingProperty ||
			source.dataGeneration !== request.dataGeneration ||
			actual !== request.sourceValue ||
			JSON.stringify(this.target(source, target.columnId, capture)) !== JSON.stringify(target)
		)
			throw new Error('stale-source');
	}
	async move(request: MoveRequest): Promise<MoveResult> {
		try {
			this.checkRequest(request);
		} catch (error) {
			return { kind: 'blocked', operationId: request?.operationId ?? '', reason: kanbanProblem(error) };
		}
		const result = await getKanbanCoordinator(this.plugin).run(request.source, () => this.moveLocked(request));
		return result ?? { kind: 'blocked', operationId: request.operationId, reason: 'issue-busy' };
	}
	private async moveLocked(request: MoveRequest): Promise<MoveResult> {
		let capture: KanbanNoteCapture | undefined;
		let dispatching = false,
			remoteConfirmed = false;
		let attempted = false;
		try {
			this.store.assertWritable();
			if (!canRequestScopedMutation()) throw new Error('mutation-transport-unavailable');
			if (this.store.isPending(request.source)) throw new Error('issue-already-pending');
			const source = this.environment.resolveSource(request.source);
			if (!source) throw new Error('not-a-board-member');
			if (source.boardConfigV2 && source.boardConfigV2.mode !== 'jira') throw new Error('v2-moves-not-ready');
			if (
				source.groupingProperty !== request.groupingProperty ||
				source.dataGeneration !== request.dataGeneration ||
				source.scopedIssueCount !== 1
			)
				throw new Error('stale-source');
			capture = await captureKanbanNote(this.plugin, this.environment, request.source, request.groupingProperty);
			const target = this.target(source, request.targetColumnId, capture);
			await this.latest(capture, request, target);
			if (
				target.route
					? target.route.column.representedValues.some((value) => value === request.sourceValue)
					: request.sourceValue === target.value
			)
				return { kind: 'no-op', operationId: request.operationId };
			if (!getKanbanCoordinator(this.plugin).claimOperation(request.operationId))
				throw new Error('invalid-move-request');
			const validation = await this.validate(
				capture,
				target,
				request.dataGeneration,
				request.chosenTransitionId,
				request.chosenDestinationStatusId,
				request.sourceValue,
				request.transitionInput,
			);
			if (validation.permission.state !== 'allowed')
				return {
					kind: 'blocked',
					operationId: request.operationId,
					reason: validation.permission.reason ?? 'transition-unavailable',
					outdatedStatus: this.store.diagnostic(capture),
				};
			if (validation.permission.actionIds.length > 1 && !request.chosenTransitionId)
				throw new Error('action-choice-required');
			await this.latest(capture, request, target);
			const dispatchCapture = capture;
			await getPropertyOwnership(this.plugin).withJiraDispatch(
				[capture.localProperty, capture.statusProperty],
				async () => {
					await this.latest(dispatchCapture, request, target);
					await this.store.add(this.journal(dispatchCapture, request.operationId));
				},
			);
			dispatching = true;
			await this.latest(capture, request, target);
			if (capture.jiraField === 'status') {
				const action = request.chosenTransitionId ?? validation.permission.actionIds[0];
				if (validation.permission.actionIds.length) {
					attempted = true;
					await postIssueTransition(
						this.plugin,
						capture.issueKey,
						action,
						capture.context,
						validation.transitionFields,
					);
				}
			} else if (!validation.alreadyCurrent) {
				attempted = true;
				await putIssueField(
					this.plugin,
					capture.issueKey,
					capture.jiraField,
					validation.value,
					capture.context,
				);
			}
			remoteConfirmed = true;
			const issue = await this.readCurrent(capture);
			if (capture.jiraField === 'status' && !canonicalStatus(issue.fields.status))
				throw new Error('canonical-status-unavailable');
			const fm = await readKanbanFrontmatter(this.plugin, capture.file);
			const value = mapSingleJiraToLocal(
				capture.localProperty,
				capture.jiraField,
				issue,
				kanbanMappings(this.plugin),
				capture.context.apiVersion,
				fm,
			);
			if (target.route) {
				const expected =
					validation.permission.candidates?.[0]?.statusId ??
					canonicalStatus(validation.issue.fields.status)?.id;
				if (
					canonicalStatus(issue.fields.status)?.id !== expected ||
					!target.route.column.representedValues.some((item) => item === value)
				)
					throw new Error('stale-source');
			}
			await writeKanbanProperties(this.plugin, this.environment, capture, { [capture.localProperty]: value });
			await this.store.remove(request.operationId);
			dispatching = false;
			try {
				await this.store.clearOutdatedAfterRepair(capture, issue);
			} catch {
				/* The independent warning survives its own cleanup failure. */
			}
			return {
				kind: 'success',
				operationId: request.operationId,
				confirmedLocalValue: value,
				outdatedStatus: this.store.diagnostic(capture),
			};
		} catch (error) {
			const reason = kanbanProblem(error);
			if (capture && dispatching) {
				if (remoteConfirmed) return this.pending(capture, request, 'local-sync-failed', reason, true);
				if (error instanceof ScopedRequestError && error.outcome === 'outcome-unknown')
					return this.pending(capture, request, 'outcome-unknown', reason, false);
				// Errors outside the classified scoped API boundary cannot establish non-application.
				const rejected = error instanceof ScopedRequestError && error.outcome === 'rejected';
				const blocked =
					!attempted ||
					error instanceof ConnectionContextError ||
					error instanceof ScopedAuthenticationError ||
					(error instanceof ScopedRequestError && error.outcome === 'blocked') ||
					(error instanceof Error && error.message === 'stale-source');
				if (!rejected && !blocked) return this.pending(capture, request, 'outcome-unknown', reason, false);
				try {
					await this.store.remove(request.operationId);
				} catch {
					return this.pending(
						capture,
						request,
						'outcome-unknown',
						reason + '; kanban-persistence-failed',
						false,
					);
				}
				return {
					kind: rejected ? 'rejected' : 'blocked',
					operationId: request.operationId,
					reason,
					outdatedStatus: this.store.diagnostic(capture),
				};
			}
			const failedDiagnostic =
				isRecord(error) && isRecord(error.diagnostic)
					? (error.diagnostic as unknown as OutdatedStatusDiagnosticV1)
					: undefined;
			return {
				kind: 'blocked',
				operationId: request.operationId,
				reason,
				outdatedStatus: failedDiagnostic ?? (capture ? this.store.diagnostic(capture) : undefined),
			};
		}
	}
	refreshPending(trigger: 'explicit' | 'scheduled') {
		return this.store.refreshPending(trigger);
	}
	async moveWithSubtasks(explicitRequests: readonly MoveRequest[]): Promise<MoveResult[]> {
		return Promise.all(explicitRequests.map((request) => this.move(request)));
	}
}
