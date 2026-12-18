import { FieldMapping } from '../default/obsidianJiraFieldsMapping';
import type { KanbanStore, OutdatedStatusDiagnosticV1, PendingKanbanSyncV1 } from '../interfaces/kanban';

export interface JQLPreset {
	name: string;
	query: string;
}

export interface ConnectionSettingsInterface {
	connectionId: string;
	name: string;
	jiraUrl: string;
	apiVersion: '2' | '3';
	authMethod: 'bearer' | 'basic' | 'session';
	apiToken: string;
	username: string;
	email: string;
	password: string;
	jqlPresets: JQLPreset[];
	lastJqlQuery: string;
	sessionCookie: string;
}

export interface GlobalSettingsInterface {
	issuesFolder: string;
	templatePath: string;
}

export interface FieldMappingSettingsInterface {
	fieldMappings: Record<string, FieldMapping>;
	fieldMappingsStrings: Record<
		string,
		{ toJira: string; fromJira: string; jiraFieldName?: string; related?: unknown }
	>;
	enableFieldValidation: boolean;
}

export interface FetchIssueInterface {
	filenameTemplate: string;
	fields: string[];
	expand: string[];
}

export interface TimekeepSettingsInterface {
	sendComments: 'no' | 'last_block' | 'block_path';
	statisticsTimeType: string;
	maxItemsToShow: number;
	customDateRange: { start: string; end: string };
}

export interface CollapsedSections {
	automation?: boolean;
	connection: boolean;
	general: boolean;
	fieldMappings: boolean;
	fetchIssue: boolean;
	testFieldMappings: boolean;
	statistics: boolean;
}

export interface JiraSettingsInterface {
	jiraAutomation?: unknown;
	kanbanImportPreferences?: unknown;
	kanbanRefreshPreferences?: unknown;
	kanbanRefreshBaselines?: unknown;
	pendingKanbanCreation?: unknown;
	collapsedSections: CollapsedSections;

	connections: ConnectionSettingsInterface[];
	currentConnectionIndex: number;
	global: GlobalSettingsInterface;
	fieldMapping: FieldMappingSettingsInterface;
	fetchIssue: FetchIssueInterface;
	timekeep: TimekeepSettingsInterface;

	sessionCookieName: string;
	issueKeyToFilePathCache: Record<string, string | { path: string; ctime: number }>;
	localCardOrigins?: Record<string, number | null>;
	pendingKanbanSync: KanbanStore<PendingKanbanSyncV1>;
	outdatedKanbanStatus: KanbanStore<OutdatedStatusDiagnosticV1>;
	/** Versioned JSON payloads stay opaque until validated by their owning subsystem. */
	kanbanDefaults: unknown;
	localStageProperties: unknown;
	/** Retained opaque data from older builds; no board-migration writer remains. */
	kanbanViewBackups?: unknown;
}

export const DEFAULT_SETTINGS: JiraSettingsInterface = {
	collapsedSections: {
		connection: true,
		general: true,
		fieldMappings: false,
		fetchIssue: false,
		testFieldMappings: false,
		statistics: false,
	},

	connections: [
		{
			connectionId: '',
			name: 'Connection 1',
			authMethod: 'bearer',
			apiToken: '',
			username: '',
			email: '',
			password: '',
			jiraUrl: '',
			apiVersion: '2',
			jqlPresets: [],
			lastJqlQuery: '',
			sessionCookie: '',
		},
	],
	currentConnectionIndex: 0,

	global: {
		issuesFolder: 'jira-issues',
		templatePath: '',
	},

	fieldMapping: {
		fieldMappings: {},
		fieldMappingsStrings: {},
		enableFieldValidation: true,
	},

	fetchIssue: {
		filenameTemplate: '{summary} ({key})',
		fields: ['*all'],
		expand: [],
	},

	timekeep: {
		sendComments: 'no',
		statisticsTimeType: 'weeks',
		maxItemsToShow: 10,
		customDateRange: { start: '', end: '' },
	},

	sessionCookieName: 'JSESSIONID',
	issueKeyToFilePathCache: {},
	pendingKanbanSync: { schemaVersion: 1, entries: [] },
	outdatedKanbanStatus: { schemaVersion: 1, entries: [] },
	kanbanDefaults: { schemaVersion: 1, presentation: {} },
	localStageProperties: { schemaVersion: 1, properties: {} },
};
