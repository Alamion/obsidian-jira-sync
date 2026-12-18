import { TFile } from 'obsidian';
import { BoardActivityStore } from './boardActivity';
import { CreationJournal } from './creation/creationJournal';
import { parse } from 'yaml';
import type JiraPlugin from '../main';
import { TimekeepCards } from './integrations/timekeep';
import type {
	BoardConfigV1,
	BoardConfigV2,
	CardSnapshot,
	IssueRef,
	MoveResult,
	PendingKanbanSyncV1,
} from '../interfaces/kanban';
import type { KanbanEnvironment, KanbanOrigin, KanbanSource } from '../file_operations/kanbanMove';
import { getGrouping, isRecord, parseBoardConfig } from './boardConfig';
import { boardSourceRevision } from './config/savedOrigin';
import { PendingSyncStore } from './pendingSyncStore';
import { MoveService } from './moveService';
import { StatusRefreshService } from './statusRefresh';
import { resolveKanbanConnection } from '../tools/kanbanConnection';
import { isLocalCard } from '../tools/cacheUtils';
import { decodeBoardConfig } from './config/boardCodec';
import { resolveJiraMembershipV2 } from './config/jiraMembership';
import { jiraOperationConfigV2 } from './config/operationConfig';
import { getPropertyOwnership } from './moves/propertyOwnership';

interface SourceView {
	name: string;
	config(): BoardConfigV1;
	/** V2 origins must expose the untouched namespaced string, never effective/global presentation. */
	rawConfig?(): unknown;
	source(ref: IssueRef): Omit<KanbanSource, keyof KanbanOrigin> | null;
}
interface BaseDocument {
	file: TFile;
	value: Record<string, unknown>;
}
interface OriginCandidate {
	origin: KanbanOrigin;
	file: TFile;
}
export interface SavedBoardOriginV2 {
	basePath: string;
	baseCtime: number;
	viewName: string;
	raw: unknown;
	sourceRevision: string;
}
const originSaveTimeoutMs = 5_000;
const identity = (ref: Pick<IssueRef, 'connectionId' | 'issueKey'>): string =>
	JSON.stringify([ref.connectionId, ref.issueKey]);
const markdownFilter = /^file\.ext\s*==\s*"md"$/;
const folderFilter = /^file\.inFolder\(("(?:[^"\\]|\\.)*")\)$/;

