import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { resolveContextConnection } from '../tools/kanbanConnection';

interface Entry {
	context: RequestContext;
	resource: string;
	expires: number;
	value: Promise<unknown>;
}
export const metadataTtl = 180000;
/** Session-only, bounded metadata hints. Never use this cache to authorize a mutation. */
export class MetadataCache {
	private entries = new Map<string, Entry>();
	private disposed = false;
	constructor(
		private readonly assertContext: (context: RequestContext) => void,
		private readonly now: () => number = Date.now,
		private readonly capacity = 128,
	) {}
	async read<T>(
		context: RequestContext,
		resource: string,
		load: () => Promise<T>,
		ttl = metadataTtl,
		fresh = false,
	): Promise<T> {
		this.assertContext(context);
		if (this.disposed) throw new Error('connection-unavailable');
		const key = JSON.stringify([context, resource]);
		let entry = this.entries.get(key);
		if (entry) {
			try {
				this.assertContext(entry.context);
			} catch {
				this.entries.delete(key);
				entry = undefined;
			}
		}
		if (!entry || fresh || entry.expires <= this.now()) {
			const created: Entry = {
				context,
				resource,
				expires: Infinity,
				value: Promise.resolve()
					.then(load)
					.then((value) => {
						created.expires = this.now() + ttl;
						return value;
					}),
			};
			this.entries.delete(key);
			this.entries.set(key, created);
			while (this.entries.size > this.capacity) this.entries.delete(this.entries.keys().next().value!);
			entry = created;
		}
		try {
			const value = (await entry.value) as T;
			this.assertContext(context);
			if (this.disposed) throw new Error('connection-unavailable');
			return structuredClone(value);
		} catch (error) {
			if (this.entries.get(key) === entry) this.entries.delete(key);
			throw error;
		}
	}
	async peek<T>(context: RequestContext, resource: string): Promise<T | undefined> {
		this.assertContext(context);
		if (this.disposed) throw new Error('connection-unavailable');
		const key = JSON.stringify([context, resource]),
			entry = this.entries.get(key);
		if (!entry || entry.expires <= this.now()) return undefined;
		try {
			this.assertContext(entry.context);
		} catch {
			this.entries.delete(key);
			return undefined;
		}
		const result = (await entry.value) as T;
		this.assertContext(context);
		if (this.disposed) throw new Error('connection-unavailable');
		return structuredClone(result);
	}
	clear(context?: RequestContext, resource?: string): void {
		for (const [key, entry] of this.entries)
			if (
				(!context || entry.context.connectionId === context.connectionId) &&
				(!resource || entry.resource === resource)
			)
				this.entries.delete(key);
	}
	dispose(): void {
		this.disposed = true;
		this.entries.clear();
	}
}
const caches = new WeakMap<JiraPlugin, MetadataCache>();
export function invalidateMetadata(plugin: JiraPlugin, context: RequestContext, issueKey: string): void {
	caches.get(plugin)?.clear(context, `status-hints:${issueKey}`);
	caches.get(plugin)?.clear(context, `transition-hints:${issueKey}`);
}
export function metadataCache(plugin: JiraPlugin): MetadataCache {
	let cache = caches.get(plugin);
	if (!cache) {
		cache = new MetadataCache((context) => {
			resolveContextConnection(plugin.settings.connections, context);
		});
		caches.set(plugin, cache);
		const owned = cache;
		plugin.register(() => owned.dispose());
	}
	return cache;
}
