import type { TFile } from 'obsidian';
import type JiraPlugin from '../../main';
import type {
	BoardConfigV2,
	TargetPermission,
	IssueRef,
	MoveResult,
	StatusRoutingCandidateV2,
} from '../../interfaces/kanban';
import { kanbanProblem, type MoveService } from '../moveService';
import type { RequestContext } from '../../interfaces/kanban';
import { boardRevisionsV2 } from '../config/operationConfig';
import {
	getLocalMoveService,
	type LocalMoveEnvironment,
	type LocalMoveResult,
	type LocalMoveRequest,
	type LocalMoveSource,
} from './localMoveService';
import type { LocalSourceValue } from '../../file_operations/localKanbanMove';
import { createConnectionId } from '../../tools/migrateSettings';
import type { LocalVerificationResult } from './localMoveService';
import {
	createBoardDraft,
	saveBoardDraftV2,
	type BoardDraftSaveHostV2,
	type BoardDraftSaveResultV2,
} from '../config/boardDraft';

export interface NativeLocalMoveHost extends LocalMoveEnvironment {
	current(file: TFile): (LocalMoveSource & { expected: LocalSourceValue }) | null;
}
export interface MoveIntentV2 extends Omit<LocalMoveRequest, 'targetColumnId'> {
	mode: BoardConfigV2['mode'];
	jira?: { ref: IssueRef; generation: number; context: RequestContext };
	ordinary?: true;
}
export interface JiraMoveHostV2 {
	capture(file: TFile): { ref: IssueRef; generation: number; context: RequestContext } | null;
	assertConnection(context: RequestContext): void;
	run<T>(ref: IssueRef, operation: (service: MoveService) => Promise<T>): Promise<T | null>;
}
export interface OrdinaryPlacementHostV2 {
	isOrdinary(file: TFile): boolean;
	saveHost: BoardDraftSaveHostV2;
}
export type OrdinaryPlacementResultV2 = BoardDraftSaveResultV2 | { kind: 'blocked'; reason: string };

