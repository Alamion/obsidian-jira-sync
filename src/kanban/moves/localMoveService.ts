import type { TFile } from 'obsidian';
import type JiraPlugin from '../../main';
import type { BoardConfigV2, Scalar, TargetPermission } from '../../interfaces/kanban';
import type { SavedBoardOriginV2 } from '../kanbanRuntime';
import { boardRevisionsV2 } from '../config/operationConfig';
import { isScalar, scalarId } from '../boardConfig';
import { getPropertyOwnership, ownershipProperty } from './propertyOwnership';
import {
	assertLocalFile,
	localSourceValue,
	sameLocalSource,
	writeLocalKanbanProperty,
	type LocalSourceValue,
	type LocalWriteCapture,
} from '../../file_operations/localKanbanMove';
import { readKanbanFrontmatter } from '../../file_operations/kanbanMove';

export interface LocalMoveSource {
	config: BoardConfigV2;
	property: string;
	sourceToken: string;
	origin: SavedBoardOriginV2;
}
export interface LocalMoveEnvironment {
	/** Native current-source membership only. Return null for closed/stale/unconfirmed sources. */
	current(file: TFile): LocalMoveSource | null;
	/** Reread and verify the exact persisted base/view; no cached acknowledgement. */
	verifyOrigin(origin: SavedBoardOriginV2): Promise<boolean>;
}
export interface LocalMoveRequest {
	operationId: string;
	file: TFile;
	path: string;
	ctime: number;
	property: string;
	expected: LocalSourceValue;
	targetColumnId: string;
	operationalRevision: string;
	sourceToken: string;
	origin: SavedBoardOriginV2;
}
export type LocalMoveResult =
	| { kind: 'confirmed' | 'noop'; operationId: string; observed: LocalSourceValue }
	| { kind: 'blocked'; operationId: string; reason: string }
	| { kind: 'local-unconfirmed'; operationId: string; reason: string };
export type LocalVerificationResult =
	| { kind: 'observed'; operationId: string; observed: LocalSourceValue; relation: 'source' | 'target' | 'external' }
	| { kind: 'local-unconfirmed'; operationId: string; reason: string }
	| { kind: 'none' };

interface Barrier {
	capture: LocalWriteCapture;
	operationId: string;
	reason: string;
	refresh?: Promise<LocalVerificationResult>;
}
export interface LocalMoveState {
	file: TFile;
	path: string;
	ctime: number;
	property: string;
	kind: 'writing' | 'local-unconfirmed';
	reason?: string;
}
const reason = (error: unknown): string => {
	const code = error instanceof Error ? error.message : '';
	return /^(local-|note-|property-|field-|ownership-|frontmatter-|persisted-)/.test(code) && /^[a-z-]+$/.test(code)
		? code
		: 'local-operation-failed';
};

