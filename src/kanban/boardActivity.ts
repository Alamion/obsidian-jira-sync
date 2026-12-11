import type { DataAdapter } from 'obsidian';
import { Platform } from 'obsidian';
import { createConnectionId } from '../tools/migrateSettings';
import { moveReasonCode } from './moveMessages';

export type ActivityLevelV1 = 'debug' | 'info' | 'warning' | 'error';
export type ActivityKindV1 =
	| 'jira-move'
	| 'local-move'
	| 'ordinary-placement'
	| 'order'
	| 'refresh'
	| 'create'
	| 'settings';
export interface BoardActivityEventV1 {
	id: string;
	at: number;
	level: ActivityLevelV1;
	kind: ActivityKindV1;
	result: 'success' | 'noop' | 'blocked' | 'unconfirmed' | 'failed' | 'cancelled' | 'observed';
	boardPath: string;
	viewId: string;
	viewName: string;
	notePath?: string;
	noteCtime?: number;
	issueKey?: string;
	connectionId?: string;
	operationId?: string;
	columnId?: string;
	reason?: string;
	elapsedMs?: number;
}
type ActivityInput = Omit<BoardActivityEventV1, 'id' | 'at'>;
type ActivityAdapter = Pick<DataAdapter, 'exists' | 'read' | 'write' | 'process'> & { getBasePath?(): string };
const maximum = 500;
const levelSet = new Set(['debug', 'info', 'warning', 'error']);
const kindSet = new Set(['jira-move', 'local-move', 'ordinary-placement', 'order', 'refresh', 'create', 'settings']);
const resultSet = new Set(['success', 'noop', 'blocked', 'unconfirmed', 'failed', 'cancelled', 'observed']);
const fields = new Set([
	'id',
	'at',
	'level',
	'kind',
	'result',
	'boardPath',
	'viewId',
	'viewName',
	'notePath',
	'issueKey',
	'connectionId',
	'operationId',
	'columnId',
	'reason',
	'elapsedMs',
	'noteCtime',
]);
const writerSymbol = Symbol.for('jira-sync.board-activity-writers.v1');
type WriterMap = WeakMap<object, Map<string, Promise<void>>>;
const globals = globalThis as unknown as Record<symbol, WriterMap>;
const writers = globals[writerSymbol] ?? (globals[writerSymbol] = new WeakMap());
const hasControl = (value: string): boolean =>
	Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);

function serial(owner: object, path: string, operation: () => Promise<void>): Promise<void> {
	let map = writers.get(owner);
	if (!map) writers.set(owner, (map = new Map()));
	const previous = map.get(path) ?? Promise.resolve();
	const current = previous.catch(() => {}).then(operation);
	map.set(path, current);
	void current
		.finally(() => {
			if (map!.get(path) === current) map!.delete(path);
		})
		.catch(() => {});
	return current;
}
function validEvent(value: unknown): value is BoardActivityEventV1 {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const e = value as Record<string, unknown>;
	if (
		Object.keys(e).some((key) => !fields.has(key)) ||
		!levelSet.has(String(e.level)) ||
		!kindSet.has(String(e.kind)) ||
		!resultSet.has(String(e.result)) ||
		typeof e.at !== 'number' ||
		!Number.isFinite(e.at) ||
		e.at < 0 ||
		e.at > 8.64e15
	)
		return false;
	for (const key of ['id', 'boardPath', 'viewId', 'viewName']) {
		if (typeof e[key] !== 'string' || !e[key] || (e[key] as string).length > 1024 || hasControl(e[key] as string))
			return false;
	}
	if (
		(e.notePath !== undefined) !== (e.noteCtime !== undefined) ||
		(e.noteCtime !== undefined &&
			(typeof e.noteCtime !== 'number' || !Number.isFinite(e.noteCtime) || e.noteCtime < 0))
	)
		return false;
	for (const key of ['notePath', 'issueKey', 'connectionId', 'operationId', 'columnId', 'reason']) {
		if (
			e[key] !== undefined &&
			(typeof e[key] !== 'string' || (e[key] as string).length > 1024 || hasControl(e[key] as string))
		)
			return false;
	}
	if (typeof e.reason === 'string' && moveReasonCode(e.reason) !== e.reason) return false;
	return (
		e.elapsedMs === undefined ||
		(typeof e.elapsedMs === 'number' && Number.isFinite(e.elapsedMs) && e.elapsedMs >= 0)
	);
}

