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
	actualGroupValue: GroupValue;
	status: DisplayValue;
	statusId?: string;
	statusCategory?: string;
	properties: Array<{ property: PropertyId; value: DisplayValue }>;
	parentKey?: string;
	parentRef?: IssueRef;
	parentWarning?: string;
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
	dataGeneration: number;
}

export interface TargetPermission {
	columnId: string;
	state: 'checking' | 'allowed' | 'blocked';
	reason?: string;
	actionIds: string[];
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
