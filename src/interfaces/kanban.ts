import type { TFile } from 'obsidian';

export type Scalar = string | number | boolean;
export type PropertyId = string;
export type ConnectionId = string;

export interface ColumnDefinition {
	id: string;
	value: Scalar;
	label: string;
	collapsed: boolean;
	color?: string;
	wipLimit: null;
}

export interface BoardConfigV1 {
	schemaVersion: 1;
	fields: {
		key: PropertyId;
		summary: PropertyId;
		status: PropertyId;
		parent: PropertyId;
		assignee: PropertyId;
		type: PropertyId;
		labels: PropertyId;
	};
	columnsByProperty: Record<PropertyId, ColumnDefinition[]>;
	fallbackColors?: { unlisted?: string; noValue?: string };
	subtaskMode: 'nested' | 'flat';
	filters: {
		assignee: { mode: 'any' | 'me' | 'values'; values: string[] };
		types: string[];
		labels: string[];
		text: string;
	};
	connectionBindings: Array<{ path: string; issueKey: string; connectionId: ConnectionId }>;
	meBindings: Array<{ connectionId: ConnectionId; property: PropertyId; aliases: string[] }>;
	fieldTargets: Array<{
		connectionId: ConnectionId;
		property: PropertyId;
		localValue: Scalar;
		jiraField: string;
		jiraValue: unknown;
	}>;
}

export interface IssueRef {
	connectionId: ConnectionId;
	issueKey: string;
	filePath: string;
}

export interface RequestContext {
	connectionId: ConnectionId;
	expectedBaseUrl: string;
	expectedAccount: string;
	apiVersion: '2' | '3';
}

export type ScopedAuthError = {
	kind: 'scoped-auth-error';
	code: 'missing-credentials' | 'session-expired' | 'authentication-failed';
};

export interface PendingKanbanSyncV1 {
	operationId: string;
	connectionId: ConnectionId;
	expectedBaseUrl: string;
	expectedAccount: string;
	issueKey: string;
	filePath: string;
	fileCtime: number;
	originBasePath: string;
	originViewName: string;
	localProperty: string;
	jiraField: string;
	statusProperty: string;
	mappingSignature: string;
	reason: 'dispatching' | 'outcome-unknown' | 'local-sync-failed';
	createdAt: number;
	lastProblem?: string;
}

export interface OutdatedStatusDiagnosticV1 {
	connectionId: ConnectionId;
	expectedBaseUrl: string;
	expectedAccount: string;
	issueKey: string;
	filePath: string;
	fileCtime: number;
	statusProperty: string;
	mappingSignature: string;
	observedLocalStatus: string;
	observedJiraStatus: { id: string; name: string };
	observedAt: number;
}

export interface RegularSyncEvidence extends RequestContext {
	issueKey: string;
	filePath: string;
	fileCtime: number;
	statusProperty: string;
	mappingSignature: string;
	canonicalStatus?: { id: string; name: string };
}

export interface KanbanStoreV1<T> {
	schemaVersion: 1;
	entries: T[];
}

// Unsupported persisted state stays opaque until a compatible reader is available.
export type KanbanStore<T> = KanbanStoreV1<T> | { schemaVersion: number; [key: string]: unknown };

export type GroupValue =
	| { kind: 'scalar'; value: Scalar }
	| { kind: 'no-value' }
	| { kind: 'multi-value'; values: Scalar[] };
export type DisplayValue = Scalar | null | DisplayValue[];

export interface CardSnapshot {
	cardId: string;
	file: TFile;
	filePath: string;
	fileCtime: number;
	issueKey: string;
	summary: string;
	issueRef: IssueRef | null;
	membership?: JiraMembershipV2;
	unboundJiraWarning?: boolean;
	actualGroupValue: GroupValue;
	status: DisplayValue;
	statusId?: string;
	statusCategory?: string;
	properties: Array<{ property: PropertyId; value: DisplayValue }>;
	parentKey?: string;
	parentRef?: IssueRef;
	parentWarning?: string;
	/** Exact displayed parent path; absent for roots and flat mode. */
	displayedParentPath?: string;
	displayedChildren: string[];
	readOnlyReason?: string;
	operationState?: 'checking' | 'ready' | 'revalidating' | 'submitting' | 'writing-local';
	pending: PendingKanbanSyncV1 | null;
	outdatedStatus?: OutdatedStatusDiagnosticV1;
}