/** Explicit local/Jira dispatch; ordinary placement never borrows a Jira or property writer. */
export class MoveCoordinatorV2 {
	constructor(
		private readonly plugin: JiraPlugin,
		private readonly host: NativeLocalMoveHost,
		private readonly jiraHost?: JiraMoveHostV2,
		private readonly placementHost?: OrdinaryPlacementHostV2,
	) {}
	capture(file: TFile): MoveIntentV2 | null {
		const source = this.host.current(file);
		if (!source) return null;
		const ordinary = source.config.mode === 'jira' && this.placementHost?.isOrdinary(file);
		const jira = source.config.mode === 'jira' && !ordinary ? this.jiraHost?.capture(file) : undefined;
		if (source.config.mode === 'jira' && this.jiraHost && !jira && !ordinary) return null;
		return {
			operationId: createConnectionId(),
			file,
			path: file.path,
			ctime: file.stat.ctime,
			property: source.property,
			expected: structuredClone(source.expected),
			sourceToken: source.sourceToken,
			origin: { ...source.origin },
			operationalRevision: boardRevisionsV2(source.config).operational,
			mode: source.config.mode,
			...(jira ? { jira: { ...jira, ref: { ...jira.ref } } } : {}),
			...(ordinary ? { ordinary: true as const } : {}),
		};
	}
	private async currentOrdinary(intent: MoveIntentV2): Promise<ReturnType<NativeLocalMoveHost['current']>> {
		const current = (): ReturnType<NativeLocalMoveHost['current']> => {
			const now = this.host.current(intent.file);
			return intent.mode === 'jira' &&
				intent.ordinary &&
				!intent.jira &&
				this.placementHost?.isOrdinary(intent.file) &&
				now?.config.mode === 'jira' &&
				intent.file.path === intent.path &&
				intent.file.stat.ctime === intent.ctime &&
				now.property === intent.property &&
				now.sourceToken === intent.sourceToken &&
				boardRevisionsV2(now.config).operational === intent.operationalRevision &&
				JSON.stringify(now.origin) === JSON.stringify(intent.origin) &&
				JSON.stringify(now.expected) === JSON.stringify(intent.expected)
				? now
				: null;
		};
		return current() && (await this.host.verifyOrigin(intent.origin)) ? current() : null;
	}
	private async preflightOrdinary(intent: MoveIntentV2, ids: readonly string[]): Promise<TargetPermission[]> {
		const source = await this.currentOrdinary(intent);
		return ids.map((columnId) => ({
			columnId,
			state: source?.config.columnsByProperty[intent.property]?.some((column) => column.id === columnId)
				? 'allowed'
				: 'blocked',
			actionIds: [],
			...(!source
				? { reason: 'stale-source' }
				: !source.config.columnsByProperty[intent.property]?.some((column) => column.id === columnId)
					? { reason: 'local-target-read-only' }
					: {}),
		}));
	}
	async moveOrdinary(intent: MoveIntentV2, columnId: string): Promise<OrdinaryPlacementResultV2> {
		try {
			const source = await this.currentOrdinary(intent);
			if (!source || !this.placementHost) return { kind: 'blocked', reason: 'stale-source' };
			if (!source.config.columnsByProperty[intent.property]?.some((column) => column.id === columnId))
				return { kind: 'blocked', reason: 'local-target-read-only' };
			const draft = createBoardDraft(source.config);
			const placement = draft.cardPlacement[intent.property] ?? { ordinaryColumns: [], manualOrder: {} };
			placement.ordinaryColumns = [
				...placement.ordinaryColumns.filter((entry) => entry.path !== intent.path),
				{ path: intent.path, fileCtime: intent.ctime, columnId },
			];
			draft.cardPlacement[intent.property] = placement;
			return await saveBoardDraftV2(this.placementHost.saveHost, intent.origin, draft);
		} catch (error) {
			return { kind: 'blocked', reason: kanbanProblem(error) };
		}
	}
	private async currentJira(intent: MoveIntentV2): Promise<boolean> {
		const check = (): boolean => {
			if (intent.jira) this.jiraHost?.assertConnection(intent.jira.context);
			const now = this.host.current(intent.file),
				jira = this.jiraHost?.capture(intent.file);
			return (
				!!now &&
				!!jira &&
				!!intent.jira &&
				now.config.mode === 'jira' &&
				intent.file.path === intent.path &&
				intent.file.stat.ctime === intent.ctime &&
				now.property === intent.property &&
				now.sourceToken === intent.sourceToken &&
				boardRevisionsV2(now.config).operational === intent.operationalRevision &&
				JSON.stringify(now.expected) === JSON.stringify(intent.expected) &&
				JSON.stringify(now.origin) === JSON.stringify(intent.origin) &&
				JSON.stringify(jira) === JSON.stringify(intent.jira)
			);
		};
		return check() && (await this.host.verifyOrigin(intent.origin)) && check();
	}
	async moveJira(
		intent: MoveIntentV2,
		columnId: string,
		choice?: StatusRoutingCandidateV2,
		input?: import('../transitionFields').TransitionInput,
	): Promise<MoveResult> {
		const blocked = (reason: string): MoveResult => ({ kind: 'blocked', operationId: intent.operationId, reason });
		if (intent.mode !== 'jira' || !intent.jira || !this.jiraHost) return blocked('v2-moves-not-ready');
		if (choice && choice.connectionId !== intent.jira.ref.connectionId) return blocked('stale-source');
		try {
			if (!(await this.currentJira(intent))) return blocked('stale-source');
			return (
				(await this.jiraHost.run(intent.jira.ref, async (service) => {
					if (!(await this.currentJira(intent))) return blocked('stale-source');
					return service.move({
						operationId: createConnectionId(),
						source: intent.jira!.ref,
						groupingProperty: intent.property,
						sourceValue: intent.expected.kind === 'scalar' ? intent.expected.value : null,
						targetColumnId: columnId,
						dataGeneration: intent.jira!.generation,
						chosenTransitionId: choice?.transitionId,
						chosenDestinationStatusId: choice?.statusId,
						transitionInput: input,
					});
				})) ?? blocked('source-membership-changed')
			);
		} catch (error) {
			return blocked(kanbanProblem(error));
		}
	}
	private async preflightJira(
		intent: MoveIntentV2,
		ids: readonly string[],
		fresh = false,
	): Promise<TargetPermission[]> {
		const blocked = (reason: string): TargetPermission[] =>
			ids.map((columnId) => ({ columnId, state: 'blocked', reason, actionIds: [] }));
		try {
			if (!intent.jira || !this.jiraHost || !(await this.currentJira(intent))) return blocked('stale-source');
			const result = await this.jiraHost.run(intent.jira.ref, (service) =>
				service.preflight(intent.jira!.ref, ids, undefined, fresh),
			);
			return result && (await this.currentJira(intent)) ? result : blocked('stale-source');
		} catch (error) {
			return blocked(kanbanProblem(error));
		}
	}
	move(intent: MoveIntentV2, targetColumnId: string): Promise<LocalMoveResult> {
		if (intent.mode !== 'local')
			return Promise.resolve({
				kind: 'blocked',
				operationId: intent.operationId,
				reason: intent.mode === 'jira' ? 'v2-moves-not-ready' : 'board-mode-required',
			});
		return getLocalMoveService(this.plugin).move({ ...intent, targetColumnId }, this.host);
	}
	preflight(intent: MoveIntentV2, columnIds?: readonly string[], fresh = false): Promise<TargetPermission[]> {
		const source = this.host.current(intent.file);
		const ids = columnIds ?? (source?.config.columnsByProperty[intent.property] ?? []).map((column) => column.id);
		if (intent.ordinary) return this.preflightOrdinary(intent, ids);
		if (intent.mode === 'jira' && intent.jira && this.jiraHost) return this.preflightJira(intent, ids, fresh);
		if (intent.mode !== 'local')
			return Promise.resolve(
				ids.map((columnId) => ({
					columnId,
					state: 'blocked' as const,
					actionIds: [],
					reason: 'v2-moves-not-ready',
				})),
			);
		return getLocalMoveService(this.plugin).preflight(intent, ids, this.host);
	}
	refresh(intent: Pick<MoveIntentV2, 'file' | 'path' | 'ctime' | 'property'>): Promise<LocalVerificationResult> {
		return getLocalMoveService(this.plugin).refresh(intent.file, intent.path, intent.ctime, intent.property);
	}
}
