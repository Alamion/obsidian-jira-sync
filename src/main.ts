import { KanbanRuntime } from './kanban/kanbanRuntime';
import { initializeScopedMutationTransport } from './api/nodeMutationTransport';
import { initializeRelatedReads } from './sync/relatedIssueResolver';
import { Plugin } from 'obsidian';
import type { TFile } from 'obsidian';
import { JiraSettingTab } from './settings/JiraSettingTab';
import { ConnectionSettingsInterface, DEFAULT_SETTINGS, JiraSettingsInterface } from './settings/default';
import {
	registerUpdateIssueCommand,
	registerUpdateWorkLogManuallyCommand,
	registerGetCurrentIssueCommand,
	registerUpdateWorkLogBatchCommand,
	registerCreateIssueCommand,
	registerGetIssueCommandWithCustomKey,
	registerUpdateIssueStatusCommand,
	registerBatchFetchIssuesCommand,
	registerAddCommentCommand,
	registerRebuildCacheCommand,
	registerCreateKanbanBoardCommand,
} from './commands';
import { transform_string_to_functions_mappings } from './tools/convertFunctionString';
import { createJiraSyncExtension } from './postprocessing/livePreview';
import { hideJiraPointersReading } from './postprocessing/reading';
import {
	buildCacheFromFilesystem,
	currentIssueContext,
	issueCachePath,
	isLocalCard,
	issueKeyInCacheScope,
	noteIssueResolution,
	scopedIssueCacheKey,
} from './tools/cacheUtils';
import type { RequestContext } from './interfaces/kanban';
import { resolveContextConnection } from './tools/kanbanConnection';
import { checkMigrateSettings } from './tools/migrateSettings';
import { registerKanbanView } from './kanban/registerKanbanView';
import type { KanbanAvailability } from './kanban/registerKanbanView';
import { getPropertyOwnership, type PropertyOwnershipCoordinator } from './kanban/moves/propertyOwnership';
import { KanbanDefaultsStore } from './kanban/config/defaultsStore';
import { getLocalMoveService, type LocalMoveService } from './kanban/moves/localMoveService';
import { KanbanBoardCreator } from './kanban/creation/createBoard';
import { AutomationRuntime } from './automation/automationRuntime';
import { moveTableRefreshPreferences } from './kanban/refreshPreferences';

export default class JiraPlugin extends Plugin {
	settings!: JiraSettingsInterface;
	kanbanRuntime!: KanbanRuntime;
	propertyOwnership!: PropertyOwnershipCoordinator;
	localMoves!: LocalMoveService;
	kanbanAvailability: KanbanAvailability = { available: false, reason: 'waiting' };
	kanbanBoardCreator!: KanbanBoardCreator;
	automation!: AutomationRuntime;
	private settingsSaveChain: Promise<void> = Promise.resolve();
	readonly kanbanDefaultsStore = new KanbanDefaultsStore({
		settings: () => this.settings,
		serialize: (operation) => this.serializeSettings(operation),
		readData: () => this.loadData(),
		writeData: (snapshot) => this.saveData(snapshot),
		changed: () => this.kanbanRuntime?.presentationChanged(),
	});

	// In-memory cache for instant access during synchronization
	private issueKeyToFilePathCache: Map<string, string | { path: string; ctime: number }> = new Map();

	async onload() {
		await this.loadSettings();
		this.propertyOwnership = getPropertyOwnership(this);
		this.localMoves = getLocalMoveService(this);
		initializeScopedMutationTransport(this);
		initializeRelatedReads(this);
		this.kanbanRuntime = new KanbanRuntime(this);
		this.automation = new AutomationRuntime(this);
		let disposed = false;
		this.register(() => {
			disposed = true;
		});
		this.app.workspace.onLayoutReady(() => {
			if (!disposed) {
				void this.kanbanRuntime.registerLifecycle();
				void this.automation.start();
			}
		});

		// initialize cache from settings
		this.initializeCache();

		// Register all commands
		registerUpdateIssueCommand(this);
		registerUpdateIssueStatusCommand(this);
		registerGetCurrentIssueCommand(this);
		registerGetIssueCommandWithCustomKey(this);
		registerCreateIssueCommand(this);
		registerBatchFetchIssuesCommand(this);

		registerUpdateWorkLogManuallyCommand(this);
		registerUpdateWorkLogBatchCommand(this);
		registerAddCommentCommand(this);
		registerRebuildCacheCommand(this);

		// Add settings tab
		this.addSettingTab(new JiraSettingTab(this.app, this));

		this.kanbanAvailability = registerKanbanView(this);
		this.kanbanBoardCreator = new KanbanBoardCreator(this.app, () => this.kanbanAvailability.available);
		this.register(() => this.kanbanBoardCreator.dispose());
		registerCreateKanbanBoardCommand(this);

		// Handle Reading mode (post-processor for rendered markdown)
		this.registerMarkdownPostProcessor(hideJiraPointersReading());

		// Handle Live Preview/Edit mode (CodeMirror extension)
		this.registerEditorExtension(createJiraSyncExtension(this));

		// Register vault event listeners for cache maintenance
		this.registerVaultEventListeners();
	}