export interface RenderedColumn {
	id: string;
	kind: 'configured' | 'unlisted' | 'no-value';
	label: string;
	order: number;
	color?: string;
	value?: Scalar;
	cardIds: string[];
	nestedCount: number;
	totalCount: number;
	collapsed: boolean;
	permission: TargetPermission;
}

export interface CardRenderInput {
	cardId: string;
	filePath: string;
	issueKey: string;
	summary: string;
	propertyOrder: string[];
	actualGroupLabel: string;
	statusLabel: string;
	parentIndicator?: string;
	pending: null | { cause: PendingKanbanSyncV1['reason']; reason: string };
	outdatedStatus?: OutdatedStatusDiagnosticV1;
	readOnlyReason?: string;
	children: CardRenderInput[];
}

export interface CardActions {
	openNote(cardId: string): void;
	beginMove(cardId: string): void;
	moveTo(cardId: string): void;
	moveWithSubtasks(cardId: string): void;
	refreshPending(cardId?: string): void;
}

export interface MoveRequest {
	operationId: string;
	source: IssueRef;
	groupingProperty: string;
	sourceValue: Scalar | null;
	targetColumnId: string;
	chosenTransitionId?: string;
	chosenDestinationStatusId?: string;
	transitionInput?: import('../kanban/transitionFields').TransitionInput;
	dataGeneration: number;
}

export interface TargetPermission {
	columnId: string;
	state: 'checking' | 'allowed' | 'blocked';
	reason?: string;
	actionIds: string[];
	candidates?: StatusRoutingCandidateV2[];
}

export type MoveOutcome =
	| { kind: 'no-op'; operationId: string }
	| { kind: 'success'; operationId: string; confirmedLocalValue: unknown }
	| { kind: 'blocked' | 'rejected' | 'cancelled'; operationId: string; reason: string }
	| {
			kind: 'pending-sync';
			operationId: string;
			cause: 'outcome-unknown' | 'local-sync-failed';
			journalId: string;
			reason: string;
			remoteConfirmed: boolean;
	  };

export type MoveResult = MoveOutcome & { outdatedStatus?: OutdatedStatusDiagnosticV1 };

export type ReconcileResult =
	| { kind: 'reconciled'; journalId: string; confirmedLocalValue: unknown }
	| { kind: 'still-pending'; journalId: string; reason: string };

