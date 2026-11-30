import type { TFile } from 'obsidian';
import type JiraPlugin from '../main';
import type { JiraIssue } from '../interfaces';
import type {
	IssueRef,
	OutdatedStatusDiagnosticV1,
	PendingKanbanSyncV1,
	ReconcileResult,
	RegularSyncEvidence,
} from '../interfaces/kanban';
import type { JiraSettingsInterface } from '../settings/default';
import {
	captureKanbanNote,
	canonicalStatus,
	readKanbanFrontmatter,
	validateKanbanIdentity,
	verifyKanbanProperties,
	writeKanbanProperties,
	type KanbanEnvironment,
	type KanbanNoteCapture,
} from '../file_operations/kanbanMove';
import { fetchIssueFields } from '../api/issues';
import { ScopedRequestError } from '../api/base';
import { isRecord, isSupportedMoveField } from './movePermissions';
import { getKanbanCoordinator, kanbanProblem } from './moveService';
import {
	kanbanMappings,
	kanbanMappingSignature,
	mapSingleJiraToLocal,
	registerRegularSyncCompletion,
	regularSyncFile,
	regularSyncContext,
} from '../tools/mapObsidianJiraFields';
import { normalizeJiraBaseUrl, resolveContextConnection } from '../tools/kanbanConnection';

export interface PendingSyncOptions {
	onChange?: () => void;
	onProblem?: (reason: string) => void;
}
const pendingKeys = [
	'operationId',
	'connectionId',
	'expectedBaseUrl',
	'expectedAccount',
	'issueKey',
	'filePath',
	'fileCtime',
	'originBasePath',
	'originViewName',
	'localProperty',
	'jiraField',
	'statusProperty',
	'mappingSignature',
	'reason',
	'createdAt',
	'lastProblem',
];
const diagnosticKeys = [
	'connectionId',
	'expectedBaseUrl',
	'expectedAccount',
	'issueKey',
	'filePath',
	'fileCtime',
	'statusProperty',
	'mappingSignature',
	'observedLocalStatus',
	'observedJiraStatus',
	'observedAt',
];
const text = (value: unknown): value is string =>
	typeof value === 'string' &&
	value.length > 0 &&
	value.length <= 2048 &&
	Array.from(value).every((char) => char.charCodeAt(0) >= 32);
const property = (value: unknown): boolean => text(value) && !['__proto__', 'prototype', 'constructor'].includes(value);
const stamp = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const scopedKey = (value: { connectionId: string; issueKey: string }): string =>
	JSON.stringify([value.connectionId, value.issueKey]);
const diagnosticKey = (value: OutdatedStatusDiagnosticV1): string =>
	JSON.stringify([value.connectionId, value.issueKey, value.filePath, value.fileCtime]);

function validIdentity(value: Record<string, unknown>): boolean {
	try {
		return (
			text(value.connectionId) &&
			text(value.expectedBaseUrl) &&
			normalizeJiraBaseUrl(value.expectedBaseUrl) === value.expectedBaseUrl &&
			text(value.expectedAccount) &&
			text(value.issueKey) &&
			/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(value.issueKey) &&
			text(value.filePath) &&
			stamp(value.fileCtime) &&
			property(value.statusProperty) &&
			text(value.mappingSignature)
		);
	} catch {
		return false;
	}
}
function validPending(value: unknown): value is PendingKanbanSyncV1 {
	return (
		isRecord(value) &&
		Object.keys(value).every((key) => pendingKeys.includes(key)) &&
		validIdentity(value) &&
		text(value.operationId) &&
		text(value.originBasePath) &&
		text(value.originViewName) &&
		property(value.localProperty) &&
		text(value.jiraField) &&
		(value.jiraField === 'status' || isSupportedMoveField(value.jiraField)) &&
		['dispatching', 'outcome-unknown', 'local-sync-failed'].includes(String(value.reason)) &&
		stamp(value.createdAt) &&
		(value.lastProblem === undefined || text(value.lastProblem))
	);
}
function validDiagnostic(value: unknown): value is OutdatedStatusDiagnosticV1 {
	return (
		isRecord(value) &&
		Object.keys(value).every((key) => diagnosticKeys.includes(key)) &&
		validIdentity(value) &&
		typeof value.observedLocalStatus === 'string' &&
		value.observedLocalStatus.length <= 2048 &&
		canonicalStatus(value.observedJiraStatus) !== null &&
		stamp(value.observedAt)
	);
}
function entries<T>(value: unknown, validate: (entry: unknown) => entry is T, identity: (entry: T) => string): T[] {
	if (
		!isRecord(value) ||
		value.schemaVersion !== 1 ||
		!Array.isArray(value.entries) ||
		value.entries.length > 10000 ||
		!value.entries.every(validate)
	)
		throw new Error('unsupported-kanban-store');
	const result = value.entries as T[];
	if (new Set(result.map(identity)).size !== result.length) throw new Error('unsupported-kanban-store');
	return result;
}