/** Best-effort bounded activity, persisted separately from settings and safety/recovery journals. */
export class BoardActivityStore {
	private events: BoardActivityEventV1[] = [];
	private listeners = new Set<() => void>();
	private timer: number | undefined;
	private dirty = false;
	private disposed = false;
	private writable = true;
	private savedRaw: string | undefined;
	problem: 'unreadable' | 'save-failed' | null = null;
	readonly ready: Promise<void>;
	constructor(
		private readonly adapter?: ActivityAdapter,
		private readonly path?: string,
	) {
		this.ready =
			adapter && path
				? serial(adapter, path, async () => {
						try {
							if (!(await adapter.exists(path))) return;
							const raw = await adapter.read(path);
							if (raw.length > 16 * 1024 * 1024) throw new Error('activity-limit');
							const parsed = JSON.parse(raw);
							if (
								!parsed ||
								parsed.schemaVersion !== 1 ||
								Object.keys(parsed).some((key) => !['schemaVersion', 'events'].includes(key)) ||
								!Array.isArray(parsed.events) ||
								parsed.events.length > maximum ||
								!parsed.events.every(validEvent) ||
								new Set(parsed.events.map((e: BoardActivityEventV1) => e.id)).size !==
									parsed.events.length
							)
								throw new Error('activity-schema');
							const combined = new Map<string, BoardActivityEventV1>();
							for (const event of [...parsed.events, ...this.events]) combined.set(event.id, event);
							this.events = [...combined.values()].sort((a, b) => a.at - b.at).slice(-maximum);
							this.savedRaw = raw;
						} catch {
							this.writable = false;
							this.problem = 'unreadable';
						} finally {
							this.emit();
						}
					})
				: Promise.resolve();
	}
	append(input: ActivityInput): void {
		if (this.disposed) return;
		const event: BoardActivityEventV1 = {
			id: createConnectionId(),
			at: Date.now(),
			level: input.level,
			kind: input.kind,
			result: input.result,
			boardPath: input.boardPath,
			viewId: input.viewId,
			viewName: input.viewName,
		};
		for (const key of [
			'notePath',
			'noteCtime',
			'issueKey',
			'connectionId',
			'operationId',
			'columnId',
			'elapsedMs',
		] as const) {
			if (input[key] !== undefined) Object.assign(event, { [key]: input[key] });
		}
		if (input.reason) event.reason = moveReasonCode(input.reason);
		if (!validEvent(event)) return;
		this.events = [...this.events, event].slice(-maximum);
		this.dirty = true;
		this.emit();
		if (!this.timer)
			this.timer = window.setTimeout(() => {
				this.timer = undefined;
				void this.flush();
			}, 200);
	}
	read(boardPath: string, viewId: string): BoardActivityEventV1[] {
		return this.events
			.filter((event) => event.boardPath === boardPath && event.viewId === viewId)
			.slice()
			.reverse()
			.map((event) => ({ ...event }));
	}
	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
	private emit(): void {
		for (const listener of this.listeners) {
			try {
				listener();
			} catch {
				/* Non-authoritative UI only. */
			}
		}
	}
	/** A desktop restart must see either the previous complete history or the next one. */
	private async publish(payload: string): Promise<void> {
		const basePath = this.adapter?.getBasePath?.();
		if (Platform.isDesktopApp && basePath && typeof require === 'function') {
			// eslint-disable-next-line @typescript-eslint/no-require-imports -- Only filesystem adapters expose a desktop base path.
			const fs = require('fs/promises') as typeof import('node:fs/promises');
			// eslint-disable-next-line @typescript-eslint/no-require-imports -- Resolve and constrain publication to this vault.
			const paths = require('path') as typeof import('node:path');
			const target = paths.resolve(basePath, this.path!);
			const relative = paths.relative(paths.resolve(basePath), target);
			if (!relative || relative === '..' || relative.startsWith('..' + paths.sep) || paths.isAbsolute(relative))
				throw new Error('activity-path');
			const temporary = target + '.' + createConnectionId() + '.pending';
			try {
				await fs.writeFile(temporary, payload, { flag: 'wx' });
				let current: string | undefined;
				try {
					current = await fs.readFile(target, 'utf8');
				} catch (error) {
					if ((error as { code?: string }).code !== 'ENOENT') throw error;
				}
				if (current !== this.savedRaw) {
					this.writable = false;
					throw new Error('activity-external-edit');
				}
				await fs.rename(temporary, target);
			} finally {
				await fs.unlink(temporary).catch(() => {});
			}
			return;
		}
		if (await this.adapter!.exists(this.path!)) {
			await this.adapter!.process(this.path!, (current) => {
				if (current !== this.savedRaw) {
					this.writable = false;
					throw new Error('activity-external-edit');
				}
				return payload;
			});
		} else {
			if (this.savedRaw !== undefined) throw new Error('activity-file-removed');
			await this.adapter!.write(this.path!, payload);
		}
	}
	flush(): Promise<void> {
		if (!this.adapter || !this.path) return Promise.resolve();
		return serial(this.adapter, this.path, async () => {
			await this.ready;
			if (!this.dirty || !this.writable) return;
			const payload = JSON.stringify({ schemaVersion: 1, events: this.events });
			this.dirty = false;
			try {
				await this.publish(payload);
				this.savedRaw = payload;
				this.problem = null;
			} catch {
				this.dirty = true;
				this.problem = 'save-failed';
			}
			this.emit();
		});
	}
	dispose(): void {
		if (this.timer) window.clearTimeout(this.timer);
		this.disposed = true;
		this.listeners.clear();
		void this.flush();
	}
}