export interface ExactNoteIdentity {
	path: string;
	fileCtime: number;
}
export interface NoteJiraBindingV2 extends ExactNoteIdentity {
	issueKey: string;
	connectionId: ConnectionId;
}
export interface ColumnDefinitionV2 {
	id: string;
	representedValues: Scalar[];
	label: string;
	collapsed: boolean;
}
export interface CardLayoutBlockV2 {
	id: string;
	kind: 'auto' | 'text' | 'link' | 'tags' | 'date' | 'integration';
	property?: PropertyId;
	provider?: 'jira-link' | 'timekeep';
	label?: string;
	showLabel: boolean;
	visible?: boolean;
	horizontal?: boolean;
	tagSearch?: 'none' | 'board' | 'vault';
	date?: {
		format?: 'iso' | 'local' | 'relative';
		overdue?: boolean;
		overduePrefix?: string;
		overdueColor?: string;
		completedProperty?: PropertyId;
	};
	empty: 'omit' | 'indicator';
}
export interface CardLayoutV2 {
	titleProperty: PropertyId | null;
	blocks: CardLayoutBlockV2[];
	rows?: Array<{ id: string; blockIds: string[] }>;
}
export interface KanbanPresentationV2 {
	columnWidth: number;
	cardLayout: CardLayoutV2;
	subtaskMode: 'nested' | 'flat';
	fallbackColors: { unlisted?: string; noValue?: string };
}
export interface ColumnPresentationV2 {
	width?: number;
	color?: string;
	backgroundColor?: string;
	titleColor?: string;
}
export interface CardPlacementV2 {
	ordinaryColumns: Array<ExactNoteIdentity & { columnId: string }>;
	manualOrder: Record<string, ExactNoteIdentity[]>;
}
export interface StatusBindingV2 {
	connectionId: ConnectionId;
	localValue: Scalar;
	statusId: string;
}
export interface StatusRoutingRuleV2 {
	columnId: string;
	connectionId: ConnectionId;
	issueTypeId?: string;
	statusId?: string;
	transitionId?: string;
}
export interface JiraViewBindingsV2 {
	creationInitialStatuses?: Array<{ connectionId: string; projectId: string; issueTypeId: string; statusId: string }>;
	fields: BoardConfigV1['fields'];
	connectionBindings: NoteJiraBindingV2[];
	meBindings: BoardConfigV1['meBindings'];
	fieldTargets: BoardConfigV1['fieldTargets'];
	statusBindings: StatusBindingV2[];
	routing: StatusRoutingRuleV2[];
}
export interface BoardConfigV2 {
	showUnboundJiraIndicator?: boolean;
	creation?: Partial<CardCreationSettingsV2>;
	fallbackCollapsed?: { unlisted?: boolean; noValue?: boolean };
	schemaVersion: 2;
	viewId: string;
	mode: 'unconfigured' | 'local' | 'jira';
	columnsByProperty: Record<PropertyId, ColumnDefinitionV2[]>;
	unlistedPolicy: 'column' | 'hidden';
	presentation: Partial<KanbanPresentationV2>;
	columnPresentation: Record<PropertyId, Record<string, ColumnPresentationV2>>;
	cardPlacement: Record<PropertyId, CardPlacementV2>;
	separatedSubtasks?: Array<{ child: ExactNoteIdentity; parent: ExactNoteIdentity }>;
	filters: BoardConfigV1['filters'];
	jira: JiraViewBindingsV2;
}
export interface KanbanDefaultsV1 {
	creation?: Partial<CardCreationSettingsV2>;
	schemaVersion: 1;
	presentation: Partial<KanbanPresentationV2>;
}
export interface CardCreationSettingsV2 {
	templatePath: string;
	folder: string;
}
export type JiraMembershipV2 =
	| { kind: 'ordinary' }
	| { kind: 'resolved'; binding: NoteJiraBindingV2 }
	| { kind: 'unbound' | 'ambiguous'; reason: string };
export type LocalSourceValueV2 = { kind: 'missing' | 'null' | 'empty-string' } | { kind: 'scalar'; value: Scalar };
export type LocalMoveResultV2 =
	| { kind: 'confirmed' | 'no-op'; operationId: string; observed: LocalSourceValueV2 }
	| { kind: 'blocked' | 'cancelled' | 'failed-before-write'; operationId: string; reason: string }
	| { kind: 'local-unconfirmed'; operationId: string; note: ExactNoteIdentity; property: PropertyId; reason: string };
export interface LocalStagePropertyRegistryV1 {
	schemaVersion: 1;
	properties: Record<PropertyId, Array<{ basePath: string; viewId: string }>>;
}
export type LocalStageRegistryStateV2 =
	| { kind: 'ready'; registry: LocalStagePropertyRegistryV1 }
	| { kind: 'unavailable'; raw: unknown; reason: string };
export interface CardCapabilitiesV2 {
	local: { allowed: boolean; reason?: string };
	jira: JiraMembershipV2;
	integrations: Record<string, { allowed: boolean; reason?: string }>;
}
export interface HiddenCardSetV2 {
	paths: string[];
	count: number;
}
export interface StatusRoutingCandidateV2 {
	inputFields?: import('../kanban/creation/createMetadata').CreateField[];
	inputValues?: Record<string, unknown>;
	connectionId: ConnectionId;
	statusId: string;
	transitionId: string;
	label: string;
}