/** Both stores publish only after serialized settings persistence; neither stores move intent. */
export function readPendingKanbanEntries(raw: unknown): PendingKanbanSyncV1[] {
	const pending = entries(raw, validPending, scopedKey);
	if (new Set(pending.map((entry) => entry.operationId)).size !== pending.length)
		throw new Error('unsupported-kanban-store');
	return structuredClone(pending);
}

export function readOutdatedKanbanEntries(raw: unknown): OutdatedStatusDiagnosticV1[] {
	return structuredClone(entries(raw, validDiagnostic, diagnosticKey));
}

export class PendingSyncStore {
	private lifecycleRegistered = false;
	constructor(
		readonly plugin: JiraPlugin,
		readonly environment: KanbanEnvironment,
		private readonly options: PendingSyncOptions = {},
	) {}
	pending(): PendingKanbanSyncV1[] {
		return readPendingKanbanEntries(this.plugin.settings.pendingKanbanSync);
	}
	outdated(): OutdatedStatusDiagnosticV1[] {
		return readOutdatedKanbanEntries(this.plugin.settings.outdatedKanbanStatus);
	}
	assertWritable(): void {
		this.pending();
		this.outdated();
	}
	isPending(ref: IssueRef): boolean {
		return this.pending().some((entry) => scopedKey(entry) === scopedKey(ref));
	}
	diagnostic(capture: KanbanNoteCapture): OutdatedStatusDiagnosticV1 | undefined {
		return this.outdated().find(
			(entry) =>
				entry.connectionId === capture.context.connectionId &&
				entry.issueKey === capture.issueKey &&
				entry.filePath === capture.file.path &&
				entry.fileCtime === capture.fileCtime,
		);
	}
	private async save(update: (settings: JiraSettingsInterface) => Partial<JiraSettingsInterface>): Promise<void> {
		try {
			await this.plugin.saveSettings(update);
		} catch {
			this.options.onProblem?.('kanban-persistence-failed');
			throw new Error('kanban-persistence-failed');
		}
		this.options.onChange?.();
	}
	async add(entry: PendingKanbanSyncV1): Promise<void> {
		if (!validPending(entry)) throw new Error('invalid-pending-entry');
		await this.save((settings) => {
			const current = readPendingKanbanEntries(settings.pendingKanbanSync);
			entries(settings.outdatedKanbanStatus, validDiagnostic, diagnosticKey);
			if (current.some((item) => scopedKey(item) === scopedKey(entry) || item.operationId === entry.operationId))
				throw new Error('issue-already-pending');
			return { pendingKanbanSync: { schemaVersion: 1, entries: [...current, structuredClone(entry)] } };
		});
	}
	async update(operationId: string, reason: PendingKanbanSyncV1['reason'], lastProblem: string): Promise<void> {
		await this.save((settings) => ({
			pendingKanbanSync: {
				schemaVersion: 1,
				entries: readPendingKanbanEntries(settings.pendingKanbanSync).map((entry) =>
					entry.operationId === operationId ? { ...entry, reason, lastProblem } : entry,
				),
			},
		}));
	}
	async remove(operationId: string): Promise<void> {
		await this.save((settings) => ({
			pendingKanbanSync: {
				schemaVersion: 1,
				entries: readPendingKanbanEntries(settings.pendingKanbanSync).filter(
					(entry) => entry.operationId !== operationId,
				),
			},
		}));
	}
	async recordOutdated(diagnostic: OutdatedStatusDiagnosticV1): Promise<void> {
		if (!validDiagnostic(diagnostic)) throw new Error('invalid-status-diagnostic');
		await this.save((settings) => {
			const current = entries(settings.outdatedKanbanStatus, validDiagnostic, diagnosticKey);
			return {
				outdatedKanbanStatus: {
					schemaVersion: 1,
					entries: [
						...current.filter((entry) => diagnosticKey(entry) !== diagnosticKey(diagnostic)),
						structuredClone(diagnostic),
					],
				},
			};
		});
	}
	private async removeDiagnostic(diagnostic: OutdatedStatusDiagnosticV1): Promise<void> {
		await this.save((settings) => ({
			outdatedKanbanStatus: {
				schemaVersion: 1,
				entries: entries(settings.outdatedKanbanStatus, validDiagnostic, diagnosticKey).filter(
					(entry) =>
						diagnosticKey(entry) !== diagnosticKey(diagnostic) ||
						entry.observedAt !== diagnostic.observedAt,
				),
			},
		}));
	}
	async confirmIssueDisappeared(capture: KanbanNoteCapture): Promise<void> {
		validateKanbanIdentity(
			this.plugin,
			this.environment,
			capture,
			await readKanbanFrontmatter(this.plugin, capture.file),
		);
		const diagnostic = this.diagnostic(capture);
		if (diagnostic) await this.removeDiagnostic(diagnostic);
	}
	async clearOutdatedAfterRepair(capture: KanbanNoteCapture, issue: JiraIssue): Promise<boolean> {
		const diagnostic = this.diagnostic(capture);
		if (!diagnostic) return true;
		if (
			this.isPending({
				connectionId: capture.context.connectionId,
				issueKey: capture.issueKey,
				filePath: capture.file.path,
			})
		)
			return false;
		if (
			diagnostic.expectedAccount !== capture.context.expectedAccount ||
			diagnostic.expectedBaseUrl !== capture.context.expectedBaseUrl ||
			diagnostic.statusProperty !== capture.statusProperty ||
			diagnostic.mappingSignature !== capture.statusMappingSignature ||
			!canonicalStatus(issue.fields.status)
		)
			return false;
		const frontmatter = await readKanbanFrontmatter(this.plugin, capture.file);
		validateKanbanIdentity(this.plugin, this.environment, capture, frontmatter);
		const mapped = mapSingleJiraToLocal(
			capture.statusProperty,
			'status',
			issue,
			kanbanMappings(this.plugin),
			capture.context.apiVersion,
			frontmatter,
		);
		if (mapped === null || mapped === '') return false;
		await verifyKanbanProperties(this.plugin, this.environment, capture, { [capture.statusProperty]: mapped });
		await this.removeDiagnostic(diagnostic);
		return true;
	}
	async observeRegularSync(file: TFile, evidence?: RegularSyncEvidence): Promise<void> {
		if (!evidence?.canonicalStatus || regularSyncFile(evidence) !== file || file.stat.ctime !== evidence.fileCtime)
			return;
		const ref = { connectionId: evidence.connectionId, issueKey: evidence.issueKey, filePath: file.path };
		await getKanbanCoordinator(this.plugin).run(ref, async () => {
			try {
				const context = regularSyncContext(evidence);
				if (!context) return;
				resolveContextConnection(this.plugin.settings.connections, context);
				const diagnostic = this.outdated().find(
					(entry) =>
						entry.connectionId === ref.connectionId &&
						entry.issueKey === ref.issueKey &&
						entry.filePath === file.path &&
						entry.fileCtime === evidence.fileCtime,
				);
				if (!diagnostic) return;
				const capture = await captureKanbanNote(
					this.plugin,
					this.environment,
					ref,
					`note.${evidence.statusProperty}`,
				);
				if (
					capture.file !== file ||
					capture.context.expectedAccount !== evidence.expectedAccount ||
					capture.context.expectedBaseUrl !== evidence.expectedBaseUrl ||
					capture.context.apiVersion !== evidence.apiVersion ||
					capture.statusMappingSignature !== evidence.mappingSignature ||
					evidence.mappingSignature !==
						kanbanMappingSignature(
							this.plugin,
							[capture.statusProperty],
							evidence.apiVersion,
							capture.keyProperty,
						)
				)
					return;
				const issue = {
					key: evidence.issueKey,
					fields: { status: evidence.canonicalStatus },
				} as unknown as JiraIssue;
				await this.clearOutdatedAfterRepair(capture, issue);
			} catch (error) {
				this.options.onProblem?.(kanbanProblem(error));
			}
		});
	}
	private async captureEntry(entry: PendingKanbanSyncV1): Promise<KanbanNoteCapture> {
		const capture = await captureKanbanNote(
			this.plugin,
			this.environment,
			{ connectionId: entry.connectionId, issueKey: entry.issueKey, filePath: entry.filePath },
			`note.${entry.localProperty}`,
			{ ...entry, recoveryOperationId: entry.operationId },
		);
		if (
			capture.fileCtime !== entry.fileCtime ||
			capture.context.expectedBaseUrl !== entry.expectedBaseUrl ||
			capture.context.expectedAccount !== entry.expectedAccount ||
			capture.jiraField !== entry.jiraField ||
			capture.statusProperty !== entry.statusProperty ||
			capture.mappingSignature !== entry.mappingSignature
		)
			throw new Error('pending-identity-changed');
		return capture;
	}
	private async reconcile(entry: PendingKanbanSyncV1): Promise<ReconcileResult> {
		let capture: KanbanNoteCapture | undefined;
		try {
			capture = await this.captureEntry(entry);
			const current = await fetchIssueFields(
				this.plugin,
				entry.issueKey,
				[...new Set(['status', entry.jiraField])],
				capture.context,
			);
			if (!canonicalStatus(current.fields.status)) throw new Error('canonical-status-unavailable');
			const issue = current as JiraIssue;
			const fm = await readKanbanFrontmatter(this.plugin, capture.file),
				mappings = kanbanMappings(this.plugin);
			const affected = mapSingleJiraToLocal(
				entry.localProperty,
				entry.jiraField,
				issue,
				mappings,
				capture.context.apiVersion,
				fm,
			);
			const status = mapSingleJiraToLocal(
				entry.statusProperty,
				'status',
				issue,
				mappings,
				capture.context.apiVersion,
				fm,
			);
			if (status === null || status === '') throw new Error('canonical-status-unavailable');
			await writeKanbanProperties(this.plugin, this.environment, capture, {
				[entry.localProperty]: affected,
				[entry.statusProperty]: status,
			});
			await this.remove(entry.operationId);
			try {
				await this.clearOutdatedAfterRepair(capture, issue);
			} catch (error) {
				this.options.onProblem?.(kanbanProblem(error));
			}
			return { kind: 'reconciled', journalId: entry.operationId, confirmedLocalValue: affected };
		} catch (error) {
			if (capture && error instanceof ScopedRequestError && error.status === 404) {
				try {
					await this.confirmIssueDisappeared(capture);
				} catch {
					this.options.onProblem?.('kanban-persistence-failed');
				}
			}
			const reason = kanbanProblem(error);
			try {
				await this.update(entry.operationId, entry.reason, reason);
			} catch {
				this.options.onProblem?.('kanban-persistence-failed');
			}
			return { kind: 'still-pending', journalId: entry.operationId, reason };
		}
	}
	async refreshPending(trigger: 'explicit' | 'scheduled'): Promise<ReconcileResult[]> {
		if (trigger !== 'explicit' && trigger !== 'scheduled') throw new Error('invalid-refresh-trigger');
		let pending: PendingKanbanSyncV1[];
		try {
			this.assertWritable();
			pending = this.pending();
		} catch (error) {
			this.options.onProblem?.(kanbanProblem(error));
			return [];
		}
		return Promise.all(
			pending.map(async (entry) => {
				const result = await getKanbanCoordinator(this.plugin).run(entry, async () => {
					const current = this.pending().find((item) => item.operationId === entry.operationId);
					if (!current)
						return {
							kind: 'reconciled' as const,
							journalId: entry.operationId,
							confirmedLocalValue: undefined,
						};
					try {
						return await (this.environment.withRecovery
							? this.environment.withRecovery(current, () => this.reconcile(current))
							: this.reconcile(current));
					} catch (error) {
						return {
							kind: 'still-pending' as const,
							journalId: entry.operationId,
							reason: kanbanProblem(error),
						};
					}
				});
				return result ?? { kind: 'still-pending' as const, journalId: entry.operationId, reason: 'issue-busy' };
			}),
		);
	}
	/** Call after plugin layout readiness; all subscriptions/timers belong to the plugin. */
	registerLifecycle(): void {
		if (this.lifecycleRegistered) return;
		this.lifecycleRegistered = true;
		this.plugin.register(
			registerRegularSyncCompletion(this.plugin, (file, evidence) => this.observeRegularSync(file, evidence)),
		);
		this.plugin.registerEvent(this.plugin.app.vault.on('modify', () => this.options.onChange?.()));
		if (typeof this.plugin.app.metadataCache.on === 'function')
			this.plugin.registerEvent(this.plugin.app.metadataCache.on('changed', () => this.options.onChange?.()));
		this.plugin.registerEvent(
			this.plugin.app.vault.on('rename', (file, oldPath) => {
				if (!('stat' in file)) return;
				void this.followRename(file as TFile, oldPath).catch(() =>
					this.options.onProblem?.('kanban-persistence-failed'),
				);
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('delete', (file) => {
				if (!('stat' in file)) return;
				void this.confirmNoteDisappeared(file as TFile).catch(() =>
					this.options.onProblem?.('kanban-persistence-failed'),
				);
			}),
		);
		this.plugin.registerInterval(
			window.setInterval(() => {
				void this.refreshPending('scheduled').catch(() => this.options.onProblem?.('reconciliation-failed'));
			}, 60000),
		);
	}
	private async followRename(file: TFile, oldPath: string): Promise<void> {
		await this.save((settings) => {
			const pending = readPendingKanbanEntries(settings.pendingKanbanSync),
				outdated = entries(settings.outdatedKanbanStatus, validDiagnostic, diagnosticKey);
			return {
				pendingKanbanSync: {
					schemaVersion: 1,
					entries: pending.map((entry) =>
						entry.filePath === oldPath && entry.fileCtime === file.stat.ctime
							? { ...entry, filePath: file.path }
							: entry,
					),
				},
				outdatedKanbanStatus: {
					schemaVersion: 1,
					entries: outdated.map((entry) =>
						entry.filePath === oldPath && entry.fileCtime === file.stat.ctime
							? { ...entry, filePath: file.path }
							: entry,
					),
				},
			};
		});
	}
	private async confirmNoteDisappeared(file: TFile): Promise<void> {
		if (this.plugin.app.vault.getFileByPath(file.path) === file) return;
		await this.save((settings) => ({
			outdatedKanbanStatus: {
				schemaVersion: 1,
				entries: entries(settings.outdatedKanbanStatus, validDiagnostic, diagnosticKey).filter(
					(entry) => entry.filePath !== file.path || entry.fileCtime !== file.stat.ctime,
				),
			},
		}));
	}
}
