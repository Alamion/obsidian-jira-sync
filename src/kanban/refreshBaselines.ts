import type JiraPlugin from '../main';

export interface RefreshBaseline {
	key: string;
	contract: string;
	contentHash: string;
	updated: string;
}
interface Baselines {
	schemaVersion: 1;
	entries: RefreshBaseline[];
}
const policy = { maxEntries: 10000 };
const batches = new WeakMap<JiraPlugin, Set<RefreshBaselineBatch>>();

function invalidateBatches(plugin: JiraPlugin, keys: ReadonlySet<string>, except?: RefreshBaselineBatch): void {
	for (const batch of batches.get(plugin) ?? []) if (batch !== except) batch.invalidate(keys);
}

export function remoteUpdated(value: unknown): string | null {
	if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)$/.test(value))
		return null;
	const milliseconds = Date.parse(value);
	return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
}
export async function refreshHash(value: string): Promise<string | null> {
	try {
		const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
		return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
	} catch {
		return null; // No strong digest means a full pull, never a weak fingerprint.
	}
}
function read(value: unknown): Baselines | null {
	if (value === undefined) return { schemaVersion: 1, entries: [] };
	if (!value || typeof value !== 'object') return null;
	const raw = value as Partial<Baselines>;
	if (
		Object.keys(raw).some((key) => !['schemaVersion', 'entries'].includes(key)) ||
		raw.schemaVersion !== 1 ||
		!Array.isArray(raw.entries) ||
		raw.entries.length > policy.maxEntries
	)
		return null;
	const seen = new Set<string>();
	for (const entry of raw.entries) {
		if (
			!entry ||
			Object.keys(entry).some((key) => !['key', 'contract', 'contentHash', 'updated'].includes(key)) ||
			typeof entry.key !== 'string' ||
			!entry.key ||
			entry.key.length > 4096 ||
			seen.has(entry.key) ||
			typeof entry.contract !== 'string' ||
			!/^[a-f0-9]{64}$/.test(entry.contract) ||
			typeof entry.contentHash !== 'string' ||
			!/^[a-f0-9]{64}$/.test(entry.contentHash) ||
			remoteUpdated(entry.updated) !== entry.updated
		)
			return null;
		seen.add(entry.key);
	}
	return raw as Baselines;
}
/** Private optimization state uses the existing settings queue; recovery journals remain separate. */
export class RefreshBaselines {
	private value: unknown;
	private index = new Map<string, RefreshBaseline>();
	constructor(private readonly plugin: JiraPlugin) {}
	async begin(keys: ReadonlySet<string>, active: () => boolean): Promise<RefreshBaselineBatch> {
		const batch = new RefreshBaselineBatch(this.plugin, keys);
		try {
			// Remove persisted evidence before dispatch. Only this invocation keeps a snapshot
			// for verified unchanged searches; a crash/cancel can only force extra full reads.
			invalidateBatches(this.plugin, keys);
			let running = batches.get(this.plugin);
			if (!running) batches.set(this.plugin, (running = new Set()));
			running.add(batch);
			if (read(this.plugin.settings.kanbanRefreshBaselines)) {
				await this.plugin.saveSettings((settings) => {
					if (!active()) throw new Error('stale-source');
					const current = read(settings.kanbanRefreshBaselines);
					return current
						? {
								kanbanRefreshBaselines: {
									schemaVersion: 1,
									entries: current.entries.filter((entry) => !keys.has(entry.key)),
								},
							}
						: {};
				});
			}
			if (!active()) throw new Error('stale-source');
			return batch;
		} catch (error) {
			batch.close();
			throw error;
		}
	}
	get(key: string): RefreshBaseline | undefined {
		const value = this.plugin.settings.kanbanRefreshBaselines;
		if (value !== this.value) {
			this.value = value;
			this.index = new Map(read(value)?.entries.map((entry) => [entry.key, entry]) ?? []);
		}
		return this.index.get(key);
	}
	async forget(key: string): Promise<void> {
		invalidateBatches(this.plugin, new Set([key]));
		if (!this.get(key)) return;
		await this.plugin.saveSettings((settings) => {
			const store = read(settings.kanbanRefreshBaselines);
			return store
				? {
						kanbanRefreshBaselines: {
							schemaVersion: 1,
							entries: store.entries.filter((entry) => entry.key !== key),
						},
					}
				: {};
		});
	}
	async put(entry: RefreshBaseline, active: () => boolean): Promise<void> {
		if (!read({ schemaVersion: 1, entries: [entry] })) return;
		if (!read(this.plugin.settings.kanbanRefreshBaselines)) return;
		invalidateBatches(this.plugin, new Set([entry.key]));
		await this.plugin.saveSettings((settings) => {
			if (!active()) throw new Error('stale-source');
			const store = read(settings.kanbanRefreshBaselines);
			if (!store) return {};
			return {
				kanbanRefreshBaselines: {
					schemaVersion: 1,
					entries: [...store.entries.filter((previous) => previous.key !== entry.key), entry].slice(
						-policy.maxEntries,
					),
				},
			};
		});
	}
}

/** Optional cache only. Never used by pre-dispatch pending/creation journals. */
export class RefreshBaselineBatch {
	private readonly live: RefreshBaselines;
	private readonly snapshot = new Map<string, RefreshBaseline>();
	private readonly staged = new Map<string, RefreshBaseline>();
	private closed = false;
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly keys: ReadonlySet<string>,
	) {
		this.live = new RefreshBaselines(plugin);
		for (const entry of read(plugin.settings.kanbanRefreshBaselines)?.entries ?? [])
			if (keys.has(entry.key)) this.snapshot.set(entry.key, entry);
	}
	get(key: string): RefreshBaseline | undefined {
		return this.closed ? undefined : this.snapshot.get(key);
	}
	invalidate(keys: ReadonlySet<string>): void {
		for (const key of keys) {
			this.snapshot.delete(key);
			this.staged.delete(key);
		}
	}
	async forget(key: string): Promise<void> {
		this.invalidate(new Set([key]));
		invalidateBatches(this.plugin, new Set([key]), this);
		// A different view may have persisted this identity since our initial invalidation.
		await this.live.forget(key);
	}
	async put(entry: RefreshBaseline, active: () => boolean): Promise<void> {
		if (this.closed || !active()) throw new Error('stale-source');
		if (!this.keys.has(entry.key) || !read({ schemaVersion: 1, entries: [entry] })) return;
		if (!read(this.plugin.settings.kanbanRefreshBaselines)) return;
		invalidateBatches(this.plugin, new Set([entry.key]), this);
		this.staged.set(entry.key, entry);
		if (this.staged.size >= 40) await this.flush(active);
	}
	async flush(active: () => boolean): Promise<void> {
		if (this.closed || !this.staged.size || !active()) return;
		await this.plugin.saveSettings((settings) => {
			if (this.closed || !active()) throw new Error('stale-source');
			const store = read(settings.kanbanRefreshBaselines);
			if (!store) return {};
			return {
				kanbanRefreshBaselines: {
					schemaVersion: 1,
					entries: [
						...store.entries.filter((entry) => !this.staged.has(entry.key)),
						...this.staged.values(),
					].slice(-policy.maxEntries),
				},
			};
		});
		this.staged.clear();
	}
	close(): void {
		this.closed = true;
		this.staged.clear();
		this.snapshot.clear();
		batches.get(this.plugin)?.delete(this);
	}
	async finish(active: () => boolean): Promise<void> {
		try {
			await this.flush(active);
		} finally {
			this.close();
		}
	}
}