/** Local-only worker. No issue keys, account context, remote transport or Jira journal. */
export class LocalMoveService {
	private readonly barriers = new Map<string, Barrier>();
	private readonly active = new Map<string, LocalMoveState>();
	private readonly listeners = new Set<() => void>();
	private disposed = false;
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly capacity = 256,
	) {
		plugin.register(() => {
			this.disposed = true;
			this.barriers.clear();
			this.listeners.clear();
		});
		plugin.registerEvent(
			plugin.app.vault.on('modify', (file) => {
				for (const barrier of this.barriers.values())
					if (barrier.capture.file === file)
						void this.refresh(
							barrier.capture.file,
							barrier.capture.path,
							barrier.capture.ctime,
							barrier.capture.property,
						);
			}),
		);
	}
	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
	private emit(): void {
		if (this.disposed) return;
		for (const listener of this.listeners) {
			try {
				listener();
			} catch {
				/* A view cannot change the worker's result. */
			}
		}
	}
	states(file: TFile): LocalMoveState[] {
		return [
			...[...this.active.values()].filter((state) => state.file === file),
			...[...this.barriers.values()]
				.filter((barrier) => barrier.capture.file === file)
				.map((barrier) => ({
					file,
					path: barrier.capture.path,
					ctime: barrier.capture.ctime,
					property: barrier.capture.property,
					kind: 'local-unconfirmed' as const,
					reason: barrier.reason,
				})),
		];
	}
	blocksNoteMutation(path: string, ctime: number): boolean {
		return [...this.active.values(), ...[...this.barriers.values()].map((barrier) => barrier.capture)].some(
			(state) => state.ctime === ctime && (state.path === path || state.file.path === path),
		);
	}
	async preflight(
		input: Omit<LocalMoveRequest, 'targetColumnId'>,
		columnIds: readonly string[],
		environment: LocalMoveEnvironment,
	): Promise<TargetPermission[]> {
		const results: TargetPermission[] = [];
		let originReady = false;
		try {
			originReady = await environment.verifyOrigin(input.origin);
		} catch {
			/* Block below. */
		}
		for (const columnId of columnIds) {
			try {
				const key = this.key(input.path, input.ctime, input.property);
				if (!originReady) throw new Error('local-origin-changed');
				if (this.barriers.has(key)) throw new Error('local-verification-required');
				if (this.active.has(key)) throw new Error('local-operation-busy');
				this.assertCurrent({ ...input, targetColumnId: columnId }, environment);
				results.push({ columnId, state: 'allowed', actionIds: [] });
			} catch (error) {
				results.push({ columnId, state: 'blocked', actionIds: [], reason: reason(error) });
			}
		}
		return results;
	}
	private key(path: string, ctime: number, property: string): string {
		return JSON.stringify([path, ctime, property]);
	}
	private assertCurrent(request: LocalMoveRequest, environment: LocalMoveEnvironment): Scalar {
		if (this.disposed) throw new Error('local-service-disposed');
		assertLocalFile(this.plugin, request);
		const current = environment.current(request.file);
		if (
			!current ||
			current.config.mode !== 'local' ||
			!current.config.viewId ||
			current.property !== request.property ||
			current.sourceToken !== request.sourceToken ||
			JSON.stringify(current.origin) !== JSON.stringify(request.origin) ||
			boardRevisionsV2(current.config).operational !== request.operationalRevision
		)
			throw new Error('local-source-changed');
		getPropertyOwnership(this.plugin).assertLocalWrite(request.property, {
			basePath: request.origin.basePath,
			viewId: current.config.viewId,
		});
		const columns = current.config.columnsByProperty[request.property] ?? [];
		const matches = columns.filter((column) => column.id === request.targetColumnId);
		const values = matches[0]?.representedValues;
		if (matches.length !== 1 || values?.length !== 1 || !isScalar(values[0]) || values[0] === '')
			throw new Error('local-target-read-only');
		const target = values[0];
		if (
			columns
				.flatMap((column) => column.representedValues)
				.filter((value) => scalarId(value) === scalarId(target)).length !== 1
		)
			throw new Error('local-target-ambiguous');
		return target;
	}
	async move(input: LocalMoveRequest, environment: LocalMoveEnvironment): Promise<LocalMoveResult> {
		const operationId = input.operationId;
		let assigned = false,
			capture: LocalWriteCapture | undefined,
			key = '';
		try {
			const property = ownershipProperty(input.property);
			if (property !== input.property) throw new Error('field-read-only');
			const request = { ...input, expected: structuredClone(input.expected), origin: { ...input.origin } };
			key = this.key(request.path, request.ctime, property);
			if (this.barriers.has(key))
				return { kind: 'local-unconfirmed', operationId, reason: 'local-verification-required' };
			if (this.active.has(key)) throw new Error('local-operation-busy');
			if (this.barriers.size + this.active.size >= this.capacity) throw new Error('local-verification-capacity');
			this.active.set(key, {
				file: request.file,
				path: request.path,
				ctime: request.ctime,
				property,
				kind: 'writing',
			});
			this.emit();
			try {
				return await getPropertyOwnership(this.plugin).withProperties([property], async () => {
					const target = this.assertCurrent(request, environment);
					if (!(await environment.verifyOrigin(request.origin))) throw new Error('local-origin-changed');
					this.assertCurrent(request, environment);
					capture = {
						file: request.file,
						path: request.path,
						ctime: request.ctime,
						property,
						expected: request.expected,
						target,
					};
					const observed = localSourceValue(
						await readKanbanFrontmatter(this.plugin, request.file, true),
						property,
					);
					this.assertCurrent(request, environment);
					if (!sameLocalSource(observed, request.expected)) throw new Error('local-source-changed');
					if (sameLocalSource(observed, { kind: 'scalar', value: target }))
						return { kind: 'noop', operationId, observed };
					const persisted = await writeLocalKanbanProperty(
						this.plugin,
						capture,
						() => {
							this.assertCurrent(request, environment);
						},
						() => {
							assigned = true;
						},
					);
					return { kind: 'confirmed', operationId, observed: persisted };
				});
			} finally {
				this.active.delete(key);
			}
		} catch (error) {
			if (assigned && capture) {
				if (!this.disposed) this.barriers.set(key, { capture, operationId, reason: reason(error) });
				return { kind: 'local-unconfirmed', operationId, reason: reason(error) };
			}
			return { kind: 'blocked', operationId, reason: reason(error) };
		} finally {
			this.emit();
		}
	}
	/** Coalesced persisted observation only: never replay, rollback, or attribute an external value. */
	refresh(file: TFile, path: string, ctime: number, property: string): Promise<LocalVerificationResult> {
		const key = this.key(path, ctime, property),
			barrier = this.barriers.get(key);
		if (!barrier) return Promise.resolve({ kind: 'none' });
		if (barrier.refresh) return barrier.refresh;
		const run = async (): Promise<LocalVerificationResult> => {
			try {
				if (this.disposed || file !== barrier.capture.file) throw new Error('note-missing-or-reused');
				assertLocalFile(this.plugin, barrier.capture);
				const observed = localSourceValue(await readKanbanFrontmatter(this.plugin, file, true), property);
				if (this.disposed) throw new Error('local-service-disposed');
				assertLocalFile(this.plugin, barrier.capture);
				const relation = sameLocalSource(observed, { kind: 'scalar', value: barrier.capture.target })
					? 'target'
					: sameLocalSource(observed, barrier.capture.expected)
						? 'source'
						: 'external';
				this.barriers.delete(key);
				return { kind: 'observed', operationId: barrier.operationId, observed, relation };
			} catch (error) {
				barrier.reason = reason(error);
				return { kind: 'local-unconfirmed', operationId: barrier.operationId, reason: reason(error) };
			}
		};
		barrier.refresh = run().finally(() => {
			barrier.refresh = undefined;
			this.emit();
		});
		return barrier.refresh;
	}
}
const services = new WeakMap<JiraPlugin, LocalMoveService>();
export function getLocalMoveService(plugin: JiraPlugin): LocalMoveService {
	let service = services.get(plugin);
	if (!service) {
		service = new LocalMoveService(plugin);
		services.set(plugin, service);
	}
	return service;
}