/** Own shared UI state and exact origins; a closed view never falls back to the key cache. */
export class KanbanRuntime implements KanbanEnvironment {
	async confirmLocalBindings(bindings: readonly import('../interfaces/kanban').NoteJiraBindingV2[]) {
		if (!bindings.some((binding) => this.plugin.settings.localCardOrigins?.[binding.path] !== undefined)) return;
		await this.plugin.saveSettings((settings) => {
			const localCardOrigins = { ...settings.localCardOrigins };
			for (const binding of bindings) {
				const file = this.plugin.app.vault.getFileByPath(binding.path);
				if (file && file.stat.ctime === binding.fileCtime && isLocalCard(this.plugin, file))
					delete localCardOrigins[binding.path];
			}
			return { localCardOrigins };
		});
	}
	readonly store: PendingSyncStore;
	readonly service: MoveService;
	readonly statusRefresh: StatusRefreshService;
	readonly activity: BoardActivityStore;
	readonly creations: CreationJournal;
	readonly notices = new Map<
		string,
		{
			issueKey: string;
			result: MoveResult;
			waiting?: { view: SourceView; file: TFile; property: string; value: unknown };
		}
	>();
	private confirmations = new Map<string, number>();
	problem = '';
	private listeners = new Set<() => void>();
	private presentationListeners = new Set<() => void>();
	subscribePresentation(callback: () => void): () => void {
		this.presentationListeners.add(callback);
		return () => this.presentationListeners.delete(callback);
	}
	presentationChanged(): void {
		if (!this.disposed) this.presentationListeners.forEach((callback) => callback());
	}
	private views = new Set<SourceView>();
	private documents = new Map<string, BaseDocument>();
	/** Previous documents identify an in-flight read only; they cannot authorize source membership. */
	private readingDocuments = new Map<string, BaseDocument>();
	private originWaiters = new Set<() => void>();
	private pins = new Map<string, { source: SourceView; origin: KanbanOrigin }>();
	private busy = new Set<string>();
	private readonly uncertainNoteActions = new Set<string>();
	private disposed = false;
	private timekeepCards: TimekeepCards | null = null;
	getTimekeepCards(): TimekeepCards {
		return (this.timekeepCards ??= this.plugin.addChild(new TimekeepCards(this.plugin.app)));
	}
	private lifecycleRegistered = false;
	private reads = new Map<TFile, number>();
	private unavailableDocuments = new Set<TFile>();
	private recoveries = new Map<string, PendingKanbanSyncV1>();
	constructor(readonly plugin: JiraPlugin) {
		this.creations = new CreationJournal(plugin);
		const directory = plugin.manifest?.dir;
		this.activity = new BoardActivityStore(
			directory ? plugin.app.vault.adapter : undefined,
			directory ? `${directory}/kanban-activity.json` : undefined,
		);
		plugin.register(() => this.activity.dispose());
		this.store = new PendingSyncStore(plugin, this, {
			onChange: () => this.storeChanged(),
			onProblem: (reason) => {
				this.problem = reason;
				this.emit();
			},
		});
		this.service = new MoveService(plugin, this, this.store);
		this.statusRefresh = new StatusRefreshService(plugin, this, this.store);
		plugin.register(() => {
			this.disposed = true;
			for (const check of this.originWaiters) check();
			this.listeners.clear();
			this.presentationListeners.clear();
			this.views.clear();
			this.documents.clear();
			this.readingDocuments.clear();
			this.pins.clear();
			this.reads.clear();
			this.busy.clear();
			for (const timer of this.confirmations.values()) window.clearTimeout(timer);
			this.confirmations.clear();
			this.notices.clear();
			this.recoveries.clear();
			this.unavailableDocuments.clear();
		});
	}
	private storeChanged(): void {
		try {
			const pending = this.store.pending();
			for (const [key, notice] of this.notices) {
				if (notice.result.kind === 'pending-sync' && !pending.some((entry) => identity(entry) === key))
					this.notices.set(key, {
						issueKey: notice.issueKey,
						result: {
							kind: 'success',
							operationId: notice.result.operationId,
							confirmedLocalValue: undefined,
						},
					});
			}
		} catch {
			this.problem = 'unsupported-kanban-store';
		}
		this.emit();
	}