	async loadSettings() {
		const old_data = await this.loadData();

		// TODO: Cancel and delete migration check in future (approximately 2026-2027)
		const { result: migratedData, changed: migrationChanged } = checkMigrateSettings(old_data);
		const defaults: JiraSettingsInterface = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));

		this.settings = {
			...defaults,
			...migratedData,
			fieldMapping: {
				...defaults.fieldMapping,
				...(migratedData?.fieldMapping || {}),
			},
		};
		const { result: normalizedData, changed: normalizationChanged } = checkMigrateSettings(this.settings);
		this.settings = normalizedData;

		this.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
			this.settings.fieldMapping.fieldMappingsStrings,
			false,
		);

		if (migrationChanged || normalizationChanged) {
			await this.saveSettings();
		}
	}

	saveSettings(update?: (settings: JiraSettingsInterface) => Partial<JiraSettingsInterface>): Promise<void> {
		return this.serializeSettings(async () => {
			this.kanbanDefaultsStore.assertWritable();
			const changes = update?.(this.settings);
			const snapshot: JiraSettingsInterface = JSON.parse(JSON.stringify({ ...this.settings, ...changes }));
			await this.saveData(snapshot);
			if (changes) Object.assign(this.settings, changes);
		});
	}
	private serializeSettings<T>(operation: () => Promise<T>): Promise<T> {
		const save = this.settingsSaveChain.then(async () => {
			const creations = this.kanbanRuntime?.creations;
			await creations?.ready;
			creations?.assertWritable();
			return operation();
		});
		this.settingsSaveChain = save.then(
			() => {},
			() => {},
		);
		return save;
	}

	private initializeCache() {
		this.issueKeyToFilePathCache.clear();
		Object.entries(this.settings.issueKeyToFilePathCache).forEach(([key, path]) => {
			this.issueKeyToFilePathCache.set(key, path);
		});
	}

	getAllIssueKeysMap(context?: RequestContext): Map<string, string> {
		if (!context && !this.getCurrentConnection()) return new Map();
		context ??= currentIssueContext(this);
		resolveContextConnection(this.settings.connections, context);
		const scoped = new Map<string, string>();
		for (const [key, entry] of this.issueKeyToFilePathCache) {
			const issueKey = issueKeyInCacheScope(key, context);
			const path = issueCachePath(entry);
			const target = path && this.app.vault.getFileByPath(path);
			if (target && isLocalCard(this, target)) continue;
			if (issueKey && path) scoped.set(issueKey, path);
			else if (path) {
				const file = this.app.vault.getFileByPath(path);
				const fm = file && this.app.metadataCache.getFileCache(file)?.frontmatter;
				if (!file || fm?.key !== key) continue;
				const resolved = noteIssueResolution(this, file, fm);
				if (resolved.kind === 'resolved' && resolved.issueRef.connectionId === context.connectionId)
					scoped.set(key, path);
			}
		}
		return scoped;
	}

	getFilePathForIssueKey(issueKey: string, context?: RequestContext): string | undefined {
		return this.getAllIssueKeysMap(context).get(issueKey);
	}

	getCurrentConnection(): ConnectionSettingsInterface | null {
		if (!this.settings.connections || this.settings.connections.length === 0) {
			return null;
		}
		return this.settings.connections[this.settings.currentConnectionIndex];
	}

	async setFilePathForIssueKey(
		issueKey: string,
		filePath: string,
		context = currentIssueContext(this),
		expectedFile?: TFile,
	) {
		resolveContextConnection(this.settings.connections, context);
		const key = scopedIssueCacheKey(context, issueKey);
		const file = this.app.vault.getFileByPath(filePath);
		if (file && isLocalCard(this, file)) throw new Error('issue-note-scope-mismatch');
		if (expectedFile && file !== expectedFile) throw new Error('issue-note-unavailable');
		const entry = file ? { path: filePath, ctime: file.stat.ctime } : filePath;
		await this.saveSettings((settings) => {
			resolveContextConnection(settings.connections, context);
			if (
				expectedFile &&
				(this.app.vault.getFileByPath(filePath) !== expectedFile ||
					typeof entry !== 'object' ||
					expectedFile.stat.ctime !== entry.ctime)
			)
				throw new Error('issue-note-unavailable');
			return { issueKeyToFilePathCache: { ...settings.issueKeyToFilePathCache, [key]: entry } };
		});
		this.issueKeyToFilePathCache.set(key, entry);
	}

	async removeIssueKeyFromCache(issueKey: string, context = currentIssueContext(this)) {
		const key = scopedIssueCacheKey(context, issueKey);
		this.issueKeyToFilePathCache.delete(key);
		delete this.settings.issueKeyToFilePathCache[key];
		await this.saveSettings();
	}

	async clearCache() {
		// Scoped creation stamps are identity evidence, not disposable lookup hints.
		let retained: JiraSettingsInterface['issueKeyToFilePathCache'] = {};
		await this.saveSettings((settings) => {
			retained = Object.fromEntries(
				Object.entries(settings.issueKeyToFilePathCache).filter(
					([, entry]) => typeof entry === 'object' && entry !== null,
				),
			);
			return { issueKeyToFilePathCache: retained };
		});
		this.issueKeyToFilePathCache = new Map(Object.entries(retained));
	}

	async rebuildCache() {
		await buildCacheFromFilesystem(this);
	}

	private registerVaultEventListeners() {
		// Handle file renames
		this.registerEvent(
			this.app.vault.on('rename', async (file, oldPath) => {
				try {
					await moveTableRefreshPreferences(this, oldPath, file.path);
				} finally {
					await this.updateCachedPaths(oldPath, file.path);
				}
			}),
		);

		// Handle file deletions
		this.registerEvent(
			this.app.vault.on('delete', async (file) => {
				try {
					await moveTableRefreshPreferences(this, file.path);
				} finally {
					await this.updateCachedPaths(file.path);
				}
			}),
		);
	}
	async createLocalCard(path: string, content: string, check: () => Promise<void>) {
		await this.saveSettings((settings) => {
			if (this.app.vault.getAbstractFileByPath(path) || settings.localCardOrigins?.[path] === null)
				throw new Error('creation-path-exists');
			return { localCardOrigins: { ...settings.localCardOrigins, [path]: null } };
		});
		let started = false;
		try {
			await check();
			if (this.app.vault.getAbstractFileByPath(path)) throw new Error('creation-path-exists');
			started = true;
			const file = await this.app.vault.create(path, content);
			await this.saveSettings((settings) => {
				if (this.app.vault.getFileByPath(file.path) !== file) throw new Error('creation-source-changed');
				return { localCardOrigins: { ...settings.localCardOrigins, [file.path]: file.stat.ctime } };
			});
			return file;
		} catch (error) {
			if (!started || !this.app.vault.getAbstractFileByPath(path)) await this.updateLocalOrigins(path);
			throw error;
		}
	}
	private async updateLocalOrigins(oldPath: string, newPath?: string) {
		const matches = (path: string) => path === oldPath || path.startsWith(oldPath + '/');
		if (!Object.keys(this.settings.localCardOrigins ?? {}).some(matches)) return;
		await this.saveSettings((settings) => {
			const localCardOrigins = { ...settings.localCardOrigins };
			for (const path of Object.keys(localCardOrigins).filter(matches)) {
				if (newPath) localCardOrigins[newPath + path.slice(oldPath.length)] = localCardOrigins[path];
				delete localCardOrigins[path];
			}
			return { localCardOrigins };
		});
	}
	private async updateCachedPaths(oldPath: string, newPath?: string): Promise<void> {
		await this.updateLocalOrigins(oldPath, newPath);
		let changed = false;
		for (const [key, entry] of this.issueKeyToFilePathCache) {
			const path = issueCachePath(entry);
			if (!path) continue;
			if (path !== oldPath && !path.startsWith(oldPath + '/')) continue;
			if (newPath !== undefined) {
				const replacement = newPath + path.slice(oldPath.length);
				const updated = typeof entry === 'string' ? replacement : { ...entry, path: replacement };
				this.issueKeyToFilePathCache.set(key, updated);
				this.settings.issueKeyToFilePathCache[key] = updated;
			} else {
				this.issueKeyToFilePathCache.delete(key);
				delete this.settings.issueKeyToFilePathCache[key];
			}
			changed = true;
		}
		if (changed) await this.saveSettings();
	}
}
