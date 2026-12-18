import { Component, Menu, Modal, Notice, setIcon } from 'obsidian';
import { HiddenNotesModal } from './HiddenNotesModal';
import { inspectorNoteInfo } from './inspectorNoteRow';
import { StatusRefreshModal } from './StatusRefreshModal';
import { tableRefreshPreferences, rememberTableRefresh } from './refreshPreferences';
import type { StatusRefreshTarget } from './statusRefresh';
import type { App, BasesQueryResult, BasesViewConfig, TFile, Value } from 'obsidian';
import type {
	BoardConfigV2,
	CardSnapshot,
	ColumnPresentationV2,
	IssueRef,
	Scalar,
	PendingKanbanSyncV1,
	OutdatedStatusDiagnosticV1,
	TargetPermission,
	StatusRoutingCandidateV2,
	ExactNoteIdentity,
} from '../interfaces/kanban';
import type { KanbanRuntime, KanbanViewSource, SavedBoardOriginV2 } from './kanbanRuntime';
import { decodeBoardConfig, type DecodedBoardConfigV2 } from './config/boardCodec';
import {
	createBoardDraft,
	refreshBoardDraftV2,
	saveBoardDraftV2,
	type BoardDraftSaveHostV2,
} from './config/boardDraft';
import { boardRevisionsV2, jiraOperationConfigV2 } from './config/operationConfig';
import { readKanbanDefaults, readLocalStageRegistry } from './config/settingsState';
import { resolveBoardSettings, resolveColumnPresentation } from './config/resolveSettings';
import { buildBoardV2, snapshotResultsV2, snapshotValue, type BoardSnapshot, type BoardModelV2 } from './boardModel';
import { getGrouping, normalizeProperty, scalarId, UNLISTED_ID, NO_VALUE_ID, isRecord } from './boardConfig';
import { KanbanCard, type CardRenderContext } from './cardRenderer';
import { ProgressiveCardColumn } from './ProgressiveCardColumn';
import { BoardSettingsModal } from './settings/BoardSettingsModal';
import { createConnectionId } from '../tools/migrateSettings';
import { useTranslations } from '../localization/translator';
import { paintColumnCollapse } from './columnCollapse';
import { resolveConfiguredColumnPresentation } from './config/columnPresentation';
import { NoteActions, type NoteActionTarget } from './noteActions';
import {
	collectBoardDiagnostics,
	projectDiagnosticMarks,
	type DiagnosticStores,
	type DiagnosticMarks,
	type BoardDiagnosticModel,
} from './boardDiagnostics';
import { BoardDiagnosticsModal } from './BoardDiagnosticsModal';
import { highlightCardSearch } from './searchHighlight';
import { connectionSuggester } from './settings/connectionSuggestion';
import { fetchDetailedTransitions, fetchIssueFields } from '../api/issues';
import { captureRequestContext, resolveContextConnection } from '../tools/kanbanConnection';
import {
	canonicalStatus,
	noteProperty,
	readKanbanFrontmatter,
	parseKanbanFrontmatter,
} from '../file_operations/kanbanMove';
import { verifySavedBoardOrigin } from './config/savedOrigin';
import { MoveCoordinatorV2, type NativeLocalMoveHost, type MoveIntentV2 } from './moves/moveCoordinator';
import { nativeLocalExpected, savedLocalGrouping } from './moves/nativeLocalSource';
import type { LocalSourceValue } from '../file_operations/localKanbanMove';
import { getPropertyOwnership } from './moves/propertyOwnership';
import { LocalPropertyModal } from './settings/LocalPropertyModal';
import { KanbanMoveModal } from '../modals/kanbanMove';
import { moveReason } from './moveMessages';
import { localMoveWarning } from './localMoveFeedback';
import { BoardDrag } from './boardDrag';
import { canRequestScopedMutation } from '../api/nodeMutationTransport';
import { ViewPlacementQueueV2 } from './moves/viewPlacementQueue';
import { placeOrdinaryCardV2, positionCardV2 } from './moves/manualOrder';
import { BoardActivityModal } from './BoardActivityModal';
import type { ActivityKindV1, BoardActivityEventV1 } from './boardActivity';
import { CreationSettingsDraftV2 } from './config/creationSettings';
import { LocalCardModal } from './creation/LocalCardModal';
import { localCardContent, localCardPath } from './creation/localCard';
import { isLocalCard } from '../tools/cacheUtils';
import { ensureVaultFolder } from '../tools/filesUtils';
import { boardJiraCreation } from './creation/boardJiraCreation';
import type { JiraCardContext } from './creation/JiraCardForm';
import { importBoardIssue } from './creation/boardIssueImport';
import { importConnections, preferredImportConnection } from './creation/importPreferences';
import { bindNoteJira } from './creation/noteJiraBinding';
import { nativeFieldKind, type NativeFieldKind, type FieldSearch } from './fieldPresentation';
import { openFieldSearch } from './fieldSearch';