	subscribe(callback: () => void): () => void {
		this.listeners.add(callback);
		return () => this.listeners.delete(callback);
	}
	private emit(): void {
		if (!this.disposed) {
			for (const check of this.originWaiters) check();
			for (const callback of this.listeners) callback();
		}
	}
	registerView(view: SourceView): () => void {
		this.views.add(view);
		return () => {
			this.views.delete(view);
			for (const [key, notice] of this.notices) if (notice.waiting?.view === view) this.confirm(key);
			this.emit();
		};
	}
	async registerLifecycle(): Promise<void> {
		if (this.disposed || this.lifecycleRegistered) return;
		this.lifecycleRegistered = true;
		const read = async (file: TFile): Promise<void> => {
			if (file.extension !== 'base') return;
			const path = file.path;
			const previous = this.documents.get(path) ?? this.readingDocuments.get(path);
			this.readingDocuments.set(path, previous?.file === file ? previous : { file, value: {} });
			this.documents.delete(path);
			this.unavailableDocuments.add(file);
			const revision = (this.reads.get(file) ?? 0) + 1;
			this.reads.set(file, revision);
			try {
				const value: unknown = parse(await this.plugin.app.vault.read(file));
				if (
					!this.disposed &&
					this.reads.get(file) === revision &&
					file.path === path &&
					this.plugin.app.vault.getFileByPath(path) === file &&
					isRecord(value)
				) {
					this.documents.set(path, { file, value });
					this.unavailableDocuments.delete(file);
				}
			} catch {
				/* Unreadable origins cannot authorize a write. */
			}
			if (this.reads.get(file) === revision && this.readingDocuments.get(path)?.file === file)
				this.readingDocuments.delete(path);
			this.emit();
		};
		this.plugin.registerEvent(
			this.plugin.app.vault.on('modify', (file) => {
				if (file instanceof TFile) void read(file);
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('create', (file) => {
				if (file instanceof TFile) void read(file);
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('delete', (file) => {
				this.documents.delete(file.path);
				this.readingDocuments.delete(file.path);
				if (file instanceof TFile) {
					this.reads.delete(file);
					this.unavailableDocuments.delete(file);
				}
				this.emit();
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('rename', (file, oldPath) => {
				this.documents.delete(oldPath);
				this.readingDocuments.delete(oldPath);
				if (file instanceof TFile) void read(file);
			}),
		);
		await Promise.all(
			this.plugin.app.vault
				.getFiles()
				.filter((file) => file.extension === 'base')
				.map(read),
		);
		if (!this.disposed) {
			this.store.registerLifecycle();
			this.emit();
		}
	}
	private viewSignature(view: SourceView): string {
		return view.rawConfig ? JSON.stringify(['raw', view.rawConfig()]) : JSON.stringify(view.config());
	}
	private relatedView(view: SourceView, saved: Record<string, unknown>): boolean {
		if (saved.type !== 'jira-kanban') return false;
		if (view.rawConfig) {
			const current = decodeBoardConfig(view.rawConfig()),
				candidate = decodeBoardConfig(saved.jiraKanban);
			if (current.kind === 'v2' && candidate.kind === 'v2' && current.config.viewId && candidate.config.viewId)
				return current.config.viewId === candidate.config.viewId;
		}
		return saved.name === view.name;
	}
	private origin(view: SourceView): KanbanOrigin | null {
		if (
			view.rawConfig &&
			[...this.unavailableDocuments].some((file) => this.plugin.app.vault.getFileByPath(file.path) === file)
		)
			return null;
		// A document being reread may still be an alternative origin. Its removal from
		// documents cannot turn an ambiguous source into an authorized unique source.
		for (const [path, document] of this.readingDocuments) {
			if (this.plugin.app.vault.getFileByPath(path) !== document.file) continue;
			if (
				!Array.isArray(document.value.views) ||
				document.value.views.some((saved) => isRecord(saved) && this.relatedView(view, saved))
			)
				return null;
		}
		const matches: KanbanOrigin[] = [];
		const raw = view.rawConfig?.(),
			v2 = view.rawConfig ? decodeBoardConfig(raw) : null;
		if (view.rawConfig && v2?.kind !== 'v2') return null;
		if (v2?.kind === 'v2' && this.originCandidates(view).length !== 1) return null;
		for (const [path, document] of this.documents) {
			if (this.plugin.app.vault.getFileByPath(path) !== document.file || !Array.isArray(document.value.views))
				continue;
			for (const saved of document.value.views) {
				if (!isRecord(saved) || saved.type !== 'jira-kanban' || saved.name !== view.name) continue;
				if (v2?.kind === 'v2') {
					if (
						saved.jiraKanban === raw &&
						JSON.stringify(jiraOperationConfigV2(v2.config)) === JSON.stringify(view.config())
					)
						matches.push({ originBasePath: path, originViewName: view.name });
					continue;
				}
				const parsed = parseBoardConfig(saved.jiraKanban);
				if (!parsed.readOnly && JSON.stringify(parsed.config) === JSON.stringify(view.config()))
					matches.push({ originBasePath: path, originViewName: view.name });
			}
		}
		return matches.length === 1 ? matches[0] : null;
	}
	private originCandidates(view: SourceView): OriginCandidate[] {
		const candidates: OriginCandidate[] = [];
		for (const [path, document] of new Map([...this.readingDocuments, ...this.documents])) {
			if (this.plugin.app.vault.getFileByPath(path) !== document.file) continue;
			if (!Array.isArray(document.value.views)) {
				if (view.rawConfig)
					candidates.push({
						origin: { originBasePath: path, originViewName: view.name },
						file: document.file,
					});
				continue;
			}
			for (const saved of document.value.views)
				if (isRecord(saved) && this.relatedView(view, saved))
					candidates.push({
						origin: { originBasePath: path, originViewName: String(saved.name) },
						file: document.file,
					});
		}
		return candidates;
	}
	/** Capture only a unique saved native view; current workspace focus is never origin evidence. */
	captureBoardOrigin(view: SourceView, raw: unknown): SavedBoardOriginV2 | null {
		if (this.disposed || !this.views.has(view)) return null;
		const origin = this.origin(view);
		if (!origin) return null;
		const document = this.documents.get(origin.originBasePath);
		const saved = Array.isArray(document?.value.views)
			? document.value.views.filter(
					(value) => isRecord(value) && value.name === origin.originViewName && value.type === 'jira-kanban',
				)
			: [];
		if (!document || saved.length !== 1 || !isRecord(saved[0]) || saved[0].jiraKanban !== raw) return null;
		return {
			basePath: origin.originBasePath,
			baseCtime: document.file.stat.ctime,
			viewName: origin.originViewName,
			raw,
			sourceRevision: boardSourceRevision(document.value, saved[0]),
		};
	}
	async verifyBoardSave(view: SourceView, expected: SavedBoardOriginV2, raw: string): Promise<boolean> {
		const ready = await this.waitForOrigin(view);
		const current = this.captureBoardOrigin(view, raw);
		return (
			!!ready &&
			!!current &&
			current.basePath === expected.basePath &&
			current.baseCtime === expected.baseCtime &&
			current.viewName === expected.viewName &&
			current.sourceRevision === expected.sourceRevision &&
			this.documents.get(current.basePath)?.file === ready.file
		);
	}
	/** Bases config.set is synchronous; proceed only after its exact document is saved and reread. */
	private waitForOrigin(view: SourceView): Promise<(OriginCandidate & { signature: string }) | null> {
		const name = view.name,
			signature = this.viewSignature(view),
			candidates = this.originCandidates(view);
		if (candidates.length !== 1) return Promise.resolve(null);
		const expected = candidates[0];
		return new Promise((resolve) => {
			let timer: number | undefined;
			let finished = false;
			const finish = (result: (OriginCandidate & { signature: string }) | null): void => {
				if (finished) return;
				finished = true;
				if (timer !== undefined) window.clearTimeout(timer);
				this.originWaiters.delete(check);
				resolve(result);
			};
			const check = (): void => {
				const current = this.originCandidates(view);
				if (
					this.disposed ||
					!this.views.has(view) ||
					view.name !== name ||
					this.viewSignature(view) !== signature ||
					current.length !== 1 ||
					current[0].file !== expected.file ||
					current[0].origin.originBasePath !== expected.origin.originBasePath
				) {
					finish(null);
					return;
				}
				const origin = this.origin(view);
				if (origin?.originBasePath === expected.origin.originBasePath && origin.originViewName === name)
					finish({ ...expected, signature });
			};
			this.originWaiters.add(check);
			check();
			if (!finished) timer = window.setTimeout(() => finish(null), originSaveTimeoutMs);
		});
	}
	isBusy(ref: IssueRef): boolean {
		return this.busy.has(identity(ref)) || this.confirmations.has(identity(ref));
	}
	assertNoteMutationSafe(path: string, ctime: number): void {
		if (this.plugin.localMoves?.blocksNoteMutation(path, ctime)) throw new Error('local-verification-required');
		if (this.uncertainNoteActions.has(path)) throw new Error('note-action-uncertain');
		if (this.disposed || this.busy.size || this.confirmations.size || this.recoveries.size)
			throw new Error('note-action-busy');
		if (
			this.store.pending().some((entry) => entry.filePath === path && entry.fileCtime === ctime) ||
			this.store.outdated().some((entry) => entry.filePath === path && entry.fileCtime === ctime)
		)
			throw new Error('note-action-busy');
	}
	markNoteActionUncertain(path: string): void {
		this.uncertainNoteActions.add(path);
	}
	async run<T>(view: SourceView, ref: IssueRef, operation: (service: MoveService) => Promise<T>): Promise<T | null> {
		const key = identity(ref);
		if (
			this.disposed ||
			!this.views.has(view) ||
			this.isBusy(ref) ||
			getPropertyOwnership(this.plugin).noteMutationActive
		)
			return null;
		this.busy.add(key);
		try {
			let origin = this.origin(view);
			if (!origin) {
				const ready = this.waitForOrigin(view);
				this.emit();
				const result = await ready;
				origin = this.origin(view);
				if (
					!result ||
					this.disposed ||
					!this.views.has(view) ||
					this.viewSignature(view) !== result.signature ||
					origin?.originBasePath !== result.origin.originBasePath ||
					origin.originViewName !== result.origin.originViewName ||
					this.documents.get(origin.originBasePath)?.file !== result.file
				)
					return null;
			}
			this.pins.set(key, { source: view, origin });
			this.emit();
			return await operation(this.service);
		} finally {
			this.pins.delete(key);
			this.busy.delete(key);
			this.emit();
		}
	}
	report(ref: IssueRef, result: MoveResult, completion?: { view: SourceView; file: TFile; property: string }): void {
		const key = identity(ref);
		this.confirm(key);
		const waiting =
			result.kind === 'success' && completion && this.views.has(completion.view)
				? { ...completion, value: result.confirmedLocalValue }
				: undefined;
		this.notices.set(key, { issueKey: ref.issueKey, result, waiting });
		if (waiting)
			this.confirmations.set(
				key,
				window.setTimeout(() => {
					this.confirmations.delete(key);
					this.emit();
				}, 2000),
			);
		this.emit();
	}
	consume(card: CardSnapshot, property: string): void {
		if (!card.issueRef) return;
		const key = identity(card.issueRef),
			waiting = this.notices.get(key)?.waiting;
		const value =
			card.actualGroupValue.kind === 'scalar'
				? card.actualGroupValue.value
				: card.actualGroupValue.kind === 'no-value'
					? null
					: undefined;
		if (waiting?.file === card.file && waiting.property === property && value === waiting.value) this.confirm(key);
	}
	private confirm(key: string): void {
		const timer = this.confirmations.get(key);
		if (timer !== undefined) window.clearTimeout(timer);
		this.confirmations.delete(key);
		const notice = this.notices.get(key);
		if (notice?.waiting) {
			delete notice.waiting;
			this.emit();
		}
	}
	private uniqueV2Origin(config: BoardConfigV2, origin: KanbanOrigin): boolean {
		if ([...this.unavailableDocuments].some((file) => this.plugin.app.vault.getFileByPath(file.path) === file))
			return false;
		const matches: KanbanOrigin[] = [];
		for (const [path, document] of this.documents) {
			if (this.plugin.app.vault.getFileByPath(path) !== document.file || !Array.isArray(document.value.views))
				continue;
			for (const view of document.value.views) {
				if (!isRecord(view) || view.type !== 'jira-kanban') continue;
				const parsed = decodeBoardConfig(view.jiraKanban);
				if (parsed.kind === 'v2' && parsed.config.viewId === config.viewId)
					matches.push({ originBasePath: path, originViewName: String(view.name) });
			}
		}
		return (
			matches.length === 1 &&
			matches[0].originBasePath === origin.originBasePath &&
			matches[0].originViewName === origin.originViewName
		);
	}
	private v2Source(
		source: KanbanSource,
		ref: IssueRef,
		config: BoardConfigV2,
		frontmatter?: Readonly<Record<string, unknown>>,
		recoveryOperationId?: string,
	): KanbanSource | null {
		const file = source.file;
		if (isLocalCard(this.plugin, file)) return null;
		if (this.plugin.app.vault.getFileByPath(ref.filePath) !== file || !config.jira.fields.key.startsWith('note.'))
			return null;
		const fm = frontmatter ?? this.plugin.app.metadataCache.getFileCache(file)?.frontmatter;
		if (fm?.[config.jira.fields.key.slice(5)] !== ref.issueKey) return null;
		const facade = jiraOperationConfigV2(config);
		if (recoveryOperationId) {
			const entry = this.recoveries.get(recoveryOperationId);
			if (
				!entry ||
				entry.filePath !== file.path ||
				entry.fileCtime !== file.stat.ctime ||
				entry.issueKey !== ref.issueKey ||
				entry.connectionId !== ref.connectionId ||
				entry.originBasePath !== source.originBasePath ||
				entry.originViewName !== source.originViewName
			)
				return null;
			facade.connectionBindings = [{ path: file.path, issueKey: ref.issueKey, connectionId: ref.connectionId }];
			return { ...source, config: facade, boardConfigV2: config, recoveryOperationId, scopedIssueCount: 1 };
		}
		const membership = resolveJiraMembershipV2(
			config,
			{ path: file.path, fileCtime: file.stat.ctime, issueKey: ref.issueKey },
			this.plugin.settings.connections.map((connection) => connection.connectionId),
		);
		if (
			config.mode !== 'jira' ||
			membership.kind !== 'resolved' ||
			membership.binding.connectionId !== ref.connectionId
		)
			return null;
		return { ...source, config: facade, boardConfigV2: config };
	}
	/** Only an already-durable pending record can open a temporary GET-only recovery scope. */
	async withRecovery<T>(entry: PendingKanbanSyncV1, task: () => Promise<T>): Promise<T> {
		if (
			this.disposed ||
			!this.store.pending().some((saved) => JSON.stringify(saved) === JSON.stringify(entry)) ||
			this.recoveries.has(entry.operationId)
		)
			throw new Error('pending-identity-changed');
		this.recoveries.set(entry.operationId, structuredClone(entry));
		try {
			return await task();
		} finally {
			this.recoveries.delete(entry.operationId);
		}
	}
	resolveSource(
		ref: IssueRef,
		origin?: KanbanOrigin,
		currentFrontmatter?: Readonly<Record<string, unknown>>,
	): KanbanSource | null {
		const targetFile = this.plugin.app.vault.getFileByPath(ref.filePath);
		if (targetFile && isLocalCard(this.plugin, targetFile)) return null;
		const pin = this.pins.get(identity(ref));
		if (
			pin &&
			(!origin ||
				(origin.originBasePath === pin.origin.originBasePath &&
					origin.originViewName === pin.origin.originViewName))
		) {
			const source = pin.source.source(ref);
			if (!this.documents.has(pin.origin.originBasePath)) return null;
			if (this.views.has(pin.source)) {
				const decoded = pin.source.rawConfig ? decodeBoardConfig(pin.source.rawConfig()) : null;
				if (decoded?.kind === 'v2') {
					const current = this.origin(pin.source);
					if (
						!current ||
						current.originBasePath !== pin.origin.originBasePath ||
						current.originViewName !== pin.origin.originViewName
					)
						return null;
					return source
						? this.v2Source(
								{ ...source, ...pin.origin },
								ref,
								decoded.config,
								currentFrontmatter,
								origin?.recoveryOperationId,
							)
						: null;
				}
				return source ? { ...source, ...pin.origin } : null;
			}
			origin = pin.origin;
		}
		if (!origin) {
			const candidates: KanbanSource[] = [];
			for (const [path, document] of this.documents) {
				if (!Array.isArray(document.value.views)) continue;
				for (const view of document.value.views) {
					if (!isRecord(view) || view.type !== 'jira-kanban' || typeof view.name !== 'string') continue;
					const source = this.resolveSource(
						ref,
						{ originBasePath: path, originViewName: view.name },
						currentFrontmatter,
					);
					if (source?.scopedIssueCount === 1) candidates.push(source);
				}
			}
			const roles = new Set(
				candidates.map((source) => JSON.stringify([source.config.fields.key, source.config.fields.status])),
			);
			// V2 routing/columns are view-local. Matching field roles cannot choose a move origin.
			if (candidates.some((source) => source.boardConfigV2) && candidates.length !== 1) return null;
			return roles.size === 1 ? candidates[0] : null;
		}
		const document = this.documents.get(origin.originBasePath);
		if (
			!document ||
			this.plugin.app.vault.getFileByPath(document.file.path) !== document.file ||
			!Array.isArray(document.value.views)
		)
			return null;
		const saved = document.value.views.filter(
			(value) => isRecord(value) && value.name === origin.originViewName && value.type === 'jira-kanban',
		);
		if (saved.length !== 1 || !isRecord(saved[0])) return null;
		const decoded = decodeBoardConfig(saved[0].jiraKanban);
		const v2 = decoded.kind === 'v2' ? decoded.config : null;
		if (v2 && !this.uniqueV2Origin(v2, origin)) return null;
		const parsed = v2
			? { readOnly: false, config: jiraOperationConfigV2(v2) }
			: parseBoardConfig(saved[0].jiraKanban);
		if (parsed.readOnly) return null;
		for (const view of this.views) {
			const current = this.origin(view);
			if (current?.originBasePath === origin.originBasePath && current.originViewName === origin.originViewName) {
				const source = view.source(ref);
				return source
					? v2
						? this.v2Source(
								{ ...source, ...origin },
								ref,
								v2,
								currentFrontmatter,
								origin.recoveryOperationId,
							)
						: { ...source, ...origin }
					: null;
			}
		}
		const file = this.plugin.app.vault.getFileByPath(ref.filePath);
		if (file && isLocalCard(this.plugin, file)) return null;
		if (
			!file ||
			!this.supportsFilter(document.value.filters) ||
			!this.supportsFilter(saved[0].filters) ||
			!this.matchesFilter(document.value.filters, file) ||
			!this.matchesFilter(saved[0].filters, file) ||
			saved[0].limit !== undefined ||
			document.value.limit !== undefined
		)
			return null;
		if (!parsed.config.fields.key.startsWith('note.')) return null;
		// processFrontMatter can invalidate this file's metadata before persisted verification.
		// Fresh evidence never authorizes another file or replaces current source/filter checks.
		const fm = currentFrontmatter ?? this.plugin.app.metadataCache.getFileCache(file)?.frontmatter;
		if (fm?.[parsed.config.fields.key.slice(5)] !== ref.issueKey) return null;
		const notes = this.plugin.app.vault
			.getMarkdownFiles()
			.filter(
				(candidate) =>
					this.matchesFilter(document.value.filters, candidate) &&
					this.matchesFilter(saved[0].filters, candidate),
			);
		let count = 0;
		for (const candidate of notes) {
			const cache = candidate === file ? undefined : this.plugin.app.metadataCache.getFileCache(candidate);
			// Missing metadata is unknown membership, not proof that another scoped issue is absent.
			if (candidate !== file && !cache) return null;
			const data = candidate === file ? fm : cache?.frontmatter;
			if (v2) {
				const membership = resolveJiraMembershipV2(
					v2,
					{
						path: candidate.path,
						fileCtime: candidate.stat.ctime,
						issueKey: String(data?.[parsed.config.fields.key.slice(5)] ?? ''),
					},
					this.plugin.settings.connections.map((connection) => connection.connectionId),
				);
				if (
					membership.kind === 'resolved' &&
					membership.binding.connectionId === ref.connectionId &&
					membership.binding.issueKey === ref.issueKey
				)
					count++;
				continue;
			}
			const resolved = resolveKanbanConnection(
				{
					filePath: candidate.path,
					issueKey: String(data?.[parsed.config.fields.key.slice(5)] ?? ''),
					urls: [data?.self, data?.link, data?.openLink],
				},
				this.plugin.settings.connections,
				parsed.config.connectionBindings,
			);
			if (
				resolved.kind === 'resolved' &&
				resolved.issueRef.connectionId === ref.connectionId &&
				resolved.issueRef.issueKey === ref.issueKey
			)
				count++;
		}
		const result: KanbanSource = {
			file,
			config: parsed.config,
			groupingProperty: getGrouping({ get: (key) => saved[0][key] }, parsed.config).property,
			dataGeneration: 0,
			...origin,
			scopedIssueCount: count,
		};
		return v2 ? this.v2Source(result, ref, v2, currentFrontmatter, origin.recoveryOperationId) : result;
	}
	/** Validate every branch before evaluating membership; an unknown OR branch may expand the source. */
	private supportsFilter(filter: unknown): boolean {
		if (filter === undefined || filter === null) return true;
		if (isRecord(filter)) {
			if (Object.keys(filter).length !== 1) return false;
			if (Array.isArray(filter.and)) return filter.and.every((part) => this.supportsFilter(part));
			if (Array.isArray(filter.or)) return filter.or.every((part) => this.supportsFilter(part));
			return false;
		}
		if (typeof filter !== 'string') return false;
		if (markdownFilter.test(filter)) return true;
		const folder = folderFilter.exec(filter);
		if (!folder) return false;
		try {
			JSON.parse(folder[1]);
			return true;
		} catch {
			return false;
		}
	}
	private matchesFilter(filter: unknown, file: TFile): boolean {
		if (filter === undefined || filter === null) return true;
		if (isRecord(filter)) {
			if (Object.keys(filter).length !== 1) return false;
			if (Array.isArray(filter.and)) return filter.and.every((part) => this.matchesFilter(part, file));
			if (Array.isArray(filter.or)) return filter.or.some((part) => this.matchesFilter(part, file));
			return false;
		}
		if (typeof filter !== 'string') return false;
		if (markdownFilter.test(filter)) return file.extension === 'md';
		const folder = folderFilter.exec(filter);
		if (folder) {
			try {
				return file.path.startsWith(`${JSON.parse(folder[1])}/`);
			} catch {
				return false;
			}
		}
		return false;
	}
}

export type KanbanViewSource = SourceView;
export function sameCard(ref: IssueRef, card: CardSnapshot): boolean {
	return (
		card.filePath === ref.filePath &&
		card.issueKey === ref.issueKey &&
		card.issueRef?.connectionId === ref.connectionId
	);
}
