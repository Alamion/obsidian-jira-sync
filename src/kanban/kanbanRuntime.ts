import type { TFile } from 'obsidian';
import { parse } from 'yaml';
import type JiraPlugin from '../main';
import type { BoardConfigV1, CardSnapshot, IssueRef, MoveResult } from '../interfaces/kanban';
import type { KanbanEnvironment, KanbanOrigin, KanbanSource } from '../file_operations/kanbanMove';
import { getGrouping, isRecord, parseBoardConfig } from './boardConfig';
import { PendingSyncStore } from './pendingSyncStore';
import { MoveService } from './moveService';
import { resolveKanbanConnection } from '../tools/kanbanConnection';

interface SourceView {
	name: string;
	config(): BoardConfigV1;
	source(ref: IssueRef): Omit<KanbanSource, keyof KanbanOrigin> | null;
}
interface BaseDocument {
	file: TFile;
	value: Record<string, unknown>;
}
const identity = (ref: Pick<IssueRef, 'connectionId' | 'issueKey'>): string =>
	JSON.stringify([ref.connectionId, ref.issueKey]);

/** Own shared UI state and exact origins; a closed view never falls back to the key cache. */
export class KanbanRuntime implements KanbanEnvironment {
	readonly store: PendingSyncStore;
	readonly service: MoveService;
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
	private views = new Set<SourceView>();
	private documents = new Map<string, BaseDocument>();
	private pins = new Map<string, { source: SourceView; origin: KanbanOrigin }>();
	private busy = new Set<string>();
	private disposed = false;
	private lifecycleRegistered = false;
	private reads = new Map<TFile, number>();
	constructor(readonly plugin: JiraPlugin) {
		this.store = new PendingSyncStore(plugin, this, {
			onChange: () => this.storeChanged(),
			onProblem: (reason) => {
				this.problem = reason;
				this.emit();
			},
		});
		this.service = new MoveService(plugin, this, this.store);
		plugin.register(() => {
			this.disposed = true;
			this.listeners.clear();
			this.views.clear();
			this.documents.clear();
			this.pins.clear();
			this.reads.clear();
			this.busy.clear();
			for (const timer of this.confirmations.values()) window.clearTimeout(timer);
			this.confirmations.clear();
			this.notices.clear();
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
		if (!this.disposed) for (const callback of this.listeners) callback();
	}
	registerView(view: SourceView): () => void {
		this.views.add(view);
		return () => {
			this.views.delete(view);
			for (const [key, notice] of this.notices) if (notice.waiting?.view === view) this.confirm(key);
		};
	}
	async registerLifecycle(): Promise<void> {
		if (this.disposed || this.lifecycleRegistered) return;
		this.lifecycleRegistered = true;
		const read = async (file: TFile): Promise<void> => {
			if (file.extension !== 'base') return;
			this.documents.delete(file.path);
			const revision = (this.reads.get(file) ?? 0) + 1;
			this.reads.set(file, revision);
			try {
				const value: unknown = parse(await this.plugin.app.vault.read(file));
				if (
					!this.disposed &&
					this.reads.get(file) === revision &&
					this.plugin.app.vault.getFileByPath(file.path) === file &&
					isRecord(value)
				)
					this.documents.set(file.path, { file, value });
			} catch {
				/* Unreadable origins cannot authorize a write. */
			}
			this.emit();
		};
		this.plugin.registerEvent(
			this.plugin.app.vault.on('modify', (file) => {
				this.documents.delete(file.path);
				if ('extension' in file) void read(file as TFile);
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('create', (file) => {
				if ('extension' in file) void read(file as TFile);
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('delete', (file) => {
				this.documents.delete(file.path);
				if ('extension' in file) this.reads.delete(file as TFile);
				this.emit();
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('rename', (file, oldPath) => {
				this.documents.delete(oldPath);
				if ('extension' in file) void read(file as TFile);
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
	private origin(view: SourceView): KanbanOrigin | null {
		const matches: KanbanOrigin[] = [];
		for (const [path, document] of this.documents) {
			if (!Array.isArray(document.value.views)) continue;
			for (const saved of document.value.views) {
				if (!isRecord(saved) || saved.type !== 'jira-kanban' || saved.name !== view.name) continue;
				const parsed = parseBoardConfig(saved.jiraKanban);
				if (!parsed.readOnly && JSON.stringify(parsed.config) === JSON.stringify(view.config()))
					matches.push({ originBasePath: path, originViewName: view.name });
			}
		}
		return matches.length === 1 ? matches[0] : null;
	}
	isBusy(ref: IssueRef): boolean {
		return this.busy.has(identity(ref)) || this.confirmations.has(identity(ref));
	}
	async run<T>(view: SourceView, ref: IssueRef, operation: (service: MoveService) => Promise<T>): Promise<T | null> {
		const key = identity(ref),
			origin = this.origin(view);
		if (this.disposed || !this.views.has(view) || this.isBusy(ref) || !origin) return null;
		this.busy.add(key);
		this.pins.set(key, { source: view, origin });
		this.emit();
		try {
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
	resolveSource(ref: IssueRef, origin?: KanbanOrigin): KanbanSource | null {
		const pin = this.pins.get(identity(ref));
		if (
			pin &&
			(!origin ||
				(origin.originBasePath === pin.origin.originBasePath &&
					origin.originViewName === pin.origin.originViewName))
		) {
			const source = pin.source.source(ref);
			if (!this.documents.has(pin.origin.originBasePath)) return null;
			if (this.views.has(pin.source)) return source ? { ...source, ...pin.origin } : null;
			origin = pin.origin;
		}
		if (!origin) {
			const candidates: KanbanSource[] = [];
			for (const [path, document] of this.documents) {
				if (!Array.isArray(document.value.views)) continue;
				for (const view of document.value.views) {
					if (!isRecord(view) || view.type !== 'jira-kanban' || typeof view.name !== 'string') continue;
					const source = this.resolveSource(ref, { originBasePath: path, originViewName: view.name });
					if (source?.scopedIssueCount === 1) candidates.push(source);
				}
			}
			const roles = new Set(
				candidates.map((source) => JSON.stringify([source.config.fields.key, source.config.fields.status])),
			);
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
		const parsed = parseBoardConfig(saved[0].jiraKanban);
		if (parsed.readOnly) return null;
		for (const view of this.views) {
			const current = this.origin(view);
			if (current?.originBasePath === origin.originBasePath && current.originViewName === origin.originViewName) {
				const source = view.source(ref);
				return source ? { ...source, ...origin } : null;
			}
		}
		const file = this.plugin.app.vault.getFileByPath(ref.filePath);
		if (
			!file ||
			!this.matchesFilter(document.value.filters, file) ||
			!this.matchesFilter(saved[0].filters, file) ||
			saved[0].limit !== undefined ||
			document.value.limit !== undefined
		)
			return null;
		if (!parsed.config.fields.key.startsWith('note.')) return null;
		const fm = this.plugin.app.metadataCache.getFileCache(file)?.frontmatter;
		if (fm?.[parsed.config.fields.key.slice(5)] !== ref.issueKey) return null;
		const notes = this.plugin.app.vault
			.getMarkdownFiles()
			.filter(
				(candidate) =>
					this.matchesFilter(document.value.filters, candidate) &&
					this.matchesFilter(saved[0].filters, candidate),
			);
		const count = notes.filter((candidate) => {
			const data = this.plugin.app.metadataCache.getFileCache(candidate)?.frontmatter;
			const resolved = resolveKanbanConnection(
				{
					filePath: candidate.path,
					issueKey: String(data?.[parsed.config.fields.key.slice(5)] ?? ''),
					urls: [data?.self, data?.link, data?.openLink],
				},
				this.plugin.settings.connections,
				parsed.config.connectionBindings,
			);
			return (
				resolved.kind === 'resolved' &&
				resolved.issueRef.connectionId === ref.connectionId &&
				resolved.issueRef.issueKey === ref.issueKey
			);
		}).length;
		return {
			file,
			config: parsed.config,
			groupingProperty: getGrouping({ get: (key) => saved[0][key] }, parsed.config).property,
			dataGeneration: 0,
			...origin,
			scopedIssueCount: count,
		};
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
		if (/^file\.ext\s*==\s*"md"$/.test(filter)) return file.extension === 'md';
		const folder = /^file\.inFolder\(("(?:[^"\\]|\\.)*")\)$/.exec(filter);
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