const t = useTranslations('kanban').t;
type BoardAccess = Pick<BasesViewConfig, 'get' | 'set' | 'getOrder'>;
interface PlacementCaptureV2 {
	file: TFile;
	identity: ExactNoteIdentity;
	property: string;
	columnId: string;
	parentPath: string | null;
	siblings: ExactNoteIdentity[];
	origin: SavedBoardOriginV2;
	operational: string;
	native: string;
	siblingNative: string;
}
export class V2BoardSurface extends Component {
	readonly moveCoordinator: MoveCoordinatorV2 | null;
	private readonly localExpected = new Map<TFile, LocalSourceValue>();
	readonly el = document.createElement('div');
	private readonly board = document.createElement('div');
	private readonly warning = document.createElement('div');
	private readonly localFeedback = document.createElement('div');
	private localFeedbackOwner: Component | null = null;
	private lastLocalIntent: MoveIntentV2 | null = null;
	private drag: BoardDrag | null = null;
	private dragPreflight: Promise<TargetPermission[]> | null = null;
	private dragGeneration = 0;
	private dragIntent: MoveIntentV2 | null = null;
	private dragPosition: PlacementCaptureV2 | null = null;
	private readonly placementQueue: ViewPlacementQueueV2;
	private nativeDataStamp = '';
	private readonly search = document.createElement('input');
	private readonly menuButton = document.createElement('button');
	private readonly hiddenButton = document.createElement('button');
	private readonly diagnosticsButton = document.createElement('button');
	private readonly refreshButton = document.createElement('button');
	private diagnosticsModal: BoardDiagnosticsModal | null = null;
	private statusModal: StatusRefreshModal | null = null;
	private readonly knownMarks = new WeakMap<TFile, DiagnosticMarks>();
	private readonly sourceReasons = new Map<string, string | undefined>();
	private operationStores: DiagnosticStores = { pending: [], outdated: [] };
	private readonly cards = new Map<string, KanbanCard>();
	private readonly cardSignatures = new Map<string, string>();
	private contentVersion = 0;
	private renderedStructure = '';
	private readonly connectionSuggestions = new Map<string, string>();
	private connectionRevision = '';
	private suggestConnection = connectionSuggester([]);
	private searchTimer: number | undefined;
	private searchText = '';
	private fieldSearch: FieldSearch | null = null;
	private dateTimer = 0;
	private get hasSearch(): boolean {
		return !!this.searchText || !!this.fieldSearch;
	}
	private readonly collapseDesired = new Map<string, { property: string; id: string; collapsed: boolean }>();
	private readonly pendingDropStarts = new Map<
		TFile,
		{
			intent: MoveIntentV2;
			columnId: string;
			native: string;
		}
	>();
	private readonly versions = new Map<string, { file: TFile; signature: string; version: number }>();
	private sequence = 0;
	private snapshot: BoardSnapshot | null = null;
	private model: BoardModelV2 | null = null;
	private decoded: DecodedBoardConfigV2 | null = null;
	private activeModal: Modal | null = null;
	private columnsOwner: Component | null = null;
	private readonly saveHost: BoardDraftSaveHostV2;
	private disposed = false;
	private readonly searchExpanded = new Set<string>();
	private defaultsUnavailable = false;
	private collapseSaving = false;
	private collapseUnconfirmed = false;
	private layoutProperties: string[] = [];
	private layoutSample: CardSnapshot | undefined;
	private readonly layoutPropertyKinds = new Map<string, NativeFieldKind>();
	private readonly noteActions: NoteActions;
	private readonly columnScroll = new Map<string, number>();
	private readonly loadedPrefixes = new Map<string, number>();
	private readonly lazyColumns = new Map<string, ProgressiveCardColumn>();
	constructor(
		private readonly app: App,
		private readonly access: BoardAccess,
		private readonly sourceView: KanbanViewSource,
		private readonly runtime: KanbanRuntime | undefined,
		private readonly changed: () => void,
		private readonly readValues: (
			file: TFile,
			properties: readonly string[],
		) => ReadonlyMap<string, Value | null> | null,
	) {
		super();
		this.saveHost = {
			readOrigin: () => this.runtime?.captureBoardOrigin(this.sourceView, this.access.get('jiraKanban')) ?? null,
			setRaw: (raw) => this.access.set('jiraKanban', raw),
			verify: (raw, expected) =>
				this.runtime?.verifyBoardSave(this.sourceView, expected, raw) ?? Promise.resolve(false),
		};
		this.placementQueue = new ViewPlacementQueueV2(
			runtime?.plugin ?? this,
			this.saveHost,
			() => this.access.get('jiraKanban'),
			() => {
				if (this.disposed) return;
				if (
					this.placementQueue.confirmedRaw === this.access.get('jiraKanban') &&
					this.saveHost.readOrigin()?.raw === this.placementQueue.confirmedRaw
				)
					this.decoded = decodeBoardConfig(this.placementQueue.confirmedRaw);
				if (this.placementQueue.unconfirmed) {
					this.collapseUnconfirmed = true;
					this.warning.textContent = t('v2.save-unconfirmed');
				}
				this.render();
			},
		);
		this.register(() => this.placementQueue.dispose());
		this.moveCoordinator = runtime
			? new MoveCoordinatorV2(
					runtime.plugin,
					{
						current: (file) => this.localMoveSource(file),
						verifyOrigin: (expected) => verifySavedBoardOrigin(app, expected),
					},
					{
						capture: (file) => {
							const card = this.snapshot?.cards.get(file.path),
								config = this.currentConfig();
							if (
								!card ||
								card.file !== file ||
								config?.mode !== 'jira' ||
								!canRequestScopedMutation() ||
								!card.issueRef ||
								card.pending ||
								card.readOnlyReason
							)
								return null;
							const source = this.sourceView.source(card.issueRef);
							try {
								getPropertyOwnership(runtime.plugin).assertJiraWrite([
									this.snapshot!.property,
									config.jira.fields.status,
								]);
								return source
									? {
											ref: { ...card.issueRef },
											generation: source.dataGeneration,
											context: captureRequestContext(
												runtime.plugin.settings.connections,
												card.issueRef.connectionId,
											),
										}
									: null;
							} catch {
								return null;
							}
						},
						assertConnection: (context) => {
							resolveContextConnection(runtime.plugin.settings.connections, context);
						},
						run: (ref, operation) => runtime.run(this.sourceView, ref, operation),
					},
					{
						isOrdinary: (file) =>
							this.snapshot?.cards.get(file.path)?.file === file &&
							this.snapshot.cards.get(file.path)?.membership?.kind === 'ordinary',
						saveHost: this.saveHost,
					},
				)
			: null;
		this.register(() => this.statusModal?.close());
		this.noteActions = this.addChild(
			new NoteActions(
				app,
				runtime,
				(path) => this.noteActionTarget(path),
				(message) => {
					new Notice(message);
				},
				(menu, target) => this.extendLocalNoteMenu(menu, target),
			),
		);
		this.registerDomEvent(window, 'resize', () => this.noteActions.dismiss());
		this.registerDomEvent(this.el, 'scroll', () => this.noteActions.dismiss(), true);
		this.el.className = 'jira-kanban-v2';
		Object.assign(this.el.style, { display: 'flex', flexDirection: 'column', flex: '1', minHeight: '0' });
		const toolbar = document.createElement('div');
		toolbar.className = 'jira-kanban-toolbar';
		this.search.type = 'search';
		this.search.placeholder = t('v2.search');
		this.search.setAttribute('aria-label', t('v2.search'));
		setIcon(this.menuButton, 'more-horizontal');
		this.menuButton.dataset.action = 'board-menu';
		this.menuButton.setAttribute('aria-label', t('v2.board-menu'));
		this.menuButton.setAttribute('aria-haspopup', 'menu');
		this.hiddenButton.dataset.action = 'inspect-hidden';
		this.hiddenButton.hidden = true;
		this.diagnosticsButton.dataset.action = 'board-diagnostics';
		this.diagnosticsButton.setAttribute('aria-haspopup', 'dialog');
		this.diagnosticsButton.hidden = true;
		this.refreshButton.dataset.action = 'refresh-board';
		this.refreshButton.hidden = !runtime;
		this.refreshButton.setAttribute('aria-label', t('v2.board-refresh.title'));
		this.refreshButton.setAttribute('title', t('v2.board-refresh.title'));
		this.refreshButton.setAttribute('aria-haspopup', 'dialog');
		setIcon(this.refreshButton, 'refresh-cw');
		toolbar.append(this.search, this.hiddenButton, this.diagnosticsButton, this.refreshButton, this.menuButton);
		this.warning.className = 'jira-kanban-warning';
		this.warning.setAttribute('role', 'status');
		this.board.className = 'jira-kanban-board';
		this.localFeedback.className = 'jira-kanban-notices jira-kanban-issue-notice';
		this.localFeedback.setAttribute('role', 'status');
		this.localFeedback.hidden = true;
		this.el.append(toolbar, this.warning, this.localFeedback, this.board);
		if (runtime?.plugin.localMoves)
			this.register(runtime.plugin.localMoves.subscribe(() => this.updateLocalState()));
		this.registerDomEvent(this.search, 'input', () => {
			window.clearTimeout(this.searchTimer);
			this.searchTimer = window.setTimeout(() => {
				this.searchText = this.search.value;
				this.fieldSearch = null;
				this.search.setAttribute('aria-label', t('v2.search'));
				this.searchExpanded.clear();
				this.render();
			}, 160);
		});
		this.registerDomEvent(this.menuButton, 'click', () => this.openMenu());
		this.registerDomEvent(this.refreshButton, 'click', () => {
			if (!this.snapshot || !this.runtime) return;
			this.refreshStatuses(
				[...this.snapshot.cards.values()].map((card) => ({
					path: card.filePath,
					fileCtime: card.fileCtime,
					ref: card.issueRef,
				})),
				'all',
			);
		});
		this.registerDomEvent(this.hiddenButton, 'click', () => this.inspectHidden());
		this.registerDomEvent(this.diagnosticsButton, 'click', () => this.inspectDiagnostics());
		this.register(() => {
			this.disposed = true;
			this.pendingDropStarts.clear();
			this.drag?.destroy();
			this.drag = null;
			window.clearTimeout(this.searchTimer);
			window.clearInterval(this.dateTimer);
			this.activeModal?.close();
			this.statusModal?.close();
			this.el.remove();
			this.cards.clear();
			this.cardSignatures.clear();
			this.versions.clear();
			this.localExpected.clear();
		});
	}
	private currentConfig(): BoardConfigV2 | null {
		return this.placementQueue.projection(this.access.get('jiraKanban')) ?? this.decoded?.config ?? null;
	}
	private localMoveSource(
		file: TFile,
		eligibilityOrigin?: SavedBoardOriginV2 | null,
	): ReturnType<NativeLocalMoveHost['current']> {
		const card = this.snapshot?.cards.get(file.path),
			config = this.currentConfig(),
			expected = this.localExpected.get(file);
		if (
			this.disposed ||
			!card ||
			card.file !== file ||
			file.stat.ctime !== card.fileCtime ||
			this.app.vault.getFileByPath(file.path) !== file ||
			!config ||
			!expected ||
			this.decoded?.readOnly ||
			(this.decoded?.raw !== this.access.get('jiraKanban') &&
				!this.placementQueue.owns(this.access.get('jiraKanban'))) ||
			this.collapseSaving ||
			this.collapseUnconfirmed
		)
			return null;
		const origin =
			eligibilityOrigin === undefined
				? (this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin())
				: eligibilityOrigin;
		if (!origin) return null;
		const property = this.snapshot!.property;
		if (savedLocalGrouping(origin, config) !== property) return null;
		return {
			config,
			property,
			expected,
			origin,
			sourceToken: JSON.stringify([
				origin.basePath,
				origin.baseCtime,
				origin.viewName,
				origin.sourceRevision,
				config.viewId,
				property,
				file.path,
				card.fileCtime,
			]),
		};
	}
	private updateLocalState(): void {
		if (this.disposed || !this.runtime) return;
		const service = this.runtime.plugin.localMoves;
		if (!service) return;
		const origin = this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin();
		for (const card of this.snapshot?.cards.values() ?? []) {
			const rendered = this.cards.get(card.filePath);
			rendered?.setLocalMoveState(service.states(card.file), () => void this.refreshLocalFile(card.file));
			rendered?.setLocalDrag(this.canLocalDrag(card.filePath, origin));
		}
		if (
			this.localFeedback.dataset.kind === 'unconfirmed' &&
			this.lastLocalIntent &&
			!service.states(this.lastLocalIntent.file).some((state) => state.kind === 'local-unconfirmed')
		)
			this.showLocalFeedback(t('v2.local-moves.observed-event', { path: this.lastLocalIntent.path }));
		this.installLocalDrag();
	}
	private showLocalFeedback(
		message: string,
		intent?: Pick<MoveIntentV2, 'file' | 'path' | 'ctime' | 'property'>,
	): void {
		if (this.disposed) return;
		if (this.localFeedbackOwner) this.removeChild(this.localFeedbackOwner);
		this.localFeedbackOwner = null;
		if (!intent) {
			this.localFeedback.replaceChildren();
			this.localFeedback.hidden = true;
			this.localFeedback.dataset.kind = 'result';
			new Notice(message);
			return;
		}
		this.localFeedback.replaceChildren(document.createTextNode(message));
		this.localFeedback.hidden = false;
		this.localFeedback.dataset.kind = intent ? 'unconfirmed' : 'result';
		if (intent) {
			const owner = this.addChild(new Component());
			this.localFeedbackOwner = owner;
			this.localFeedback.replaceChildren();
			localMoveWarning(this.localFeedback, owner, {
				metadata: `${intent.path} · ${intent.property}`,
				detail: message.startsWith(intent.path + ': ') ? message.slice(intent.path.length + 2) : message,
				action: 'refresh-local-outcome',
				refresh: () => void this.refreshLocalIntent(intent),
			});
		}
	}
	private async refreshLocalIntent(
		intent: Pick<MoveIntentV2, 'file' | 'path' | 'ctime' | 'property'>,
	): Promise<void> {
		const result = await this.moveCoordinator?.refresh(intent);
		if (!result || this.disposed) return;
		if (result.kind === 'observed') {
			const value =
				result.observed.kind === 'scalar'
					? String(result.observed.value).slice(0, 200)
					: t(`v2.local-moves.value-${result.observed.kind}`);
			this.showLocalFeedback(t(`v2.local-moves.observed-${result.relation}`, { path: intent.path, value }));
		} else if (result.kind === 'none')
			this.showLocalFeedback(t('v2.local-moves.observed-event', { path: intent.path }));
		else
			this.showLocalFeedback(
				t('v2.local-moves.refresh-failed', { path: intent.path }) + ' ' + moveReason(result.reason),
				intent,
			);
		this.changed();
	}
	private async refreshLocalFile(file: TFile): Promise<void> {
		const states = this.runtime?.plugin.localMoves?.states(file) ?? [];
		for (const state of states.filter((state) => state.kind === 'local-unconfirmed'))
			await this.refreshLocalIntent(state);
	}
	private extendLocalNoteMenu(menu: Menu, target: NoteActionTarget): void {
		const card = this.snapshot?.cards.get(target.path);
		if (!card || card.file !== target.file || card.fileCtime !== target.ctime) return;
		const states = this.runtime?.plugin.localMoves?.states(card.file) ?? [];
		if (states.some((state) => state.kind === 'local-unconfirmed'))
			menu.addItem((item) =>
				item
					.setTitle(t('v2.local-moves.refresh'))
					.setIcon('refresh-cw')
					.onClick(() => void this.refreshLocalFile(card.file)),
			);
		const position = this.capturePosition(card.file);
		if (position) {
			this.extendHierarchyMenu(menu, position);
			const index = position.siblings.findIndex((item) => item.path === target.path);
			const actions = [
				{ key: 'up', anchor: position.siblings[index - 1], side: 'before' as const, icon: 'arrow-up' },
				{ key: 'down', anchor: position.siblings[index + 1], side: 'after' as const, icon: 'arrow-down' },
				{
					key: 'top',
					anchor: index > 0 ? position.siblings[0] : undefined,
					side: 'before' as const,
					icon: 'arrow-up-to-line',
				},
				{
					key: 'bottom',
					anchor:
						index < position.siblings.length - 1
							? position.siblings[position.siblings.length - 1]
							: undefined,
					side: 'after' as const,
					icon: 'arrow-down-to-line',
				},
			];
			for (const action of actions)
				menu.addItem((item) =>
					item
						.setTitle(t(`v2.position.${action.key}`))
						.setIcon(action.icon)
						.setDisabled(!action.anchor)
						.onClick(() => {
							if (action.anchor) this.positionNote(position, action.anchor.path, action.side);
						}),
				);
		}
		if (this.currentConfig()?.mode === 'jira') {
			if (card.membership?.kind === 'ordinary') {
				menu.addItem((item) =>
					item
						.setTitle(t('v2.local-moves.move'))
						.setIcon('move-right')
						.setDisabled(!this.moveCoordinator?.capture(card.file) || states.length > 0)
						.onClick(() => this.openLocalMove(card.file)),
				);
				return;
			}
			menu.addItem((item) =>
				item
					.setTitle(t('v2.jira-moves.move'))
					.setIcon('move-right')
					.setDisabled(
						!this.moveCoordinator?.capture(card.file) ||
							!!card.pending ||
							!!card.readOnlyReason ||
							(!!card.issueRef && !!this.runtime?.isBusy(card.issueRef)),
					)
					.onClick(() => {
						const intent = this.moveCoordinator?.capture(card.file);
						if (intent) this.openJiraMove(intent);
					}),
			);
			return;
		}
		if (this.currentConfig()?.mode !== 'local') return;
		menu.addItem((item) =>
			item
				.setTitle(t('v2.local-moves.move'))
				.setIcon('move-right')
				.setDisabled(!this.moveCoordinator?.capture(card.file) || states.length > 0)
				.onClick(() => this.openLocalMove(card.file)),
		);
	}
	private openLocalMove(file: TFile): void {
		const coordinator = this.moveCoordinator,
			intent = coordinator?.capture(file),
			config = this.currentConfig();
		if (!coordinator || !intent || (intent.mode !== 'local' && !intent.ordinary) || !config) return;
		const targets = (config.columnsByProperty[intent.property] ?? []).map((column) => ({
			id: column.id,
			label: column.label,
		}));
		if (!targets.length) {
			this.showLocalFeedback(t('v2.local-moves.no-targets'));
			return;
		}
		const modal = new KanbanMoveModal(
			this.app,
			intent.path,
			targets,
			() =>
				this.preflightIntent(
					intent,
					targets.map((target) => target.id),
				),
			(columnId) => {
				void this.performLocalMove(intent, columnId);
			},
			undefined,
			undefined,
			{ title: this.snapshot?.cards.get(intent.path)?.summary || file.basename, path: intent.path },
		);
		this.activeModal?.close();
		this.activeModal = modal;
		modal.open();
	}
	private async performLocalMove(
		intent: MoveIntentV2,
		columnId: string,
		insertion?: import('./boardDrag').DropInsertion,
	): Promise<void> {
		const started = performance.now();
		if (intent.ordinary) {
			const captured = this.capturePosition(intent.file);
			if (
				!captured ||
				captured.property !== intent.property ||
				captured.operational !== intent.operationalRevision ||
				JSON.stringify(this.localExpected.get(intent.file)) !== JSON.stringify(intent.expected)
			)
				return;
			const siblings = (this.model?.columns.find((column) => column.id === columnId)?.cardIds ?? [])
				.filter((path) => path !== intent.path)
				.map((path) => this.capturePosition(this.snapshot!.cards.get(path)!.file));
			if (siblings.some((entry) => !entry || entry.parentPath !== null)) return;
			const targetSiblings = siblings.map((entry) => entry!.identity);
			const requested =
				insertion && 'atStart' in insertion
					? targetSiblings.length
						? { path: targetSiblings[0].path, side: 'before' as const }
						: undefined
					: insertion;
			const anchor = requested && targetSiblings.find((entry) => entry.path === requested.path);
			if (requested && !anchor) return;
			const result = await this.placementQueue.enqueue(
				(config) =>
					placeOrdinaryCardV2(config, {
						property: intent.property,
						columnId,
						source: captured.identity,
						visibleSiblings: targetSiblings,
						...(anchor && requested ? { insertion: { anchor, side: requested.side } } : {}),
					}),
				() =>
					this.validPlacement(captured) &&
					siblings.every((entry) => this.validPlacement(entry!)) &&
					JSON.stringify(
						this.model?.columns
							.find((column) => column.id === columnId)
							?.cardIds.filter((path) => path !== intent.path),
					) === JSON.stringify(targetSiblings.map((entry) => entry.path)) &&
					this.snapshot?.cards.get(intent.path)?.membership?.kind === 'ordinary' &&
					JSON.stringify(this.localExpected.get(intent.file)) === JSON.stringify(intent.expected),
			);
			this.recordActivity(
				'ordinary-placement',
				result.kind,
				intent.origin,
				intent.file,
				'reason' in result ? result.reason : undefined,
				intent.operationId,
				columnId,
				undefined,
				performance.now() - started,
			);
			if (!this.disposed && result.kind === 'blocked') this.showLocalFeedback(moveReason(result.reason));
			return;
		}
		const reconciled = await this.reconcilePlacementIntent(intent);
		if (!reconciled) return;
		intent = reconciled;
		if (intent.mode === 'jira') {
			const permissions = await this.preflightIntent(intent, [columnId]);
			const permission = permissions?.[0];
			if (this.disposed) return;
			if (
				(permission?.reason === 'action-choice-required' ||
					permission?.candidates?.some((c) => c.inputFields?.length)) &&
				permission.candidates?.length
			) {
				this.openJiraMove(intent, columnId, !!insertion && 'atStart' in insertion);
				return;
			}
			if (permission?.state === 'allowed')
				await this.performJiraMove(
					intent,
					columnId,
					permission.candidates?.[0],
					undefined,
					!!insertion && 'atStart' in insertion,
				);
			else if (intent.jira) {
				this.runtime?.report(intent.jira.ref, {
					kind: 'blocked',
					operationId: intent.operationId,
					reason: permission?.reason ?? 'transition-unavailable',
				});
				this.recordActivity(
					'jira-move',
					'blocked',
					intent.origin,
					intent.file,
					permission?.reason ?? 'transition-unavailable',
					intent.operationId,
					columnId,
					intent.jira.ref,
				);
			}
			return;
		}
		const result = await this.moveCoordinator?.move(intent, columnId);
		if (!result || this.disposed) return;
		this.recordActivity(
			'local-move',
			result.kind,
			intent.origin,
			intent.file,
			'reason' in result ? result.reason : undefined,
			result.operationId,
			columnId,
			undefined,
			performance.now() - started,
		);
		this.lastLocalIntent = intent;
		this.showLocalFeedback(
			t(`v2.local-moves.result-${result.kind}`, { path: intent.path }) +
				('reason' in result ? ' ' + moveReason(result.reason) : ''),
			result.kind === 'local-unconfirmed' ? intent : undefined,
		);
		if (result.kind === 'confirmed' || result.kind === 'noop') this.localFeedback.hidden = true;
		if ((result.kind === 'confirmed' || result.kind === 'noop') && insertion && 'atStart' in insertion)
			this.queueDropStart(intent, columnId);
		this.updateLocalState();
	}
	private openJiraMove(intent: MoveIntentV2, onlyColumn?: string, atStart = false): void {
		if (!intent.jira || !this.moveCoordinator) return;
		const config = this.currentConfig(),
			card = this.snapshot?.cards.get(intent.path);
		if (!config || !card) return;
		const targets = (config.columnsByProperty[intent.property] ?? [])
			.filter((column) => !onlyColumn || column.id === onlyColumn)
			.map((column) => ({ id: column.id, label: column.label }));
		const connection = this.runtime?.plugin.settings.connections.find(
			(item) => item.connectionId === intent.jira!.ref.connectionId,
		);
		const modal = new KanbanMoveModal(
			this.app,
			intent.jira.ref.issueKey,
			targets,
			(_publish, fresh = false) =>
				this.preflightIntent(
					intent,
					targets.map((target) => target.id),
					fresh,
				),
			(columnId, actionId, statusId, input) => {
				const choice =
					actionId && statusId
						? {
								connectionId: intent.jira!.ref.connectionId,
								transitionId: actionId,
								statusId,
								label: '',
							}
						: undefined;
				void this.performJiraMove(intent, columnId, choice, input, atStart);
			},
			connection
				? connection.jiraUrl.replace(/\/$/, '') + '/browse/' + encodeURIComponent(intent.jira.ref.issueKey)
				: undefined,
			onlyColumn ? { columnId: onlyColumn, state: 'checking', actionIds: [] } : undefined,
			{ title: card.summary || card.file.basename, path: intent.path },
			true,
			intent.jira.context.apiVersion,
		);
		this.activeModal?.close();
		this.activeModal = modal;
		modal.open();
	}
	private async performJiraMove(
		intent: MoveIntentV2,
		columnId: string,
		choice?: StatusRoutingCandidateV2,
		input?: import('./transitionFields').TransitionInput,
		atStart = false,
	): Promise<void> {
		const started = performance.now();
		const reconciled = await this.reconcilePlacementIntent(intent);
		if (!reconciled) return;
		intent = reconciled;
		if (!intent.jira || !this.moveCoordinator) return;
		const result = await this.moveCoordinator.moveJira(intent, columnId, choice, input);
		if (atStart && (result.kind === 'success' || result.kind === 'no-op')) this.queueDropStart(intent, columnId);
		this.recordActivity(
			'jira-move',
			result.kind,
			intent.origin,
			intent.file,
			'reason' in result ? result.reason : undefined,
			result.operationId,
			columnId,
			intent.jira.ref,
			performance.now() - started,
		);
		this.runtime?.report(intent.jira.ref, result, {
			view: this.sourceView,
			file: intent.file,
			property: intent.property,
		});
		const current = this.snapshot?.cards.get(intent.path);
		if (current) this.runtime?.consume(current, intent.property);
		if (!this.disposed) this.updateOperationState();
	}
	private async reconcilePlacementIntent(intent: MoveIntentV2): Promise<MoveIntentV2 | null> {
		if (!(await this.placementQueue.waitForIdle()) || this.disposed) return null;
		const origin = this.placementQueue.reconcile(intent.origin);
		if (!origin) {
			this.showLocalFeedback(moveReason('stale-source'));
			return null;
		}
		return { ...intent, origin };
	}
	private async preflightIntent(
		intent: MoveIntentV2,
		ids: readonly string[],
		fresh = false,
	): Promise<TargetPermission[]> {
		if (intent.ordinary) {
			const captured = this.capturePosition(intent.file);
			const valid =
				!!captured &&
				captured.property === intent.property &&
				captured.operational === intent.operationalRevision &&
				this.snapshot?.cards.get(intent.path)?.membership?.kind === 'ordinary' &&
				this.localMoveSource(intent.file)?.sourceToken === intent.sourceToken &&
				JSON.stringify(this.localExpected.get(intent.file)) === JSON.stringify(intent.expected) &&
				(['basePath', 'baseCtime', 'viewName', 'sourceRevision'] as const).every(
					(key) => captured.origin[key] === intent.origin[key],
				);
			return ids.map((columnId) => ({
				columnId,
				state:
					valid &&
					this.currentConfig()?.columnsByProperty[intent.property]?.some((column) => column.id === columnId)
						? 'allowed'
						: 'blocked',
				actionIds: [],
				...(!valid ? { reason: 'stale-source' } : {}),
			}));
		}
		const current = await this.reconcilePlacementIntent(intent);
		return current && this.moveCoordinator
			? this.moveCoordinator.preflight(current, ids, fresh)
			: ids.map((columnId) => ({ columnId, state: 'blocked', reason: 'stale-source', actionIds: [] }));
	}
	private capturePosition(file: TFile, eligibilityOrigin?: SavedBoardOriginV2 | null): PlacementCaptureV2 | null {
		const config = this.currentConfig(),
			card = this.snapshot?.cards.get(file.path),
			model = this.model;
		if (
			this.disposed ||
			!config ||
			!model ||
			!card ||
			card.file !== file ||
			card.fileCtime !== file.stat.ctime ||
			this.app.vault.getFileByPath(file.path) !== file ||
			!['local', 'jira'].includes(config.mode) ||
			this.decoded?.readOnly ||
			(this.decoded?.raw !== this.access.get('jiraKanban') &&
				!this.placementQueue.owns(this.access.get('jiraKanban'))) ||
			this.collapseSaving ||
			this.collapseUnconfirmed ||
			this.placementQueue.unconfirmed
		)
			return null;
		const origin =
			eligibilityOrigin === undefined
				? (this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin())
				: eligibilityOrigin;
		if (!origin || savedLocalGrouping(origin, config) !== this.snapshot!.property) return null;
		const displayed = model.cards.get(file.path);
		if (!displayed || !model.sourcePaths.has(file.path)) return null;
		let top = displayed;
		const visited = new Set<string>();
		while (top.displayedParentPath) {
			if (visited.has(top.filePath)) return null;
			visited.add(top.filePath);
			const parent = model.cards.get(top.displayedParentPath);
			if (!parent) return null;
			top = parent;
		}
		const column = model.columns.find((item) => item.cardIds.includes(top.filePath));
		if (!column) return null;
		const parentPath = displayed.displayedParentPath ?? null;
		const paths = parentPath ? model.cards.get(parentPath)!.displayedChildren : column.cardIds;
		return {
			file,
			identity: { path: file.path, fileCtime: file.stat.ctime },
			property: this.snapshot!.property,
			columnId: column.id,
			parentPath,
			siblings: paths.map((path) => ({ path, fileCtime: model.cards.get(path)!.fileCtime })),
			origin,
			operational: boardRevisionsV2(config).operational,
			native: JSON.stringify([card.actualGroupValue, card.parentKey]),
			siblingNative: JSON.stringify(
				paths.map((path) => {
					const item = this.snapshot!.cards.get(path)!;
					return [path, item.actualGroupValue, item.parentKey];
				}),
			),
		};
	}
	private positionNote(captured: PlacementCaptureV2, anchorPath: string, side: 'before' | 'after'): void {
		const started = performance.now();
		const anchor = captured.siblings.find((item) => item.path === anchorPath);
		if (!anchor) return;
		void this.placementQueue
			.enqueue(
				(config) =>
					positionCardV2(config, {
						property: captured.property,
						columnId: captured.columnId,
						source: captured.identity,
						visibleSiblings: captured.siblings,
						anchor,
						side,
					}),
				() => this.validPlacement(captured),
			)
			.then((result) => {
				this.recordActivity(
					'order',
					result.kind,
					captured.origin,
					captured.file,
					'reason' in result ? result.reason : undefined,
					undefined,
					captured.columnId,
					undefined,
					performance.now() - started,
				);
				if (!this.disposed && result.kind === 'blocked') this.showLocalFeedback(moveReason(result.reason));
			});
	}
	private queueDropStart(intent: MoveIntentV2, columnId: string): void {
		if (this.disposed) return;
		const card = this.snapshot?.cards.get(intent.file.path);
		this.pendingDropStarts.set(intent.file, {
			intent,
			columnId,
			native: JSON.stringify([card?.actualGroupValue, card?.parentKey]),
		});
		this.flushDropStarts();
	}
	private flushDropStarts(): void {
		for (const [file, request] of this.pendingDropStarts) {
			const { intent, columnId } = request;
			const config = this.currentConfig();
			if (
				this.disposed ||
				!config ||
				this.snapshot?.property !== intent.property ||
				file.stat.ctime !== intent.ctime ||
				this.app.vault.getFileByPath(file.path) !== file ||
				boardRevisionsV2(config).operational !== intent.operationalRevision
			) {
				this.pendingDropStarts.delete(file);
				continue;
			}
			const captured = this.capturePosition(file);
			if (
				captured &&
				!(['basePath', 'baseCtime', 'viewName', 'sourceRevision'] as const).every(
					(key) => captured.origin[key] === intent.origin[key],
				)
			) {
				this.pendingDropStarts.delete(file);
				continue;
			}
			if (!captured || captured.columnId !== columnId) {
				const card = this.snapshot?.cards.get(file.path);
				if (!card || JSON.stringify([card.actualGroupValue, card.parentKey]) !== request.native)
					this.pendingDropStarts.delete(file);
				continue;
			}
			this.pendingDropStarts.delete(file);
			if (captured.parentPath !== null) continue;
			const anchor = captured.siblings.find((entry) => entry.path !== file.path);
			if (anchor) this.positionNote(captured, anchor.path, 'before');
		}
	}
	private recordActivity(
		kind: ActivityKindV1,
		outcome: string,
		origin: SavedBoardOriginV2 | null,
		file?: TFile,
		reason?: string,
		operationId?: string,
		columnId?: string,
		issue?: IssueRef,
		elapsedMs?: number,
	): void {
		if (!origin || !this.runtime) return;
		const decoded = decodeBoardConfig(origin.raw);
		if (decoded.kind !== 'v2' || !decoded.config.viewId) return;
		const result: BoardActivityEventV1['result'] = ['confirmed', 'success', 'updated'].includes(outcome)
			? 'success'
			: ['noop', 'no-op', 'current'].includes(outcome)
				? 'noop'
				: ['unconfirmed', 'local-unconfirmed', 'pending-sync'].includes(outcome)
					? 'unconfirmed'
					: outcome === 'cancelled'
						? 'cancelled'
						: ['blocked', 'skipped'].includes(outcome)
							? 'blocked'
							: outcome === 'observed'
								? 'observed'
								: 'failed';
		this.runtime.activity.append({
			kind,
			result,
			level:
				result === 'failed'
					? 'error'
					: ['blocked', 'unconfirmed'].includes(result)
						? 'warning'
						: ['noop', 'cancelled'].includes(result)
							? 'debug'
							: 'info',
			boardPath: origin.basePath,
			viewId: decoded.config.viewId,
			viewName: origin.viewName,
			...(file ? { notePath: file.path, noteCtime: file.stat.ctime } : {}),
			reason,
			operationId,
			columnId,
			issueKey: issue?.issueKey,
			connectionId: issue?.connectionId,
			elapsedMs,
		});
	}
	private openActivity(): void {
		const runtime = this.runtime,
			config = this.currentConfig();
		const origin = this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin();
		if (!runtime || !config?.viewId || !origin) {
			this.warning.textContent = t('v2.origin-unavailable');
			return;
		}
		const modal = new BoardActivityModal(this.app, {
			store: runtime.activity,
			boardPath: origin.basePath,
			viewId: config.viewId,
			account: (id) =>
				runtime.plugin.settings.connections.find((connection) => connection.connectionId === id)?.name ?? id,
			issueUrl: (event) => {
				try {
					const record = runtime.creations.read().find((entry) => entry.operationId === event.operationId);
					if (!record) return undefined;
					resolveContextConnection(runtime.plugin.settings.connections, record.context);
					return (
						record.context.expectedBaseUrl +
						(record.issueKey
							? '/browse/' + encodeURIComponent(record.issueKey)
							: '/issues/?jql=' +
								encodeURIComponent('project = ' + record.projectId + ' ORDER BY created DESC'))
					);
				} catch {
					return undefined;
				}
			},
			open: async (event) => {
				const file = event.notePath && this.app.vault.getFileByPath(event.notePath);
				if (!file || file.stat.ctime !== event.noteCtime) return false;
				await this.app.workspace.openLinkText(file.path, '', false);
				return true;
			},
			outstanding: () => {
				try {
					return (
						runtime.store.pending().length +
						runtime.store.outdated().length +
						runtime.creations.read().length
					);
				} catch {
					return null;
				}
			},
			unresolved: () => {
				const safe = <T>(read: () => T[]): T[] => {
					try {
						return read();
					} catch {
						return [];
					}
				};
				return [
					...safe(() => runtime.creations.read()).map((entry) => ({
						id: 'live-create-' + entry.operationId,
						at: entry.at,
						kind: 'create' as const,
						level: 'warning' as const,
						result: 'unconfirmed' as const,
						boardPath: entry.boardPath,
						viewId: entry.viewId,
						viewName: entry.viewName,
						...(entry.noteCtime === undefined
							? {}
							: { notePath: entry.notePath, noteCtime: entry.noteCtime }),
						issueKey: entry.issueKey,
						connectionId: entry.context.connectionId,
						operationId: entry.operationId,
						reason: entry.issueKey ? 'creation-binding-unconfirmed' : 'outcome-unknown',
					})),
					...safe(() => runtime.store.pending()).map((entry) => ({
						id: 'live-pending-' + entry.operationId,
						at: entry.createdAt,
						kind: 'jira-move' as const,
						level: 'warning' as const,
						result: 'unconfirmed' as const,
						boardPath: entry.originBasePath,
						viewId: '',
						viewName: entry.originViewName,
						notePath: entry.filePath,
						noteCtime: entry.fileCtime,
						issueKey: entry.issueKey,
						connectionId: entry.connectionId,
						operationId: entry.operationId,
						reason: entry.reason,
					})),
					...safe(() => runtime.store.outdated()).map((entry) => ({
						id: 'live-outdated-' + entry.connectionId + '-' + entry.filePath,
						at: entry.observedAt,
						kind: 'refresh' as const,
						level: 'warning' as const,
						result: 'unconfirmed' as const,
						boardPath: '',
						viewId: '',
						viewName: '',
						notePath: entry.filePath,
						noteCtime: entry.fileCtime,
						issueKey: entry.issueKey,
						connectionId: entry.connectionId,
						reason: 'local-status-changed',
					})),
				];
			},
			refresh: async () => {
				const started = performance.now();
				await runtime.store.refreshPending('explicit');
				this.recordActivity(
					'refresh',
					'observed',
					origin,
					undefined,
					undefined,
					undefined,
					undefined,
					undefined,
					performance.now() - started,
				);
				this.updateOperationState();
			},
			diagnostics: () => this.inspectDiagnostics(),
		});
		this.activeModal?.close();
		this.activeModal = modal;
		modal.open();
	}
	private openLocalCreation(columnId: string): void {
		const runtime = this.runtime,
			config = this.currentConfig(),
			property = this.snapshot?.property;
		const origin = this.saveHost.readOrigin();
		if (!runtime || !config || !property || !origin || this.placementQueue.active || this.collapseSaving) {
			this.warning.textContent = t('v2.origin-unavailable');
			return;
		}
		const column = config.columnsByProperty[property]?.find((item) => item.id === columnId);
		if (!column || !['local', 'jira'].includes(config.mode)) return;
		const defaults = readKanbanDefaults(
			runtime.plugin.settings.kanbanDefaults,
			Object.prototype.hasOwnProperty.call(runtime.plugin.settings, 'kanbanDefaults'),
		);
		if (defaults.kind !== 'ready' || runtime.plugin.kanbanDefaultsStore?.unconfirmed) return;
		const issuesFolder = runtime.plugin.settings.global.issuesFolder;
		const templatePath = runtime.plugin.settings.global.templatePath;
		const creationDraft = new CreationSettingsDraftV2(config, 'view', defaults.value, issuesFolder, templatePath);
		const settings = creationDraft.effective();
		const defaultsRaw = JSON.stringify(runtime.plugin.settings.kanbanDefaults);
		const ownership = getPropertyOwnership(runtime.plugin);
		const assertCurrent = (): void => {
			const now = this.saveHost.readOrigin();
			if (
				this.disposed ||
				!now ||
				JSON.stringify(now) !== JSON.stringify(origin) ||
				this.snapshot?.property !== property ||
				this.placementQueue.active ||
				this.collapseSaving ||
				JSON.stringify(runtime.plugin.settings.kanbanDefaults) !== defaultsRaw ||
				runtime.plugin.settings.global.issuesFolder !== issuesFolder ||
				runtime.plugin.settings.global.templatePath !== templatePath ||
				runtime.plugin.kanbanDefaultsStore?.unconfirmed
			)
				throw new Error('creation-source-changed');
			if (config.mode === 'local')
				ownership.assertLocalWrite(property, { basePath: origin.basePath, viewId: config.viewId });
		};
		const modal = new LocalCardModal(this.app, {
			jira:
				config.mode === 'jira' && property === config.jira.fields.status
					? () => this.jiraCreationContext(columnId)
					: undefined,
			issueImport:
				config.mode === 'jira' && property === config.jira.fields.status
					? {
							connections: importConnections(runtime.plugin),
							connectionId: preferredImportConnection(runtime.plugin),
							submit: (connectionId, key, name, active) =>
								importBoardIssue(runtime.plugin, {
									connectionId,
									key,
									name,
									folder: settings.folder,
									templatePath: settings.templatePath,
									sourceRevision: origin.sourceRevision,
									keyProperty: config.jira.fields.key.slice(5),
									statusProperty: config.jira.fields.status.slice(5),
									summaryProperty: config.jira.fields.summary.slice(5),
									parentProperty: config.jira.fields.parent.slice(5),
									current: () => {
										try {
											assertCurrent();
											return active();
										} catch {
											return false;
										}
									},
									verifyOrigin: () => verifySavedBoardOrigin(this.app, origin),
									visible: async (file) => {
										const path = file.path,
											ctime = file.stat.ctime;
										const deadline = performance.now() + 1000;
										while (!this.disposed && active() && performance.now() < deadline) {
											if (
												this.app.vault.getFileByPath(path) !== file ||
												file.stat.ctime !== ctime
											)
												return false;
											const card = this.snapshot?.cards.get(path);
											if (
												card?.file === file &&
												card.membership?.kind === 'resolved' &&
												card.membership.binding.connectionId === connectionId
											) {
												return (
													!!this.model?.cards.has(path) &&
													!this.model.hidden.paths.includes(path)
												);
											}
											await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
										}
										return false;
									},
									bind: (file, issueKey, context) =>
										bindNoteJira(
											{
												app: this.app,
												config,
												current: () => {
													try {
														assertCurrent();
														return active();
													} catch {
														return false;
													}
												},
												save: (draft) => saveBoardDraftV2(this.saveHost, origin, draft),
											},
											file,
											issueKey,
											context.connectionId,
										),
								}),
						}
					: undefined,
			column: column.label,
			folder: settings.folder,
			sourceRevision: origin.sourceRevision,
			templatePath: settings.templatePath,
			values: config.mode === 'local' ? column.representedValues : [],
			open: async (file) => {
				if (this.app.vault.getFileByPath(file.path) !== file) return;
				await this.app.workspace.openLinkText(file.path, '', false);
			},
			create: async (name, folder, value) => {
				assertCurrent();
				const path = localCardPath(origin.sourceRevision, folder, name);
				await ensureVaultFolder(this.app.vault, folder);
				assertCurrent();
				if (this.app.vault.getAbstractFileByPath(path)) throw new Error('creation-path-exists');
				if (
					config.mode === 'local' &&
					(value === undefined ||
						!column.representedValues.some((candidate) => scalarId(candidate) === scalarId(value)))
				)
					throw new Error('creation-value-required');
				let template = '';
				const sourceTemplate = settings.templatePath
					? this.app.vault.getFileByPath(settings.templatePath)
					: null;
				const templateStamp = sourceTemplate?.stat.ctime;
				if (settings.templatePath) {
					const file = sourceTemplate;
					if (!file || file.extension !== 'md') throw new Error('creation-template-missing');
					template = await this.app.vault.read(file);
					if (this.app.vault.getFileByPath(settings.templatePath) !== file)
						throw new Error('creation-source-changed');
				}
				const content = localCardContent(
					template,
					name,
					[
						config.jira.fields.key,
						config.jira.fields.parent,
						...(config.mode === 'jira' ? [property, config.jira.fields.status] : []),
					],
					resolveBoardSettings(config, defaults.value).presentation.cardLayout.titleProperty,
					config.mode === 'local' ? { property, value: value! } : undefined,
				);
				const started = performance.now();
				const file = await ownership.withProperties(config.mode === 'local' ? [property] : [], async () => {
					assertCurrent();
					if (!(await verifySavedBoardOrigin(this.app, origin))) throw new Error('creation-source-changed');
					assertCurrent();
					const check = async () => {
						if (
							sourceTemplate &&
							((await this.app.vault.read(sourceTemplate)) !== template ||
								this.app.vault.getFileByPath(settings.templatePath) !== sourceTemplate ||
								sourceTemplate.stat.ctime !== templateStamp)
						)
							throw new Error('creation-source-changed');
						assertCurrent();
					};
					const fm = parseKanbanFrontmatter(content);
					const identifiers = [
						'key',
						'parent',
						'parent_key',
						'self',
						'link',
						'openlink',
						'openLink',
						noteProperty(config.jira.fields.key),
						noteProperty(config.jira.fields.parent),
					];
					if (identifiers.some((key) => fm[key] != null && fm[key] !== ''))
						return runtime.plugin.createLocalCard(path, content, check);
					await check();
					return this.app.vault.create(path, content);
				});
				let placed = config.mode === 'local';
				if (config.mode === 'jira') {
					try {
						if (!(await this.placementQueue.waitForIdle())) throw new Error('board-save-unconfirmed');
						const result = await this.placementQueue.enqueue(
							(draft) => {
								const placement = draft.cardPlacement[property] ?? {
									ordinaryColumns: [],
									manualOrder: {},
								};
								placement.ordinaryColumns = [
									...placement.ordinaryColumns.filter((entry) => entry.path !== path),
									{ path, fileCtime: file.stat.ctime, columnId },
								];
								draft.cardPlacement[property] = placement;
								return draft;
							},
							() =>
								!this.disposed &&
								this.app.vault.getFileByPath(path) === file &&
								this.snapshot?.property === property &&
								!!this.placementQueue.reconcile(origin),
						);
						placed = result.kind === 'confirmed';
					} catch {
						placed = false;
					}
				}
				this.recordActivity(
					'create',
					placed ? 'confirmed' : 'unconfirmed',
					origin,
					file,
					placed ? undefined : 'board-save-unconfirmed',
					undefined,
					columnId,
					undefined,
					performance.now() - started,
				);
				return { file, placed };
			},
		});
		this.activeModal?.close();
		this.activeModal = modal;
		modal.open();
	}
	private jiraCreationContext(columnId: string): JiraCardContext | undefined {
		const runtime = this.runtime,
			config = this.currentConfig(),
			property = this.snapshot?.property;
		const origin = this.saveHost.readOrigin();
		if (
			!runtime ||
			!config ||
			!property ||
			!origin ||
			config.mode !== 'jira' ||
			property !== config.jira.fields.status ||
			this.placementQueue.active ||
			this.collapseSaving
		)
			return;
		const defaults = readKanbanDefaults(
			runtime.plugin.settings.kanbanDefaults,
			Object.prototype.hasOwnProperty.call(runtime.plugin.settings, 'kanbanDefaults'),
		);
		if (defaults.kind !== 'ready' || runtime.plugin.kanbanDefaultsStore.unconfirmed) return;
		const defaultsRaw = JSON.stringify(runtime.plugin.settings.kanbanDefaults);
		const issuesFolder = runtime.plugin.settings.global.issuesFolder;
		const templatePath = runtime.plugin.settings.global.templatePath;
		const current = (): boolean => {
			const now = this.saveHost.readOrigin();
			return (
				!this.disposed &&
				!!now &&
				JSON.stringify(now) === JSON.stringify(origin) &&
				this.snapshot?.property === property &&
				!this.placementQueue.active &&
				!this.collapseSaving &&
				JSON.stringify(runtime.plugin.settings.kanbanDefaults) === defaultsRaw &&
				runtime.plugin.settings.global.issuesFolder === issuesFolder &&
				runtime.plugin.settings.global.templatePath === templatePath &&
				!runtime.plugin.kanbanDefaultsStore.unconfirmed
			);
		};
		return boardJiraCreation({
			app: this.app,
			runtime,
			config,
			defaults: defaults.value,
			origin,
			property,
			columnId,
			current,
			save: async (draft) => {
				if (!current()) throw new Error('creation-source-changed');
				const result = await saveBoardDraftV2(this.saveHost, origin, draft);
				this.recordActivity('create', result.kind, origin);
				return result;
			},
		});
	}
	private validPlacement(captured: PlacementCaptureV2): boolean {
		const config = this.currentConfig(),
			card = this.snapshot?.cards.get(captured.identity.path);
		const origin = this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin();
		return (
			!this.disposed &&
			!this.collapseUnconfirmed &&
			!!config &&
			!!card &&
			!!origin &&
			this.snapshot?.property === captured.property &&
			this.app.vault.getFileByPath(captured.identity.path) === captured.file &&
			card.file === captured.file &&
			card.fileCtime === captured.identity.fileCtime &&
			captured.file.stat.ctime === captured.identity.fileCtime &&
			boardRevisionsV2(config).operational === captured.operational &&
			JSON.stringify([card.actualGroupValue, card.parentKey]) === captured.native &&
			JSON.stringify(
				captured.siblings.map((item) => {
					const current = this.snapshot?.cards.get(item.path);
					return [item.path, current?.actualGroupValue, current?.parentKey];
				}),
			) === captured.siblingNative &&
			(['basePath', 'baseCtime', 'viewName', 'sourceRevision'] as const).every(
				(key) => origin[key] === captured.origin[key],
			) &&
			captured.siblings.every((item) => {
				const current = this.snapshot?.cards.get(item.path),
					shown = this.model?.cards.get(item.path);
				return (
					!!current &&
					!!shown &&
					current.fileCtime === item.fileCtime &&
					this.app.vault.getFileByPath(item.path) === current.file &&
					(shown.displayedParentPath ?? null) === captured.parentPath
				);
			})
		);
	}
	private canLocalDrag(path: string, eligibilityOrigin?: SavedBoardOriginV2 | null): boolean {
		const card = this.snapshot?.cards.get(path),
			config = this.currentConfig();
		const positionOrigin =
			eligibilityOrigin === undefined
				? (this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin())
				: eligibilityOrigin;
		if (
			card &&
			config &&
			positionOrigin &&
			!this.disposed &&
			!this.decoded?.readOnly &&
			['local', 'jira'].includes(config.mode) &&
			!this.collapseSaving &&
			!this.collapseUnconfirmed &&
			!this.placementQueue.unconfirmed &&
			(this.decoded?.raw === this.access.get('jiraKanban') ||
				this.placementQueue.owns(this.access.get('jiraKanban'))) &&
			this.app.vault.getFileByPath(path) === card.file &&
			card.file.stat.ctime === card.fileCtime &&
			this.model?.sourcePaths.has(path) &&
			savedLocalGrouping(positionOrigin, config) === this.snapshot?.property
		)
			return true;
		if (
			!card ||
			!this.runtime ||
			!config ||
			!['local', 'jira'].includes(config?.mode ?? '') ||
			this.runtime.plugin.localMoves?.states(card.file).length
		)
			return false;
		if (config?.mode === 'jira' && card.membership?.kind === 'ordinary')
			return !!this.localMoveSource(card.file, eligibilityOrigin);
		if (config?.mode === 'jira')
			return (
				!!card.issueRef &&
				!card.readOnlyReason &&
				!card.pending &&
				!this.runtime.isBusy(card.issueRef) &&
				!!this.moveCoordinator?.capture(card.file)
			);
		const source = this.localMoveSource(card.file, eligibilityOrigin);
		if (!source) return false;
		const origin = source.origin;
		if (!origin || !config.viewId) return false;
		try {
			getPropertyOwnership(this.runtime.plugin).assertLocalWrite(this.snapshot!.property, {
				basePath: origin.basePath,
				viewId: config.viewId,
			});
			return true;
		} catch {
			return false;
		}
	}
	private extendHierarchyMenu(menu: Menu, position: PlacementCaptureV2): void {
		const config = this.currentConfig(),
			model = this.model;
		if (!config || !model || this.presentation(config).subtaskMode === 'flat') return;
		const { path } = position.identity;
		const collect = (childPath: string): NonNullable<BoardConfigV2['separatedSubtasks']>[number] | null => {
			const child = this.model?.cards.get(childPath);
			const parent = child?.parentRef && this.model?.cards.get(child.parentRef.filePath);
			if (
				!child ||
				!parent ||
				!this.model?.sourcePaths.has(childPath) ||
				!this.model.sourcePaths.has(parent.filePath) ||
				this.app.vault.getFileByPath(childPath) !== child.file ||
				this.app.vault.getFileByPath(parent.filePath) !== parent.file ||
				child.file.stat.ctime !== child.fileCtime ||
				parent.file.stat.ctime !== parent.fileCtime
			)
				return null;
			return {
				child: { path: childPath, fileCtime: child.fileCtime },
				parent: { path: parent.filePath, fileCtime: parent.fileCtime },
			};
		};
		const add = (childPaths: string[], family: boolean, separate: boolean): void => {
			const edges = childPaths.map(collect).filter((edge) => edge !== null);
			if (!edges.length) return;
			menu.addItem((item) =>
				item
					.setTitle(t(`v2.hierarchy.${family ? 'children' : 'child'}-${separate ? 'separate' : 'nest'}`))
					.setIcon(separate ? 'list' : 'list-tree')
					.onClick(() => {
						const paths = new Set(edges.map(({ child }) => child.path));
						void this.placementQueue
							.enqueue(
								(latest) => {
									const kept = (latest.separatedSubtasks ?? []).filter(
										({ child }) => !paths.has(child.path),
									);
									const next = separate ? [...kept, ...edges] : kept;
									if (next.length) latest.separatedSubtasks = next;
									else delete latest.separatedSubtasks;
									return latest;
								},
								() => {
									const current = this.capturePosition(position.file);
									const latest = this.currentConfig();
									return (
										!!latest &&
										this.presentation(latest).subtaskMode === 'nested' &&
										!!current &&
										current.operational === position.operational &&
										(['basePath', 'baseCtime', 'viewName', 'sourceRevision'] as const).every(
											(key) => current.origin[key] === position.origin[key],
										) &&
										edges.every(
											(edge) => JSON.stringify(collect(edge.child.path)) === JSON.stringify(edge),
										)
									);
								},
							)
							.then((result) => {
								if (!this.disposed && result.kind === 'blocked')
									this.showLocalFeedback(moveReason(result.reason));
							});
					}),
			);
		};
		const selected = model.cards.get(path);
		if (selected?.parentRef) add([path], false, !!selected.displayedParentPath);
		const children = [...model.sourcePaths]
			.map((child) => model.cards.get(child)!)
			.filter((child) => child.parentRef?.filePath === path);
		for (const separate of [true, false])
			add(
				children.filter((child) => !!child.displayedParentPath === separate).map((child) => child.filePath),
				true,
				separate,
			);
	}
	private installLocalDrag(): void {
		if (
			this.drag ||
			this.disposed ||
			!this.moveCoordinator ||
			!['local', 'jira'].includes(this.currentConfig()?.mode ?? '') ||
			!this.board.querySelector('.jira-kanban-card[data-can-drag="true"]')
		)
			return;
		this.drag = new BoardDrag(this.board, {
			wholeCard: true,
			position: {
				crossColumn: () => !!this.dragIntent?.ordinary,
				capture: (path) => {
					const file = this.snapshot?.cards.get(path)?.file;
					this.dragPosition = file ? this.capturePosition(file) : null;
					this.dragIntent = file ? this.moveCoordinator!.capture(file) : null;
					return !!this.dragPosition;
				},
				drop: (path, columnId, anchorPath, side, generation) => {
					const captured = this.dragPosition;
					if (
						!captured ||
						captured.identity.path !== path ||
						captured.columnId !== columnId ||
						generation !== this.dragGeneration
					)
						return;
					this.positionNote(captured, anchorPath, side);
				},
			},
			generation: () => this.dragGeneration,
			canDrag: (path) => this.canLocalDrag(path),
			preflight: async (path) => {
				const file = this.snapshot?.cards.get(path)?.file;
				const intent = this.dragIntent ?? (file && this.moveCoordinator!.capture(file));
				if (!intent) return [];
				this.dragIntent = intent;
				const preflight = this.preflightIntent(
					intent,
					(this.model?.columns ?? []).map((column) => column.id),
				);
				this.dragPreflight = preflight;
				const permissions = await preflight;
				return permissions.map((permission) =>
					permission.reason === 'action-choice-required' && permission.candidates?.length
						? { ...permission, state: 'allowed' as const }
						: permission,
				);
			},
			drop: (path, columnId, generation, insertion) => {
				const intent = this.dragIntent,
					preflight = this.dragPreflight;
				if (!intent || intent.path !== path) return;
				// Runtime preflight owns the scoped issue pin/busy slot. A quick drop must
				// wait for it to release, then revalidate the original intent, not race it.
				void (async () => {
					try {
						if (!intent.ordinary) await preflight;
						if (!this.disposed && generation === this.dragGeneration)
							await this.performLocalMove(intent, columnId, insertion);
					} catch {
						if (!this.disposed) this.showLocalFeedback(moveReason('kanban-operation-failed'));
					}
				})();
			},
			permissions: (permissions) => this.paintLocalPermissions(permissions),
			settled: () => {
				this.dragIntent = null;
				this.dragPreflight = null;
				this.dragPosition = null;
				for (const column of this.lazyColumns.values()) column.schedule();
			},
		});
	}
	private paintLocalPermissions(permissions: readonly TargetPermission[]): void {
		for (const column of this.board.querySelectorAll<HTMLElement>(':scope > [data-column-id]')) {
			const permission = permissions.find((item) => item.columnId === column.dataset.columnId);
			column.dataset.permission = permission?.state ?? 'idle';
			for (const state of ['checking', 'allowed', 'blocked'])
				column.classList.toggle('is-' + state, permission?.state === state);
			const reason = column.querySelector<HTMLElement>('.jira-kanban-target-reason');
			if (reason) {
				reason.hidden = !permission || column.classList.contains('is-collapsed');
				reason.textContent = permission
					? permission.state === 'blocked'
						? '⊘ ' + moveReason(permission.reason ?? 'local-target-read-only')
						: permission.reason === 'action-choice-required'
							? t('v2.jira-moves.drop-choice')
							: t(permission.state)
					: '';
				column.title =
					column.classList.contains('is-collapsed') && permission ? (reason.textContent ?? '') : '';
				reason.title = reason.textContent;
			}
		}
	}
	private openLocalProperty(release: boolean): void {
		const config = this.currentConfig(),
			origin = this.saveHost.readOrigin(),
			property = this.snapshot?.property;
		if (
			!this.runtime ||
			!config?.viewId ||
			config.mode !== 'local' ||
			!origin ||
			!property ||
			savedLocalGrouping(origin, config) !== property
		)
			return;
		const ownership = getPropertyOwnership(this.runtime.plugin),
			owner = { basePath: origin.basePath, viewId: config.viewId };
		let others: number, ownersToken: string;
		try {
			const owners = ownership.state().properties[property] ?? [];
			ownersToken = JSON.stringify(owners);
			others = owners.filter((item) => item.basePath !== owner.basePath || item.viewId !== owner.viewId).length;
		} catch {
			return;
		}
		const modal = new LocalPropertyModal(
			this.app,
			property,
			release,
			others,
			async (active) => {
				const assertScope = (): void => {
					if (JSON.stringify(ownership.state().properties[property] ?? []) !== ownersToken)
						throw new Error('property-ownership-changed');
					const now = this.saveHost.readOrigin();
					if (
						!active() ||
						this.disposed ||
						this.activeModal !== modal ||
						this.currentConfig()?.mode !== 'local' ||
						this.snapshot?.property !== property ||
						JSON.stringify(now) !== JSON.stringify(origin)
					)
						throw new Error('local-source-changed');
				};
				assertScope();
				if (!(await verifySavedBoardOrigin(this.app, origin))) throw new Error('local-origin-changed');
				assertScope();
				if (release) await ownership.release(property, owner, assertScope);
				else await ownership.reserve(property, owner, assertScope);
				this.runtime?.presentationChanged();
			},
			() => {
				if (this.activeModal === modal) this.activeModal = null;
				if (this.menuButton.isConnected) this.menuButton.focus({ preventScroll: true });
			},
		);
		this.activeModal?.close();
		this.activeModal = modal;
		modal.open();
	}
	private noteActionTarget(path: string): NoteActionTarget | null {
		const card = this.snapshot?.cards.get(path),
			config = this.currentConfig();
		if (this.disposed || !card || !config || this.decoded?.raw !== this.access.get('jiraKanban')) return null;
		const mappings = {
			...this.runtime?.plugin.settings.fieldMapping.fieldMappings,
			...this.runtime?.plugin.settings.fieldMapping.fieldMappingsStrings,
		};
		const aliases = Object.entries(mappings)
			.filter(([, mapping]) =>
				['key', 'parent', 'self', 'link', 'openLink'].includes(mapping.jiraFieldName ?? ''),
			)
			.map(([name]) => `note.${name}`);
		return {
			file: card.file,
			path,
			ctime: card.fileCtime,
			issueKey: card.issueKey,
			origin:
				card.readOnlyReason ||
				this.decoded?.readOnly ||
				this.defaultsUnavailable ||
				this.collapseSaving ||
				this.collapseUnconfirmed
					? null
					: (this.runtime?.captureBoardOrigin(this.sourceView, this.access.get('jiraKanban')) ?? null),
			identityProperties: [config.jira.fields.key, config.jira.fields.parent, ...aliases],
		};
	}
	get groupingProperty(): string | undefined {
		return this.snapshot?.property;
	}
	private presentation(config: BoardConfigV2) {
		const raw = this.runtime?.plugin.settings.kanbanDefaults;
		const state = readKanbanDefaults(
			raw,
			!!this.runtime && Object.prototype.hasOwnProperty.call(this.runtime.plugin.settings, 'kanbanDefaults'),
		);
		this.defaultsUnavailable = state.kind !== 'ready';
		return resolveBoardSettings(config, state.kind === 'ready' ? state.value : undefined, {
			nativePropertyOrder: this.access.getOrder(),
		}).presentation;
	}
	update(data: BasesQueryResult, decoded: DecodedBoardConfigV2): void {
		const focused =
			document.activeElement instanceof HTMLElement && this.board.contains(document.activeElement)
				? document.activeElement
				: null;
		const focusedCard = focused?.closest<HTMLElement>('.jira-kanban-card');
		const focusable = (card: HTMLElement): HTMLElement[] =>
			Array.from(card.querySelectorAll<HTMLElement>('a,button,input,select,textarea,[tabindex]')).filter(
				(element) => element.closest('.jira-kanban-card') === card,
			);
		const focusIndex = focusedCard && focused ? focusable(focusedCard).indexOf(focused) : -1;
		const focusPath = focusedCard?.dataset.path;
		const grouping = getGrouping(
			this.access,
			jiraOperationConfigV2(decoded.config ?? decodeBoardConfig(undefined).config!),
		).property;
		const stampConfig = decoded.config ?? decodeBoardConfig(undefined).config!;
		const stampLayout = this.presentation(stampConfig).cardLayout;
		const stampedProperties = [
			...new Set([
				grouping,
				...(data.properties ?? []),
				...this.access.getOrder(),
				...Object.values(stampConfig.jira.fields),
				...stampLayout.blocks.flatMap((block) =>
					[block.property, block.date?.completedProperty].filter(
						(property): property is string => !!property,
					),
				),
				...(stampLayout.titleProperty ? [stampLayout.titleProperty] : []),
			]),
		];
		const stamp = JSON.stringify([
			grouping,
			this.access.getOrder(),
			data.properties,
			this.runtime?.plugin.settings.kanbanDefaults,
			!!this.runtime && Object.prototype.hasOwnProperty.call(this.runtime.plugin.settings, 'kanbanDefaults'),
			this.runtime?.plugin.settings.localStageProperties,
			!!this.runtime &&
				Object.prototype.hasOwnProperty.call(this.runtime.plugin.settings, 'localStageProperties'),
			this.runtime?.plugin.settings.connections.map((connection) => [
				connection.connectionId,
				connection.jiraUrl,
			]),
			data.data.map((entry) => [
				entry.file.path,
				entry.file.stat.ctime,
				entry.file.stat.mtime,
				this.app.metadataCache.getFileCache(entry.file)?.frontmatter ?? {},
				stampedProperties.map((property) => {
					try {
						const value = entry.getValue(normalizeProperty(property));
						return [snapshotValue(value), nativeFieldKind(property, value)];
					} catch {
						return null;
					}
				}),
			]),
		]);
		if (
			(decoded.raw === this.decoded?.raw ||
				(this.placementQueue.active && this.placementQueue.owns(decoded.raw)) ||
				(decoded.raw === this.placementQueue.confirmedRaw && decoded.raw === this.decoded?.raw)) &&
			stamp === this.nativeDataStamp &&
			decoded.config &&
			this.decoded?.config &&
			boardRevisionsV2(decoded.config).operational === boardRevisionsV2(this.decoded.config).operational &&
			boardRevisionsV2(decoded.config).presentation === boardRevisionsV2(this.decoded.config).presentation
		) {
			this.decoded = decoded;
			this.updateOperationState();
			return;
		}
		this.nativeDataStamp = stamp;
		if (this.activeModal instanceof KanbanMoveModal) this.activeModal.close();
		this.drag?.destroy();
		this.drag = null;
		this.dragIntent = null;
		this.dragGeneration++;
		this.noteActions.dismiss();
		this.diagnosticsModal?.close();
		this.decoded = decoded;
		const config = decoded.config ?? decodeBoardConfig(undefined).config!;
		const presentation = this.presentation(config),
			property = getGrouping(this.access, jiraOperationConfigV2(config)).property;
		const order = [
			...new Set(
				presentation.cardLayout.blocks.flatMap((block) =>
					[block.property, block.date?.completedProperty].filter(
						(property): property is string => !!property,
					),
				),
			),
		];
		const available = new Set<string>([
			...order,
			...this.access.getOrder(),
			...(data.properties ?? []),
			'file.name',
			'file.path',
			...Object.values(config.jira.fields),
		]);
		if (presentation.cardLayout.titleProperty) available.add(presentation.cardLayout.titleProperty);
		for (const entry of data.data)
			for (const key of Object.keys(this.app.metadataCache.getFileCache(entry.file)?.frontmatter ?? {}))
				if (key !== 'position') available.add(`note.${key}`);
		this.layoutProperties = [...available].sort();
		this.snapshot = snapshotResultsV2(
			data,
			config,
			property,
			order,
			this.runtime?.plugin.settings.connections.map((connection) => connection.connectionId) ?? [],
			presentation,
		);
		this.localExpected.clear();
		for (const card of this.snapshot.cards.values()) {
			const expected = nativeLocalExpected(
				this.app.metadataCache.getFileCache(card.file)?.frontmatter ?? {},
				property,
				card.actualGroupValue,
			);
			if (expected) this.localExpected.set(card.file, expected);
		}
		this.sourceReasons.clear();
		for (const card of this.snapshot.cards.values()) this.sourceReasons.set(card.filePath, card.readOnlyReason);
		this.operationStores = this.readOperationStores();
		this.model = buildBoardV2(
			this.snapshot,
			this.searchText ? { ...config, filters: { ...config.filters, text: this.searchText } } : config,
			presentation,
			this.fieldSearch,
		);
		this.flushDropStarts();
		const connections = this.runtime?.plugin.settings.connections ?? [];
		const connectionRevision = JSON.stringify(
			connections.map((connection) => [connection.connectionId, connection.jiraUrl]),
		);
		if (connectionRevision !== this.connectionRevision) {
			this.connectionRevision = connectionRevision;
			this.suggestConnection = connectionSuggester(connections);
		}
		this.connectionSuggestions.clear();
		for (const entry of data.data) {
			const card = this.snapshot.cards.get(entry.file.path);
			if (!card) continue;
			this.restoreMarks(card);
			const suggestion = this.suggestConnection(
				this.app.metadataCache.getFileCache(entry.file)?.frontmatter ?? {},
				card.issueKey,
			);
			if (suggestion && !(this.runtime && isLocalCard(this.runtime.plugin, card.file)))
				this.connectionSuggestions.set(card.filePath, suggestion);
			if (entry === data.data[0]) {
				this.layoutPropertyKinds.clear();
				this.layoutSample = {
					...card,
					properties: this.layoutProperties.map((property) => {
						try {
							const value = entry.getValue(normalizeProperty(property));
							const kind = nativeFieldKind(property, value);
							if (kind) this.layoutPropertyKinds.set(property, kind);
							return {
								property: normalizeProperty(property),
								value: snapshotValue(value),
							};
						} catch {
							return { property: normalizeProperty(property), value: null };
						}
					}),
					displayedChildren: [],
				};
			}
			if (this.cards.has(card.cardId)) this.materializeCard(card.cardId);
		}
		if (!data.data.length) {
			this.layoutSample = undefined;
			this.layoutPropertyKinds.clear();
		}
		for (const [path, card] of this.cards)
			if (!this.snapshot.cards.has(path)) {
				this.removeChild(card);
				this.cards.delete(path);
				this.cardSignatures.delete(path);
				this.contentVersion++;
				this.versions.delete(path);
			}
		this.render();
		if (focusPath && focusIndex >= 0) {
			const rendered = this.cards.get(focusPath);
			if (rendered?.el.isConnected) focusable(rendered.el)[focusIndex]?.focus({ preventScroll: true });
		}
		this.syncDateClock();
		this.openRequestedSettings();
	}
	private syncDateClock(): void {
		if ([...this.cards.values()].some((card) => card.hasDateFields)) {
			if (!this.dateTimer)
				this.dateTimer = window.setInterval(() => {
					if (this.disposed) return;
					const now = new Date();
					for (const card of this.cards.values()) card.refreshDateFields(now);
				}, 60000);
		} else {
			window.clearInterval(this.dateTimer);
			this.dateTimer = 0;
		}
	}
	/** Read only current-generation Values at the instant a real card is created/updated. */
	private materializeCard(path: string): KanbanCard | null {
		const card = this.snapshot?.cards.get(path),
			config = this.currentConfig();
		if (
			!card ||
			!config ||
			card.file.path !== path ||
			card.file.stat.ctime !== card.fileCtime ||
			this.app.vault.getFileByPath(path) !== card.file
		)
			return null;
		const layout = this.presentation(config).cardLayout;
		const properties = [
			...new Set([
				...layout.blocks.flatMap((block) =>
					[block.property, block.date?.completedProperty].filter((value): value is string => !!value),
				),
				...(layout.titleProperty ? [layout.titleProperty] : []),
			]),
		];
		const values = this.readValues(card.file, properties);
		if (!values) return null;
		const context: CardRenderContext = {
			app: this.app,
			values,
			layout,
			noteFirst: true,
			canMove: false,
			timekeep: layout.blocks.some((block) => block.kind === 'integration' && block.provider === 'timekeep')
				? this.runtime?.getTimekeepCards()
				: undefined,
			openNoteMenu: (path, ctime, trigger) => this.noteActions.open(path, ctime, trigger),
			inspectDiagnostics: (path, ctime) => this.inspectDiagnostics(path, ctime),
			searchField: (search, scope) => {
				if (scope === 'board') {
					window.clearTimeout(this.searchTimer);
					this.fieldSearch = search;
					this.searchText = '';
					this.search.value = search.value;
					this.search.setAttribute(
						'aria-label',
						t('v2.layout.search-active', { property: search.property, value: search.value }),
					);
					this.searchExpanded.clear();
					this.render();
				} else {
					void openFieldSearch(this.app.workspace, search).then(
						(ok) => {
							if (!ok && !this.disposed) new Notice(t('v2.layout.search-unavailable'));
						},
						() => {
							if (!this.disposed) new Notice(t('v2.layout.search-unavailable'));
						},
					);
				}
			},
			refreshPending: () => {
				void this.runtime?.store.refreshPending('explicit');
			},
		};
		const { file, ...primitiveCard } = card;
		const signature = JSON.stringify([
			primitiveCard,
			file.basename,
			layout,
			[...values].map(([key, value]) => [key, snapshotValue(value), nativeFieldKind(key, value)]),
		]);
		let rendered = this.cards.get(path);
		if (!rendered) {
			rendered = this.addChild(
				new KanbanCard(
					card,
					(path) => {
						void this.app.workspace.openLinkText(path, '');
					},
					context,
				),
			);
			this.cards.set(path, rendered);
		} else if (this.cardSignatures.get(path) !== signature) {
			rendered.update(card, context);
			this.contentVersion++;
		}
		this.cardSignatures.set(path, signature);
		return rendered;
	}
	private openRequestedSettings(): void {
		if (this.disposed || !this.snapshot || !this.currentConfig()) return;
		const origin = this.saveHost.readOrigin();
		const base = origin ? this.app.vault.getFileByPath(origin.basePath) : null;
		if (base && this.runtime?.plugin.kanbanBoardCreator?.takeSettingsRequest(base)) this.openSettings();
	}
	private restoreMarks(card: CardSnapshot): void {
		const marks = projectDiagnosticMarks(card, this.operationStores, this.knownMarks.get(card.file));
		card.pending = marks.pending;
		card.outdatedStatus = marks.outdatedStatus;
		card.readOnlyReason = marks.unavailable ? 'unsupported-kanban-store' : this.sourceReasons.get(card.filePath);
		this.knownMarks.set(card.file, { pending: marks.pending, outdatedStatus: marks.outdatedStatus });
	}
	private readOperationStores(): DiagnosticStores {
		const stores: DiagnosticStores = { pending: [], outdated: [] };
		try {
			stores.pending = this.runtime?.store.pending() ?? [];
		} catch {
			stores.pending = null;
		}
		try {
			stores.outdated = this.runtime?.store.outdated() ?? [];
		} catch {
			stores.outdated = null;
		}
		return stores;
	}
	updateOperationState(): void {
		this.openRequestedSettings();
		this.operationStores = this.readOperationStores();
		for (const card of this.snapshot?.cards.values() ?? []) {
			this.restoreMarks(card);
			if (this.snapshot) this.runtime?.consume(card, this.snapshot.property);
			const projected = this.model?.cards.get(card.filePath);
			if (projected) {
				projected.pending = card.pending;
				projected.outdatedStatus = card.outdatedStatus;
				projected.readOnlyReason = card.readOnlyReason;
			}
			this.cards.get(card.filePath)?.setMoveState(
				projected ?? card,
				() => {
					void this.runtime?.store.refreshPending('explicit');
				},
				!!card.issueRef && !!this.runtime?.isBusy(card.issueRef),
			);
		}
		this.updateDiagnostics();
		this.updateLocalState();
	}
	hasDiagnosticNote(path: string, ctime: number): boolean {
		const card = this.snapshot?.cards.get(path);
		return (
			!!card &&
			card.fileCtime === ctime &&
			card.file.stat.ctime === ctime &&
			this.app.vault.getFileByPath(path) === card.file
		);
	}
	coversRecovery(entry: PendingKanbanSyncV1 | OutdatedStatusDiagnosticV1): boolean {
		if (!this.hasDiagnosticNote(entry.filePath, entry.fileCtime)) return false;
		const card = this.snapshot!.cards.get(entry.filePath)!;
		const shown = 'operationId' in entry ? card.pending : card.outdatedStatus;
		return (
			!!shown &&
			shown.connectionId === entry.connectionId &&
			shown.issueKey === entry.issueKey &&
			(!('operationId' in entry) || ('operationId' in shown && shown.operationId === entry.operationId))
		);
	}
	private diagnosticModel(): BoardDiagnosticModel {
		const codes: string[] = [];
		const hidden = new Set(this.model?.hidden.paths ?? []);
		if (this.decoded?.kind === 'opaque') codes.push(this.decoded.reason);
		if (this.defaultsUnavailable) codes.push('invalid-defaults');
		if (
			this.runtime &&
			readLocalStageRegistry(
				this.runtime.plugin.settings.localStageProperties,
				Object.prototype.hasOwnProperty.call(this.runtime.plugin.settings, 'localStageProperties'),
			).kind !== 'ready'
		)
			codes.push('local-stage-registry-unavailable');
		if (this.operationStores.pending === null || this.operationStores.outdated === null)
			codes.push('unsupported-kanban-store');
		if (
			this.runtime?.problem &&
			!(
				this.runtime.problem === 'unsupported-kanban-store' &&
				this.operationStores.pending !== null &&
				this.operationStores.outdated !== null
			)
		)
			codes.push(this.runtime.problem);
		return collectBoardDiagnostics(
			this.snapshot?.cards.values() ?? [],
			new Set(Array.from(this.model?.cards.keys() ?? []).filter((path) => !hidden.has(path))),
			codes,
		);
	}
	private updateDiagnostics(): void {
		const model = this.diagnosticModel(),
			empty = model.groups.length === 0;
		this.diagnosticsButton.hidden = empty;
		this.diagnosticsButton.style.display = empty ? 'none' : '';
		this.diagnosticsButton.textContent = t('v2.diagnostics.button', {
			count: model.notes.length,
			groups: model.groups.length,
		});
		this.diagnosticsButton.setAttribute(
			'aria-label',
			t('v2.diagnostics.summary', {
				count: model.notes.length,
				groups: model.groups.length,
				hidden: model.notes.filter((note) => !note.onBoard).length,
			}),
		);
		this.diagnosticsModal?.update();
	}
	private inspectDiagnostics(path?: string, ctime?: number): void {
		if (this.disposed || !this.snapshot || (path && !this.hasDiagnosticNote(path, ctime!))) return;
		this.noteActions.dismiss();
		this.activeModal?.close();
		const files = new Map(
			[...this.snapshot.cards].map(([path, card]) => [path, { file: card.file, ctime: card.fileCtime }]),
		);
		const focus = path
			? this.cards.get(path)?.el.querySelector<HTMLElement>('[data-action="card-diagnostics"]')
			: this.diagnosticsButton;
		const modal = new BoardDiagnosticsModal(this.app, {
			path,
			read: () => this.diagnosticModel(),
			describe: (path) => inspectorNoteInfo(path, this.snapshot?.cards.get(path)),
			refreshStatuses: this.runtime
				? (notes) =>
						this.refreshStatuses(
							notes.map((note) => ({
								path: note.path,
								fileCtime: note.fileCtime,
								ref: this.snapshot?.cards.get(note.path)?.issueRef ?? null,
							})),
						)
				: undefined,
			open: async (note) => {
				const captured = files.get(note.path),
					current = this.snapshot?.cards.get(note.path);
				if (
					this.disposed ||
					!captured ||
					current?.file !== captured.file ||
					captured.ctime !== note.fileCtime ||
					!this.hasDiagnosticNote(note.path, note.fileCtime)
				)
					return false;
				await this.app.workspace.openLinkText(note.path, '');
				return true;
			},
			settings:
				this.decoded?.kind !== 'opaque' &&
				!this.defaultsUnavailable &&
				!this.collapseSaving &&
				!this.collapseUnconfirmed &&
				this.saveHost.readOrigin()
					? () => this.openSettings()
					: undefined,
			refresh:
				this.runtime &&
				(this.operationStores.pending === null ||
					this.operationStores.outdated === null ||
					[...this.snapshot.cards.values()].some((card) => !!card.pending))
					? async () => {
							await this.runtime!.store.refreshPending('explicit');
							this.updateOperationState();
						}
					: undefined,
			closed: () => {
				if (this.activeModal === modal) this.activeModal = null;
				if (this.diagnosticsModal === modal) this.diagnosticsModal = null;
				if (focus?.isConnected) focus.focus({ preventScroll: true });
			},
		});
		this.activeModal = modal;
		this.diagnosticsModal = modal;
		modal.open();
	}
	followFileEvent(file: TFile, oldPath: string, deleted = false): void {
		const decoded = decodeBoardConfig(this.access.get('jiraKanban'));
		if (decoded.kind !== 'v2') return;
		const draft = createBoardDraft(decoded.config),
			before = JSON.stringify(draft),
			stamp = file.stat.ctime;
		draft.jira.connectionBindings = draft.jira.connectionBindings.filter((binding) => {
			if (binding.path !== oldPath || binding.fileCtime !== stamp) return true;
			if (deleted) return false;
			binding.path = file.path;
			return true;
		});
		for (const placement of Object.values(draft.cardPlacement)) {
			placement.ordinaryColumns = placement.ordinaryColumns.filter((entry) => {
				if (entry.path !== oldPath || entry.fileCtime !== stamp) return true;
				if (deleted) return false;
				entry.path = file.path;
				return true;
			});
			for (const [id, entries] of Object.entries(placement.manualOrder))
				placement.manualOrder[id] = entries.filter((entry) => {
					if (entry.path !== oldPath || entry.fileCtime !== stamp) return true;
					if (deleted) return false;
					entry.path = file.path;
					return true;
				});
		}
		if (JSON.stringify(draft) === before) return;
		const expected = this.saveHost.readOrigin();
		if (!expected) {
			this.warning.textContent = t('v2.origin-unavailable');
			return;
		}
		void saveBoardDraftV2(this.saveHost, expected, draft).then(
			(result) => {
				if (this.disposed) return;
				if (result.kind === 'confirmed') this.changed();
				else this.warning.textContent = t('v2.save-unconfirmed');
			},
			() => {
				if (!this.disposed) new Notice(t('v2.save-conflict'));
			},
		);
	}
	source(ref: IssueRef): ReturnType<KanbanViewSource['source']> {
		const config = this.currentConfig(),
			snapshot = this.snapshot;
		if (
			this.disposed ||
			!config ||
			!snapshot ||
			(this.decoded?.raw !== this.access.get('jiraKanban') &&
				!this.placementQueue.owns(this.access.get('jiraKanban')))
		)
			return null;
		const card = snapshot.cards.get(ref.filePath);
		if (!card?.issueRef || card.issueRef.connectionId !== ref.connectionId || card.issueKey !== ref.issueKey)
			return null;
		const signature = JSON.stringify([
			boardRevisionsV2(config).operational,
			snapshot.property,
			card.issueRef,
			card.fileCtime,
			card.actualGroupValue,
			snapshot.scopedIssues.get(JSON.stringify([ref.connectionId, ref.issueKey]))?.length,
			(
				this.runtime?.captureBoardOrigin(this.sourceView, this.access.get('jiraKanban')) ??
				this.placementQueue.captureOrigin()
			)?.sourceRevision,
		]);
		let version = this.versions.get(card.filePath);
		if (!version || version.file !== card.file || version.signature !== signature) {
			version = { file: card.file, signature, version: ++this.sequence };
			this.versions.set(card.filePath, version);
		}
		return {
			file: card.file,
			config: jiraOperationConfigV2(config),
			boardConfigV2: config,
			groupingProperty: snapshot.property,
			dataGeneration: version.version,
			scopedIssueCount: snapshot.scopedIssues.get(JSON.stringify([ref.connectionId, ref.issueKey]))?.length ?? 0,
		};
	}
	private render(): void {
		this.noteActions.dismiss();
		if (!this.snapshot || !this.decoded) return;
		const config = this.currentConfig() ?? decodeBoardConfig(undefined).config!,
			presentation = this.presentation(config);
		this.model = buildBoardV2(
			this.snapshot,
			this.searchText ? { ...config, filters: { ...config.filters, text: this.searchText } } : config,
			presentation,
			this.fieldSearch,
		);
		this.updateDiagnostics();
		const structure = JSON.stringify([
			this.contentVersion,
			this.snapshot.property,
			this.decoded.kind,
			config.mode,
			presentation,
			config.columnPresentation,
			this.defaultsUnavailable,
			this.searchText,
			this.fieldSearch,
			[...this.searchExpanded],
			this.model.hidden,
			[...this.model.cards]
				.filter(([, card]) => card.displayedChildren.length > 0)
				.map(([path, card]) => [path, card.displayedChildren]),
			this.model.columns.map((column) => [
				column.id,
				column.label,
				column.kind,
				column.cardIds,
				column.totalCount,
				column.nestedCount,
			]),
		]);
		if (structure === this.renderedStructure && this.columnsOwner) {
			for (const el of this.board.querySelectorAll<HTMLElement>(':scope > [data-column-id]')) {
				const column = this.model.columns.find((column) => column.id === el.dataset.columnId);
				if (!column) continue;
				const definition = config.columnsByProperty[this.snapshot.property]?.find(
					(item) => item.id === column.id,
				);
				const collapsed =
					(this.collapseDesired.get(JSON.stringify([this.snapshot.property, column.id]))?.collapsed ??
						column.collapsed) ||
					(this.hasSearch && column.totalCount === 0 && !this.searchExpanded.has(column.id));
				const header = el.querySelector<HTMLElement>('header')!,
					title = header.querySelector<HTMLElement>('.jira-kanban-column-title')!,
					toggle = header.querySelector<HTMLButtonElement>('[data-action="toggle-column"]')!,
					body = el.querySelector<HTMLElement>('.jira-kanban-column-body')!;
				paintColumnCollapse(
					{ column: el, header, title, toggle, body },
					collapsed,
					definition
						? resolveColumnPresentation(config, presentation, this.snapshot.property, column.id).width
						: presentation.columnWidth,
					`${t(collapsed ? 'expand' : 'collapse')} ${title.textContent ?? ''}`,
				);
				toggle.disabled = this.collapseUnconfirmed || this.decoded.kind === 'opaque';
				if (!collapsed) this.lazyColumns.get(column.id)?.schedule();
			}
			this.updateLocalState();
			this.installLocalDrag();
			return;
		}
		this.drag?.destroy();
		this.drag = null;
		this.dragIntent = null;
		this.dragGeneration++;
		this.renderedStructure = structure;
		if (this.columnsOwner) this.removeChild(this.columnsOwner);
		this.lazyColumns.clear();
		this.hiddenButton.hidden = !this.model.hidden.count;
		this.hiddenButton.textContent = t('v2.hidden-notes', { count: this.model.hidden.count });
		const owner = this.addChild(new Component());
		this.columnsOwner = owner;
		const horizontalScroll = this.board.scrollLeft;
		this.board.replaceChildren();
		this.warning.textContent =
			this.decoded.kind === 'opaque'
				? t(this.decoded.reason)
				: config.mode === 'unconfigured'
					? t('v2.unconfigured')
					: t(
							config.mode === 'local'
								? 'v2.local-moves.banner'
								: config.mode === 'jira'
									? 'v2.jira-moves.banner'
									: 'v2.readonly',
						);
		this.warning.classList.toggle(
			'is-informational',
			this.decoded.kind !== 'opaque' && config.mode !== 'unconfigured' && !this.defaultsUnavailable,
		);
		if (this.defaultsUnavailable) this.warning.textContent += ' ' + t('v2.invalid-defaults');
		if (
			this.runtime &&
			readLocalStageRegistry(
				this.runtime.plugin.settings.localStageProperties,
				Object.prototype.hasOwnProperty.call(this.runtime.plugin.settings, 'localStageProperties'),
			).kind !== 'ready'
		) {
			this.warning.classList.remove('is-informational');
			this.warning.textContent += ' ' + t('move-reasons.local-stage-registry-unavailable');
		}
		for (const column of this.model.columns) {
			const el = document.createElement('section');
			el.className = 'jira-kanban-column';
			el.dataset.columnId = column.id;
			const definition = config.columnsByProperty[this.snapshot.property]?.find((item) => item.id === column.id);
			const settings: ColumnPresentationV2 & { width: number } = definition
				? resolveConfiguredColumnPresentation(config, presentation, this.snapshot.property, column.id)
				: {
						width: presentation.columnWidth,
						color: presentation.fallbackColors[column.kind === 'unlisted' ? 'unlisted' : 'noValue'],
					};
			const collapseKey = JSON.stringify([this.snapshot.property, column.id]);
			const searchCollapsed = this.hasSearch && column.totalCount === 0 && !this.searchExpanded.has(column.id);
			let collapsed = (this.collapseDesired.get(collapseKey)?.collapsed ?? column.collapsed) || searchCollapsed;
			el.style.width = `${collapsed ? 64 : settings.width}px`;
			el.style.flexBasis = `${collapsed ? 64 : settings.width}px`;
			Object.assign(el.style, { display: 'flex', flexDirection: 'column', maxHeight: '100%', minHeight: '0' });
			if (settings.color) el.style.setProperty('--jira-kanban-accent', settings.color);
			if (settings.backgroundColor) el.style.backgroundColor = settings.backgroundColor;
			const header = document.createElement('header'),
				title = document.createElement('span'),
				count = document.createElement('span');
			title.className = 'jira-kanban-column-title';
			title.textContent =
				column.kind === 'configured' ? column.label : t(column.kind === 'no-value' ? 'no-value' : 'unlisted');
			count.className = 'jira-kanban-count';
			count.textContent = String(column.totalCount);
			header.style.color = settings.titleColor ?? 'var(--text-normal)';
			const toggle = document.createElement('button');
			toggle.dataset.action = 'toggle-column';
			toggle.setAttribute('aria-label', `${t(collapsed ? 'expand' : 'collapse')} ${title.textContent ?? ''}`);
			toggle.setAttribute('aria-expanded', String(!collapsed));
			Object.assign(toggle.style, { minWidth: '44px', minHeight: '44px', color: 'inherit' });
			owner.registerDomEvent(toggle, 'click', () => {
				const current = this.currentConfig();
				const manualCollapsed =
					this.collapseDesired.get(collapseKey)?.collapsed ??
					(column.kind === 'configured'
						? (current?.columnsByProperty[this.snapshot!.property]?.find((item) => item.id === column.id)
								?.collapsed ?? column.collapsed)
						: (current?.fallbackCollapsed?.[column.kind === 'unlisted' ? 'unlisted' : 'noValue'] ?? true));
				if (searchCollapsed && !manualCollapsed) {
					this.searchExpanded.add(column.id);
					this.render();
					return;
				}
				if (this.decoded?.kind === 'opaque') return;
				if (this.collapseUnconfirmed) return;
				if (!this.collapseSaving && !this.saveHost.readOrigin()) {
					this.warning.textContent = t('v2.origin-unavailable');
					return;
				}
				collapsed = !el.classList.contains('is-collapsed');
				this.collapseDesired.set(collapseKey, { property: this.snapshot!.property, id: column.id, collapsed });
				paintColumnCollapse(
					{ column: el, header, title, toggle, body },
					collapsed,
					settings.width,
					`${t(collapsed ? 'expand' : 'collapse')} ${title.textContent ?? ''}`,
				);
				if (!collapsed) this.lazyColumns.get(column.id)?.schedule();
				void this.flushCollapse();
			});
			toggle.disabled = this.collapseUnconfirmed || this.decoded.kind === 'opaque';
			header.append(toggle, title, count);
			const body = document.createElement('div');
			const targetReason = document.createElement('div');
			targetReason.className = 'jira-kanban-target-reason';
			targetReason.hidden = true;
			body.className = 'jira-kanban-column-body';
			Object.assign(body.style, {
				overflowY: 'auto',
				overscrollBehaviorY: 'contain',
				minHeight: '0',
				flex: '0 1 auto',
			});
			owner.registerDomEvent(body, 'scroll', () => {
				if (!this.search.value) this.columnScroll.set(column.id, body.scrollTop);
			});
			const lazy = owner.addChild(
				new ProgressiveCardColumn(
					body,
					this.loadedPrefixes,
					(path) => {
						const rendered = this.materializeCard(path),
							card = this.model!.cards.get(path);
						if (!rendered || !card) return null;
						rendered.setRelations(card);
						highlightCardSearch(rendered.el, this.fieldSearch?.value ?? this.searchText);
						rendered.childrenEl.replaceChildren();
						lazy.mount(
							card.displayedChildren,
							rendered.childrenEl,
							JSON.stringify([this.snapshot!.property, column.id, path]),
						);
						return rendered.el;
					},
					(path) => this.cards.has(path),
					() => !!this.dragIntent || !!this.dragPosition,
					() => {
						if (this.disposed) return;
						this.updateOperationState();
						this.syncDateClock();
						this.drag?.destroy();
						this.drag = null;
						this.installLocalDrag();
					},
					(remaining) => t('v2.load-more-cards', { count: remaining }),
				),
			);
			this.lazyColumns.set(column.id, lazy);
			lazy.mount(column.cardIds, body, JSON.stringify([this.snapshot.property, column.id, null]), !collapsed);
			if (!column.cardIds.length) {
				const empty = document.createElement('div');
				empty.textContent = t('empty-column');
				empty.className = 'jira-kanban-empty';
				body.append(empty);
			}
			paintColumnCollapse(
				{ column: el, header, title, toggle, body },
				collapsed,
				settings.width,
				`${t(collapsed ? 'expand' : 'collapse')} ${title.textContent ?? ''}`,
			);
			header.append(targetReason);
			el.append(header, body);
			const add = document.createElement('button');
			add.className = 'jira-kanban-add-card';
			add.dataset.action = 'add-card';
			add.textContent = t('v2.creation.add');
			add.disabled = !definition || !['local', 'jira'].includes(config.mode) || this.defaultsUnavailable;
			owner.registerDomEvent(add, 'click', () => this.openLocalCreation(column.id));
			el.append(add);
			this.board.append(el);
		}
		if (!this.search.value)
			for (const column of this.board.querySelectorAll<HTMLElement>('[data-column-id]')) {
				const body = column.querySelector<HTMLElement>('.jira-kanban-column-body');
				if (body) body.scrollTop = this.columnScroll.get(column.dataset.columnId!) ?? 0;
			}
		this.board.scrollLeft = horizontalScroll;
		this.updateOperationState();
		this.installLocalDrag();
	}
	/** Coalesce presentation intent while one exact-origin save is verified; never replay uncertain writes. */
	private async flushCollapse(): Promise<void> {
		if (this.collapseSaving || this.collapseUnconfirmed || this.disposed || !this.collapseDesired.size) return;
		if (!(await this.placementQueue.waitForIdle()) || this.disposed) return;
		const expected = this.saveHost.readOrigin();
		const decoded = expected && decodeBoardConfig(expected.raw);
		if (!expected || !decoded || !['v2', 'absent'].includes(decoded.kind) || !decoded.config) {
			new Notice(t('v2.save-conflict'));
			this.collapseDesired.clear();
			this.changed();
			return;
		}
		const draft = createBoardDraft(decoded.config),
			submitted = new Map(this.collapseDesired);
		if (!draft.viewId) draft.viewId = createConnectionId();
		for (const intent of submitted.values()) {
			if (intent.id === UNLISTED_ID || intent.id === NO_VALUE_ID) {
				draft.fallbackCollapsed = {
					...draft.fallbackCollapsed,
					[intent.id === UNLISTED_ID ? 'unlisted' : 'noValue']: intent.collapsed,
				};
				continue;
			}
			const column = draft.columnsByProperty[intent.property]?.find((column) => column.id === intent.id);
			if (!column) {
				this.collapseDesired.clear();
				this.changed();
				return;
			}
			column.collapsed = intent.collapsed;
		}
		this.collapseSaving = true;
		this.el.dataset.configSaving = 'true';
		try {
			const result = await saveBoardDraftV2(this.saveHost, expected, draft);
			this.recordActivity('settings', result.kind, { ...expected, raw: result.raw });
			if (this.disposed) return;
			if (result.kind !== 'confirmed') {
				this.collapseUnconfirmed = true;
				this.warning.textContent = t('v2.save-unconfirmed');
				this.board.querySelectorAll<HTMLButtonElement>('[data-action="toggle-column"]').forEach((button) => {
					button.disabled = true;
				});
				return;
			}
			for (const [key, intent] of submitted)
				if (this.collapseDesired.get(key)?.collapsed === intent.collapsed) this.collapseDesired.delete(key);
			this.decoded = decodeBoardConfig(this.access.get('jiraKanban'));
		} catch {
			this.collapseDesired.clear();
			this.changed();
			new Notice(t('v2.save-conflict'));
		} finally {
			this.collapseSaving = false;
			this.el.dataset.configSaving = 'false';
			if (!this.disposed) this.updateLocalState();
		}
		if (this.collapseDesired.size) void this.flushCollapse();
	}
	private openMenu(): void {
		const menu = new Menu();
		menu.addItem((item) =>
			item
				.setTitle(t('v2.activity.title'))
				.setIcon('history')
				.onClick(() => this.openActivity()),
		);
		if (this.currentConfig()?.mode === 'local' && this.snapshot?.property.startsWith('note.') && this.runtime) {
			const origin = this.saveHost.readOrigin(),
				viewId = this.currentConfig()?.viewId,
				property = this.snapshot.property;
			let owned = false,
				ready = false;
			try {
				owned = !!getPropertyOwnership(this.runtime.plugin)
					.state()
					.properties[property]?.some(
						(owner) => owner.basePath === origin?.basePath && owner.viewId === viewId,
					);
				ready = !!origin && !!viewId && savedLocalGrouping(origin, this.currentConfig()!) === property;
			} catch {
				/* Opaque ownership must not become an empty registry. */
			}
			menu.addItem((item) =>
				item
					.setTitle(t(`v2.local-property.${owned ? 'release' : 'reserve'}`))
					.setIcon('shield')
					.setDisabled(!ready || this.collapseSaving || this.collapseUnconfirmed)
					.onClick(() => this.openLocalProperty(owned)),
			);
		}
		if (this.collapseUnconfirmed)
			menu.addItem((item) =>
				item.setTitle(t('refresh')).onClick(() => {
					void refreshBoardDraftV2(this.saveHost).then((result) => {
						if (this.disposed) return;
						if (
							(result?.kind === 'confirmed' || (!result && this.placementQueue.unconfirmed)) &&
							(!this.placementQueue.unconfirmed || this.placementQueue.reset())
						) {
							this.collapseSaving = false;
							this.collapseUnconfirmed = false;
							this.collapseDesired.clear();
							this.changed();
						} else this.warning.textContent = t('v2.save-unconfirmed');
					});
				}),
			);
		menu.addItem((item) =>
			item
				.setTitle(t('v2.settings'))
				.setDisabled(
					this.decoded?.kind === 'opaque' ||
						this.collapseSaving ||
						this.collapseUnconfirmed ||
						this.placementQueue.active,
				)
				.onClick(() => this.openSettings()),
		);
		const property = this.snapshot?.property;
		const hasRanks =
			property &&
			Object.values(this.currentConfig()?.cardPlacement[property]?.manualOrder ?? {}).some(
				(entries) => entries.length,
			);
		menu.addItem((item) =>
			item
				.setTitle(t('v2.position.reset'))
				.setIcon('list-restart')
				.setDisabled(!hasRanks || this.collapseUnconfirmed)
				.onClick(() => {
					if (!property) return;
					const revision = boardRevisionsV2(this.currentConfig()!).operational;
					void this.placementQueue.enqueue(
						(config) => {
							const draft = createBoardDraft(config);
							if (draft.cardPlacement[property]) draft.cardPlacement[property].manualOrder = {};
							return draft;
						},
						() =>
							!this.disposed &&
							this.snapshot?.property === property &&
							boardRevisionsV2(this.currentConfig()!).operational === revision,
					);
				}),
		);
		menu.addItem((item) =>
			item
				.setTitle(t('v2.hidden-notes', { count: this.model?.hidden.count ?? 0 }))
				.setDisabled(!this.model?.hidden.count)
				.onClick(() => this.inspectHidden()),
		);
		const rect = this.menuButton.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom });
	}
	private refreshStatuses(targets: readonly StatusRefreshTarget[], scope: 'status' | 'all' = 'status'): void {
		const runtime = this.runtime;
		if (!runtime || this.disposed || (!targets.length && scope !== 'all')) return;
		this.statusModal?.close();
		const files = new Map(targets.map((target) => [target.path, this.snapshot?.cards.get(target.path)?.file]));
		const incremental = runtime.statusRefresh.createIncrementalRun(targets);
		let baselines: ReturnType<typeof runtime.statusRefresh.createBaselineBatch> | undefined;
		const importContract = (): string => {
			const origin = this.saveHost.readOrigin(),
				config = origin ? decodeBoardConfig(origin.raw).config : null;
			return JSON.stringify([
				origin && [origin.basePath, origin.baseCtime, origin.viewName, origin.sourceRevision],
				config && { ...config, jira: { ...config.jira, connectionBindings: [] } },
				this.snapshot?.property,
				runtime.plugin.settings.kanbanDefaults,
				runtime.plugin.settings.global,
			]);
		};
		const expectedImportContract = importContract();
		const preferenceScope = this.saveHost.readOrigin();
		const preferences = preferenceScope ? tableRefreshPreferences(runtime.plugin, preferenceScope) : undefined;
		const canImport =
			scope === 'all' &&
			this.currentConfig()?.mode === 'jira' &&
			this.snapshot?.property === this.currentConfig()?.jira.fields.status;
		const modal = new StatusRefreshModal(
			this.app,
			targets,
			async (target, active, onlyChanged, prepareOnly) => {
				const started = performance.now();
				const origin = this.saveHost.readOrigin() ?? this.placementQueue.captureOrigin();
				const current = (): boolean =>
					active() &&
					!this.disposed &&
					!!files.get(target.path) &&
					this.snapshot?.cards.get(target.path)?.file === files.get(target.path) &&
					this.hasDiagnosticNote(target.path, target.fileCtime) &&
					!this.sourceReasons.get(target.path);
				if (!target.ref || !current())
					return {
						path: target.path,
						kind: 'skipped',
						reason: scope === 'all' && !target.ref ? 'note-not-jira-bound' : 'note-connection-changed',
					};
				if (scope === 'all')
					baselines ??= runtime.statusRefresh.createBaselineBatch(targets, () => active() && !this.disposed);
				const batch = await baselines;
				const result = (await runtime.run(this.sourceView, target.ref, () =>
					runtime.statusRefresh.refresh(
						target,
						current,
						scope,
						onlyChanged ? incremental : undefined,
						batch,
						prepareOnly,
					),
				)) ?? { path: target.path, kind: 'skipped', reason: 'issue-busy' };
				if (!result.unchangedInJira && !result.requiresRefresh && !(onlyChanged && result.kind === 'current'))
					this.recordActivity(
						'refresh',
						result.kind,
						origin,
						files.get(target.path),
						result.reason,
						undefined,
						undefined,
						target.ref,
						performance.now() - started,
					);
				return result;
			},
			() => {
				if (this.statusModal === modal) this.statusModal = null;
			},
			scope,
			async (active) => {
				const batch = await baselines;
				await batch?.finish(() => active() && !this.disposed);
			},
			preferenceScope && preferences
				? {
						onlyChanged: preferences.onlyChanged,
						additions: preferences.additions,
						save: (value) => rememberTableRefresh(runtime.plugin, preferenceScope, { onlyChanged: value }),
						saveAdditions: (additions) =>
							rememberTableRefresh(runtime.plugin, preferenceScope, { additions }),
					}
				: undefined,
			canImport
				? {
						plugin: runtime.plugin,
						importIssue: async (connectionId, key, active) => {
							const origin = this.saveHost.readOrigin(),
								config = origin ? decodeBoardConfig(origin.raw).config : null;
							const defaults = readKanbanDefaults(
								runtime.plugin.settings.kanbanDefaults,
								Object.prototype.hasOwnProperty.call(runtime.plugin.settings, 'kanbanDefaults'),
							);
							if (!config || !origin || defaults.kind !== 'ready')
								return { kind: 'blocked', reason: 'creation-source-changed' };
							const current = (): boolean =>
								active() &&
								!this.disposed &&
								!this.placementQueue.active &&
								!this.collapseSaving &&
								!runtime.plugin.kanbanDefaultsStore?.unconfirmed &&
								importContract() === expectedImportContract &&
								JSON.stringify(this.saveHost.readOrigin()) === JSON.stringify(origin);
							const settings = new CreationSettingsDraftV2(
								config,
								'view',
								defaults.value,
								runtime.plugin.settings.global.issuesFolder,
								runtime.plugin.settings.global.templatePath,
							).effective();
							return importBoardIssue(runtime.plugin, {
								connectionId,
								key,
								name: '',
								folder: settings.folder,
								templatePath: settings.templatePath,
								sourceRevision: origin.sourceRevision,
								keyProperty: config.jira.fields.key.slice(5),
								statusProperty: config.jira.fields.status.slice(5),
								summaryProperty: config.jira.fields.summary.slice(5),
								parentProperty: config.jira.fields.parent.slice(5),
								current,
								verifyOrigin: () => verifySavedBoardOrigin(this.app, origin),
								bind: (file, issueKey, context) =>
									bindNoteJira(
										{
											app: this.app,
											config,
											current,
											save: (draft) => saveBoardDraftV2(this.saveHost, origin, draft),
										},
										file,
										issueKey,
										context.connectionId,
									),
							});
						},
					}
				: undefined,
		);
		this.statusModal = modal;
		modal.open();
	}
	private inspectHidden(): void {
		if (this.disposed || !this.snapshot) return;
		this.activeModal?.close();
		const files = new Map(
			[...this.snapshot.cards].map(([path, card]) => [path, { file: card.file, ctime: card.fileCtime }]),
		);
		const modal = new HiddenNotesModal(
			this.app,
			[...(this.model?.hidden.paths ?? [])].map((path) =>
				inspectorNoteInfo(path, this.snapshot?.cards.get(path)),
			),
			async (path) => {
				const captured = files.get(path);
				if (
					this.disposed ||
					!captured ||
					this.snapshot?.cards.get(path)?.file !== captured.file ||
					!this.hasDiagnosticNote(path, captured.ctime) ||
					!this.model?.hidden.paths.includes(path)
				)
					return false;
				await this.app.workspace.openLinkText(path, '');
				return true;
			},
			() => {
				if (this.activeModal === modal) this.activeModal = null;
			},
		);
		this.activeModal = modal;
		modal.open();
	}
	private openSettings(): void {
		const config = this.currentConfig(),
			snapshot = this.snapshot,
			expected = this.saveHost.readOrigin();
		if (!config || !snapshot || !expected) {
			this.warning.textContent = t('v2.origin-unavailable');
			return;
		}
		const values = new Map<string, Scalar>();
		for (const card of snapshot.cards.values())
			if (card.actualGroupValue.kind === 'scalar')
				values.set(scalarId(card.actualGroupValue.value), card.actualGroupValue.value);
		const originalBindings = JSON.stringify(config.jira.connectionBindings);
		const defaultsRaw = JSON.stringify(this.runtime?.plugin.settings.kanbanDefaults);
		const defaultsState = readKanbanDefaults(
			this.runtime?.plugin.settings.kanbanDefaults,
			!!this.runtime && Object.prototype.hasOwnProperty.call(this.runtime.plugin.settings, 'kanbanDefaults'),
		);
		if (defaultsState.kind !== 'ready') {
			this.warning.textContent = t('v2.defaults.unavailable');
			return;
		}
		const originalSuggestions = new Map(this.connectionSuggestions);
		const modal = new BoardSettingsModal(this.app, {
			config,
			issuesFolder: this.runtime?.plugin.settings.global.issuesFolder,
			templatePath: this.runtime?.plugin.settings.global.templatePath,
			property: snapshot.property,
			values: [...values.values()],
			cards: [...snapshot.cards.values()],
			connections: this.runtime?.plugin.settings.connections ?? [],
			connectionSuggestions: originalSuggestions,
			currentConnectionSuggestions: () => {
				const connections = this.runtime?.plugin.settings.connections ?? [];
				const suggest = connectionSuggester(connections);
				const result = new Map<string, string>();
				for (const card of snapshot.cards.values()) {
					const current = this.snapshot?.cards.get(card.filePath);
					const frontmatter = this.app.metadataCache.getFileCache(card.file)?.frontmatter ?? {};
					if (
						current?.file !== card.file ||
						current.issueKey !== card.issueKey ||
						frontmatter[noteProperty(config.jira.fields.key)] !== card.issueKey
					)
						continue;
					const suggestion = suggest(frontmatter, card.issueKey);
					if (
						suggestion &&
						originalSuggestions.get(card.filePath) === suggestion &&
						connections.filter((connection) => connection.connectionId === suggestion).length === 1
					)
						result.set(card.filePath, suggestion);
				}
				return result;
			},
			readRoutingMetadata:
				this.runtime && config.mode === 'jira'
					? async (path, ctime, connectionId) => {
							const runtime = this.runtime!,
								card = snapshot.cards.get(path),
								ref = card?.issueRef;
							const check = async (): Promise<void> => {
								const origin = this.saveHost.readOrigin();
								if (
									!ref ||
									ref.connectionId !== connectionId ||
									this.disposed ||
									this.activeModal !== modal ||
									this.snapshot !== snapshot ||
									!this.hasDiagnosticNote(path, ctime) ||
									!origin ||
									origin.raw !== expected.raw ||
									origin.basePath !== expected.basePath ||
									origin.baseCtime !== expected.baseCtime ||
									origin.viewName !== expected.viewName ||
									origin.sourceRevision !== expected.sourceRevision
								)
									throw new Error('stale-source');
								const fm = await readKanbanFrontmatter(runtime.plugin, card!.file);
								const source = runtime.resolveSource(
									ref,
									{ originBasePath: expected.basePath, originViewName: expected.viewName },
									fm,
								);
								if (
									!source ||
									source.file !== card!.file ||
									source.scopedIssueCount !== 1 ||
									fm[noteProperty(config.jira.fields.key)] !== ref.issueKey
								)
									throw new Error('source-membership-changed');
							};
							await check();
							const result = await runtime.run(this.sourceView, ref!, async () => {
								await check();
								const context = captureRequestContext(
									runtime.plugin.settings.connections,
									connectionId,
								);
								const issue = await fetchIssueFields(
									runtime.plugin,
									ref!.issueKey,
									['status', 'issuetype'],
									context,
								);
								await check();
								const offers = await fetchDetailedTransitions(
									runtime.plugin,
									ref!.issueKey,
									context,
									this.contentVersion,
								);
								resolveContextConnection(runtime.plugin.settings.connections, context);
								await check();
								const current = canonicalStatus(issue.fields.status);
								if (!current) throw new Error('canonical-status-unavailable');
								const type = issue.fields.issuetype;
								const statuses = new Map(
									[current, ...offers.map((offer) => offer.destination)].map((status) => [
										status.id,
										{ id: status.id, name: status.name },
									]),
								);
								return {
									connectionId,
									path,
									issueKey: ref!.issueKey,
									statuses: [...statuses.values()],
									...(isRecord(type) &&
									typeof type.id === 'string' &&
									type.id &&
									typeof type.name === 'string'
										? { issueType: { id: type.id, name: type.name } }
										: {}),
									transitions: offers.map((offer) => ({
										id: offer.actionId,
										name: offer.actionName,
										statusId: offer.destination.id,
									})),
								};
							});
							if (!result) throw new Error('issue-busy');
							return result;
						}
					: undefined,
			defaults: defaultsState.value,
			nativePropertyOrder: this.access.getOrder(),
			layout: {
				properties: this.layoutProperties,
				sample: this.layoutSample,
				propertyKinds: new Map(this.layoutPropertyKinds),
			},
			apply: async (draft) => {
				if (
					JSON.stringify(this.runtime?.plugin.settings.kanbanDefaults) !== defaultsRaw ||
					this.runtime?.plugin.kanbanDefaultsStore?.unconfirmed
				)
					throw new Error('board-draft-conflict');
				if (JSON.stringify(draft.jira.connectionBindings) !== originalBindings)
					for (const binding of draft.jira.connectionBindings) {
						if (
							config.jira.connectionBindings.some(
								(old) => JSON.stringify(old) === JSON.stringify(binding),
							)
						)
							continue;
						const card = this.snapshot?.cards.get(binding.path);
						if (
							!card ||
							card.fileCtime !== binding.fileCtime ||
							card.issueKey !== binding.issueKey ||
							this.app.vault.getFileByPath(binding.path) !== card.file ||
							this.runtime?.plugin.settings.connections.filter(
								(connection) => connection.connectionId === binding.connectionId,
							).length !== 1
						)
							throw new Error('binding-preview-stale');
					}
				const saved = createBoardDraft(draft);
				if (!saved.viewId) saved.viewId = createConnectionId();
				const result = await saveBoardDraftV2(this.saveHost, expected, saved);
				if (
					result.kind === 'confirmed' &&
					this.runtime &&
					JSON.stringify(saved.jira.connectionBindings) !== originalBindings
				) {
					await this.runtime.confirmLocalBindings(
						saved.jira.connectionBindings.filter(
							(binding) =>
								!config.jira.connectionBindings.some(
									(old) => JSON.stringify(old) === JSON.stringify(binding),
								),
						),
					);
				}
				this.recordActivity('settings', result.kind, { ...expected, raw: result.raw });
				if (result.kind === 'confirmed') this.changed();
				return result;
			},
			refresh: async () => {
				const result = await refreshBoardDraftV2(this.saveHost);
				if (result?.kind === 'confirmed') this.changed();
				return result;
			},
		});
		this.activeModal = modal;
		modal.open();
	}
}
