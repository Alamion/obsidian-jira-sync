import type { BoardConfigV2 } from '../../interfaces/kanban';
import type { SavedBoardOriginV2 } from '../kanbanRuntime';
import { decodeBoardConfig, encodeBoardConfigV2 } from '../config/boardCodec';
import { boardRevisionsV2 } from '../config/operationConfig';
import { createBoardDraft, saveBoardDraftV2, type BoardDraftSaveHostV2 } from '../config/boardDraft';

export type PlacementSaveResultV2 =
	| { kind: 'confirmed' }
	| { kind: 'blocked'; reason: string }
	| { kind: 'unconfirmed' };
interface PlacementEdit {
	apply(config: BoardConfigV2): BoardConfigV2;
	valid(): boolean;
	resolve(result: PlacementSaveResultV2): void;
}
const tails = new WeakMap<object, Map<string, Promise<void>>>();
const sameOrigin = (a: SavedBoardOriginV2, b: SavedBoardOriginV2): boolean =>
	(['basePath', 'baseCtime', 'viewName', 'sourceRevision', 'raw'] as const).every((key) => a[key] === b[key]);

/** Own placement edits may project immediately; persisted raw-origin CAS remains mandatory. */
export class ViewPlacementQueueV2 {
	private origin: SavedBoardOriginV2 | null = null;
	private projected: BoardConfigV2 | null = null;
	private submitted: string | null = null;
	private pending: PlacementEdit[] = [];
	private running = false;
	private stopped = false;
	private uncertain = false;
	private readonly acknowledged = new Set<unknown>();
	private readonly idleWaiters: Array<(ready: boolean) => void> = [];
	constructor(
		private readonly owner: object,
		private readonly host: BoardDraftSaveHostV2,
		private readonly raw: () => unknown,
		private readonly changed: () => void,
	) {}
	get active(): boolean {
		return this.running || this.pending.length > 0;
	}
	get unconfirmed(): boolean {
		return this.uncertain;
	}
	get confirmedRaw(): unknown {
		return !this.active && !this.uncertain ? this.origin?.raw : undefined;
	}
	owns(raw: unknown): boolean {
		return (this.active || this.uncertain) && !!this.origin && (raw === this.origin.raw || raw === this.submitted);
	}
	projection(raw: unknown): BoardConfigV2 | null {
		return this.owns(raw) ? this.projected : null;
	}
	captureOrigin(): SavedBoardOriginV2 | null {
		return this.active && this.owns(this.raw()) && !this.uncertain ? { ...this.origin! } : null;
	}
	waitForIdle(): Promise<boolean> {
		return this.active
			? new Promise((resolve) => this.idleWaiters.push(resolve))
			: Promise.resolve(!this.stopped && !this.uncertain);
	}
	/** Only our acknowledged placement-only writes may advance a frozen intent's raw origin. */
	reconcile(expected: SavedBoardOriginV2): SavedBoardOriginV2 | null {
		const now = this.host.readOrigin();
		if (!now) return null;
		if (sameOrigin(now, expected)) return { ...now };
		if (
			this.active ||
			this.uncertain ||
			!this.origin ||
			!sameOrigin(now, this.origin) ||
			!this.acknowledged.has(expected.raw) ||
			(['basePath', 'baseCtime', 'viewName', 'sourceRevision'] as const).some((key) => now[key] !== expected[key])
		)
			return null;
		return { ...now };
	}
	enqueue(apply: PlacementEdit['apply'], valid: PlacementEdit['valid']): Promise<PlacementSaveResultV2> {
		if (this.stopped || this.uncertain)
			return Promise.resolve({ kind: 'blocked', reason: 'board-save-unconfirmed' });
		try {
			if (!valid()) throw new Error('stale-source');
			if (!this.active) {
				const origin = this.host.readOrigin();
				const decoded = origin && decodeBoardConfig(origin.raw);
				if (!origin || origin.raw !== this.raw() || decoded?.kind !== 'v2')
					throw new Error('board-draft-conflict');
				if (!this.origin || !sameOrigin(origin, this.origin)) this.acknowledged.clear();
				this.origin = { ...origin };
				this.acknowledged.add(origin.raw);
				if (this.acknowledged.size > 32) this.acknowledged.delete(this.acknowledged.values().next().value);
				this.projected = createBoardDraft(decoded.config);
			} else if (!this.owns(this.raw())) throw new Error('board-draft-conflict');
			const before = this.projected!,
				next = apply(createBoardDraft(before));
			const left = boardRevisionsV2(before),
				right = boardRevisionsV2(next);
			if (left.operational !== right.operational || left.presentation !== right.presentation)
				throw new Error('board-draft-conflict');
			// Strictly validate before publishing an optimistic projection.
			encodeBoardConfigV2(next);
			if (left.placement === right.placement) return Promise.resolve({ kind: 'confirmed' });
			this.projected = next;
			const result = new Promise<PlacementSaveResultV2>((resolve) =>
				this.pending.push({ apply, valid, resolve }),
			);
			this.notify();
			if (!this.running) {
				this.running = true;
				void Promise.resolve().then(() => this.drain());
			}
			return result;
		} catch (error) {
			return Promise.resolve({
				kind: 'blocked',
				reason: error instanceof Error ? error.message : 'board-draft-conflict',
			});
		}
	}
	private notify(): void {
		try {
			this.changed();
		} catch {
			/* UI subscribers cannot change a save outcome. */
		}
	}
	private async lease<T>(operation: () => Promise<T>): Promise<T> {
		const key = JSON.stringify([this.origin!.basePath, this.origin!.baseCtime, this.origin!.viewName]);
		let map = tails.get(this.owner);
		if (!map) tails.set(this.owner, (map = new Map()));
		const previous = map.get(key) ?? Promise.resolve();
		let release!: () => void;
		const current = new Promise<void>((resolve) => {
			release = resolve;
		});
		map.set(key, current);
		await previous;
		try {
			return await operation();
		} finally {
			release();
			if (map.get(key) === current) map.delete(key);
		}
	}
	private async drain(): Promise<void> {
		try {
			while (this.pending.length && !this.stopped && !this.uncertain) {
				const batch = this.pending.splice(0);
				try {
					const result = await this.lease(async (): Promise<PlacementSaveResultV2> => {
						const now = this.host.readOrigin();
						if (
							this.stopped ||
							!now ||
							!sameOrigin(now, this.origin!) ||
							!batch.every((edit) => edit.valid())
						)
							return { kind: 'blocked', reason: 'board-draft-conflict' };
						const decoded = decodeBoardConfig(now.raw);
						if (decoded.kind !== 'v2') return { kind: 'blocked', reason: 'board-draft-conflict' };
						let draft = createBoardDraft(decoded.config);
						for (const edit of batch) draft = edit.apply(draft);
						const before = boardRevisionsV2(decoded.config),
							after = boardRevisionsV2(draft);
						if (before.operational !== after.operational || before.presentation !== after.presentation)
							return { kind: 'blocked', reason: 'board-draft-conflict' };
						this.submitted = encodeBoardConfigV2(draft);
						const saved = await saveBoardDraftV2(this.host, now, draft);
						if (saved.kind !== 'confirmed') return { kind: 'unconfirmed' };
						const observed = this.host.readOrigin();
						if (
							!observed ||
							observed.raw !== saved.raw ||
							observed.basePath !== now.basePath ||
							observed.baseCtime !== now.baseCtime ||
							observed.viewName !== now.viewName ||
							observed.sourceRevision !== now.sourceRevision
						)
							return { kind: 'unconfirmed' };
						this.origin = { ...observed };
						this.acknowledged.add(observed.raw);
						if (this.acknowledged.size > 32)
							this.acknowledged.delete(this.acknowledged.values().next().value);
						this.submitted = null;
						return { kind: 'confirmed' };
					});
					for (const edit of batch) edit.resolve(result);
					if (result.kind !== 'confirmed') {
						this.uncertain = true;
						for (const edit of this.pending.splice(0)) edit.resolve(result);
						break;
					}
				} catch {
					this.uncertain = true;
					for (const edit of batch) edit.resolve({ kind: 'unconfirmed' });
					for (const edit of this.pending.splice(0)) edit.resolve({ kind: 'unconfirmed' });
				}
			}
		} finally {
			this.running = false;
			if (!this.uncertain) this.projected = null;
			this.notify();
			for (const resolve of this.idleWaiters.splice(0)) resolve(!this.stopped && !this.uncertain);
		}
	}
	/** Explicitly discard an uncertain projection only after the caller refreshed saved origin. */
	reset(): boolean {
		if (this.active) return false;
		const origin = this.host.readOrigin();
		if (!origin || origin.raw !== this.raw()) return false;
		this.origin = null;
		this.projected = null;
		this.submitted = null;
		this.uncertain = false;
		this.notify();
		return true;
	}
	dispose(): void {
		this.stopped = true;
		for (const edit of this.pending.splice(0)) edit.resolve({ kind: 'blocked', reason: 'stale-source' });
	}
}
