import { afterEach, describe, expect, it, vi } from 'vitest';
import { ButtonComponent, DropdownComponent, Setting } from 'obsidian';
import JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS, type JiraSettingsInterface } from '../../../src/settings/default';
import { ConnectionSettingsComponent } from '../../../src/settings/components/ConnectionSettingsComponent';
import { checkMigrateSettings, createConnectionId, isSupportedKanbanStore } from '../../../src/tools/migrateSettings';
import type { OutdatedStatusDiagnosticV1, PendingKanbanSyncV1 } from '../../../src/interfaces/kanban';
import { readLocalStageRegistry } from '../../../src/kanban/config/settingsState';
import { currentIssueContext, scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { mappingSettingsSnapshot, saveMappingRecord } from '../../../src/settings/mappings/mappingRecords';
import { kanbanMappingSignature } from '../../../src/tools/mappingContract';

vi.mock('../../../src/settings/JiraSettingTab', () => ({ JiraSettingTab: class {} }));
vi.mock('../../../src/commands', () => ({}));
vi.mock('../../../src/postprocessing/livePreview', () => ({ createJiraSyncExtension: vi.fn() }));
vi.mock('../../../src/postprocessing/reading', () => ({ hideJiraPointersReading: vi.fn() }));

const pending: PendingKanbanSyncV1 = {
	operationId: 'move-1',
	connectionId: 'stable-a',
	expectedBaseUrl: 'https://jira.example.invalid/context',
	expectedAccount: 'account-a',
	issueKey: 'BOARD-1',
	filePath: 'issues/one.md',
	fileCtime: 123,
	originBasePath: 'board.base',
	originViewName: 'Board',
	localProperty: 'status',
	jiraField: 'status',
	statusProperty: 'status',
	mappingSignature: 'mapping-1',
	reason: 'dispatching',
	createdAt: 456,
};
const diagnostic: OutdatedStatusDiagnosticV1 = {
	connectionId: pending.connectionId,
	expectedBaseUrl: pending.expectedBaseUrl,
	expectedAccount: pending.expectedAccount,
	issueKey: pending.issueKey,
	filePath: pending.filePath,
	fileCtime: pending.fileCtime,
	statusProperty: pending.statusProperty,
	mappingSignature: pending.mappingSignature,
	observedLocalStatus: 'To Do',
	observedJiraStatus: { id: '4', name: 'Done' },
	observedAt: 789,
};

function legacySettings() {
	const settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Record<string, unknown>;
	delete settings.pendingKanbanSync;
	delete settings.outdatedKanbanStatus;
	settings.connections = ['A', 'B'].map((name) => ({
		name,
		jiraUrl: `https://jira.example.invalid/${name}`,
		apiVersion: '3',
		authMethod: 'session',
		apiToken: `token-${name}`,
		password: `password-${name}`,
		sessionCookie: `cookie-${name}`,
		customOption: name,
	}));
	settings.currentConnectionIndex = 1;
	settings.issueKeyToFilePathCache = { 'BOARD-1': 'issues/one.md' };
	settings.unrelated = { retained: true };
	return settings;
}

function harness(data: unknown = legacySettings()) {
	let disk: unknown = JSON.parse(JSON.stringify(data));
	const plugin = new JiraPlugin();
	vi.spyOn(plugin, 'loadData').mockImplementation(async () => JSON.parse(JSON.stringify(disk)));
	const save = vi.spyOn(plugin, 'saveData').mockImplementation(async (settings: unknown) => {
		disk = JSON.parse(JSON.stringify(settings));
	});
	return { plugin, save, disk: () => disk as JiraSettingsInterface };
}

function deferred() {
	let resolve!: () => void;
	const promise = new Promise<void>((done) => (resolve = done));
	return { promise, resolve };
}

function element(): HTMLElement {
	const el = document.createElement('div');
	return Object.assign(el, {
		empty: () => el.replaceChildren(),
		addClass: (name: string) => el.classList.add(name),
		createDiv: () => el.appendChild(element()),
	});
}

function addConnectionAction(plugin: JiraPlugin): () => Promise<void> {
	let add!: () => Promise<void>;
	vi.spyOn(Setting.prototype, 'setName').mockImplementation(function () {
		Object.assign(this, { settingEl: element() });
		return this;
	});
	vi.spyOn(Setting.prototype, 'addDropdown').mockImplementationOnce(function (callback) {
		const dropdown = new DropdownComponent();
		Object.assign(dropdown.selectEl, { empty: () => dropdown.selectEl.replaceChildren() });
		callback(dropdown);
		return this;
	});
	vi.spyOn(Setting.prototype, 'addButton').mockImplementationOnce(function (callback) {
		const button = new ButtonComponent();
		Object.assign(button, { setTooltip: () => button });
		vi.spyOn(button, 'onClick').mockImplementation((handler) => {
			add = async () => {
				await handler();
			};
			return button;
		});
		callback(button);
		return this;
	});
	new ConnectionSettingsComponent({ app: plugin.app, plugin }).render(element());
	return () => add();
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('additive Kanban settings normalization', () => {
	it('reloads saved trusted mappings without evaluating samples or silently reverting builtin overrides', async () => {
		const { plugin, disk } = harness();
		plugin.register = vi.fn();
		await plugin.loadSettings();
		const records = [
			{ fieldName: 'summary', fromJira: 'issue.fields.customfield_demo.value', toJira: 'value' },
			{ fieldName: 'body_style', fromJira: 'issue.fields.summary', toJira: 'if (value) return value; return null;' },
			{ fieldName: 'text_literal', fromJira: '"windowEnd evaluation fetchedAt"', toJira: 'value' },
			{ fieldName: 'never_execute', fromJira: 'globalThis.__mappingReloadTrap=1; return 0;', toJira: 'value' },
		];
		for (const record of records)
			await saveMappingRecord(plugin, mappingSettingsSnapshot(plugin.settings.fieldMapping), null, record);
		const before = kanbanMappingSignature(plugin, records.map(row => row.fieldName), '3');
		const strings = JSON.stringify(disk().fieldMapping.fieldMappingsStrings);
		await plugin.loadSettings();
		const mappings = plugin.settings.fieldMapping.fieldMappings;
		for (const record of records) expect(mappings[record.fieldName]).toBeDefined();
		expect((globalThis as Record<string, unknown>).__mappingReloadTrap).toBeUndefined();
		expect(kanbanMappingSignature(plugin, records.map(row => row.fieldName), '3')).toBe(before);
		expect(JSON.stringify(disk().fieldMapping.fieldMappingsStrings)).toBe(strings);
		expect(mappings.summary.fromJira({ fields: { customfield_demo: { value: 'Custom' } } } as never, '3')).toBe('Custom');
		expect(mappings.body_style.toJira('Real note value', '3')).toBe('Real note value');
		expect(mappings.text_literal.fromJira({} as never, '3')).toBe('windowEnd evaluation fetchedAt');
	});
	it('adds only active defaults/ownership, never seeds cancelled migration backups, and preserves old opaque data on saves', async () => {
		const data = legacySettings();
		for (const key of ['kanbanDefaults', 'localStageProperties', 'kanbanViewBackups']) delete data[key];
		const normalized = checkMigrateSettings(data).result;
		expect(normalized.kanbanDefaults).toEqual({ schemaVersion: 1, presentation: {} });
		expect(normalized.localStageProperties).toEqual({ schemaVersion: 1, properties: {} });
		expect(normalized).not.toHaveProperty('kanbanViewBackups');
		const opaque = { schemaVersion: 99, properties: { secretShape: [1, 2] }, extension: 'preserve' };
		const x = harness({
			...normalized,
			kanbanDefaults: null,
			localStageProperties: opaque,
			kanbanViewBackups: { future: true },
		});
		await x.plugin.loadSettings();
		await x.plugin.saveSettings(() => ({ sessionCookieName: 'CUSTOM' }));
		expect(x.disk()).toMatchObject({
			kanbanDefaults: null,
			localStageProperties: opaque,
			kanbanViewBackups: { future: true },
			sessionCookieName: 'CUSTOM',
		});
		expect(readLocalStageRegistry(x.disk().localStageProperties, true).kind).toBe('unavailable');
	});
	it('adds unique IDs and independent empty stores without changing selection, secrets, cache or unrelated fields', () => {
		const input = legacySettings();
		const before = JSON.parse(JSON.stringify(input));
		const { result, changed } = checkMigrateSettings(input);
		expect(changed).toBe(true);
		expect(result.currentConnectionIndex).toBe(1);
		expect(result.connections).toHaveLength(2);
		const ids = result.connections.map((connection: { connectionId: string }) => connection.connectionId);
		expect(ids.every((id: string) => typeof id === 'string' && id.length > 0)).toBe(true);
		expect(new Set(ids).size).toBe(2);
		for (let index = 0; index < 2; index++)
			expect(result.connections[index]).toMatchObject(before.connections[index]);
		expect(result.issueKeyToFilePathCache).toEqual(before.issueKeyToFilePathCache);
		expect(result.unrelated).toEqual(before.unrelated);
		expect(result.pendingKanbanSync).toEqual({ schemaVersion: 1, entries: [] });
		expect(result.outdatedKanbanStatus).toEqual({ schemaVersion: 1, entries: [] });
		expect(input).toEqual(before);
		expect(checkMigrateSettings(result)).toEqual({ result, changed: false });
	});

	it('retains IDs across reload, rename and reorder and repairs duplicates without stealing an existing ID', async () => {
		const { plugin, disk } = harness();
		await plugin.loadSettings();
		const [a, b] = plugin.settings.connections;
		a.name = 'Renamed';
		plugin.settings.connections = [b, a];
		await plugin.saveSettings();
		await plugin.loadSettings();
		expect(plugin.settings.connections.map((connection) => connection.connectionId)).toEqual([
			b.connectionId,
			a.connectionId,
		]);
		expect(plugin.settings.currentConnectionIndex).toBe(1);
		expect(disk().connections[1].name).toBe('Renamed');
		const duplicate = checkMigrateSettings({
			...disk(),
			connections: [b, { ...a, connectionId: b.connectionId }, a],
		}).result;
		expect(duplicate.connections[0].connectionId).toBe(b.connectionId);
		expect(duplicate.connections[2].connectionId).toBe(a.connectionId);
		expect(
			new Set(duplicate.connections.map((connection: { connectionId: string }) => connection.connectionId)).size,
		).toBe(3);
	});

	it('uses randomUUID with collision checks and provides a unique fallback when unavailable', () => {
		const randomUUID = vi.fn().mockReturnValueOnce('reserved').mockReturnValueOnce('fresh');
		vi.stubGlobal('crypto', { randomUUID });
		expect(createConnectionId(new Set(['reserved']))).toBe('fresh');
		vi.stubGlobal('crypto', undefined);
		const ids = new Set<string>();
		for (let index = 0; index < 100; index++) ids.add(createConnectionId(ids));
		expect(ids.size).toBe(100);
	});

	it('preserves old single-connection auth and supplies IDs on a fresh install', async () => {
		const { plugin, disk } = harness({
			jiraUrl: 'https://jira.example.invalid',
			apiToken: 'old-token',
			password: 'old-password',
		});
		await plugin.loadSettings();
		expect(disk().connections[0]).toMatchObject({
			jiraUrl: 'https://jira.example.invalid',
			apiToken: 'old-token',
			password: 'old-password',
			connectionId: expect.any(String),
		});
		const fresh = harness(null);
		await fresh.plugin.loadSettings();
		const id = fresh.plugin.getCurrentConnection()?.connectionId;
		expect(id).toBeTruthy();
		await fresh.plugin.loadSettings();
		expect(fresh.plugin.getCurrentConnection()?.connectionId).toBe(id);
	});

	it('does not share default connection records or durable stores between fresh installations', async () => {
		const first = harness(null);
		const second = harness(null);
		await first.plugin.loadSettings();
		await second.plugin.loadSettings();
		expect(first.plugin.getCurrentConnection()!.connectionId).not.toBe(
			second.plugin.getCurrentConnection()!.connectionId,
		);
		first.plugin.settings.connections[0].name = 'Only first';
		if (isSupportedKanbanStore<PendingKanbanSyncV1>(first.plugin.settings.pendingKanbanSync))
			first.plugin.settings.pendingKanbanSync.entries.push(pending);
		if (isSupportedKanbanStore<OutdatedStatusDiagnosticV1>(first.plugin.settings.outdatedKanbanStatus))
			first.plugin.settings.outdatedKanbanStatus.entries.push(diagnostic);
		expect(second.plugin.settings.connections[0].name).toBe('Connection 1');
		expect(second.plugin.settings.pendingKanbanSync).toEqual({ schemaVersion: 1, entries: [] });
		expect(second.plugin.settings.outdatedKanbanStatus).toEqual({ schemaVersion: 1, entries: [] });
		expect(DEFAULT_SETTINGS.pendingKanbanSync).toEqual({ schemaVersion: 1, entries: [] });
		expect(DEFAULT_SETTINGS.outdatedKanbanStatus).toEqual({ schemaVersion: 1, entries: [] });
	});

	it('preserves both unsupported stores untouched and marks them unsupported across saves and reload', async () => {
		const pendingKanbanSync = { schemaVersion: 8, entries: { future: 'journal' }, extension: [1, 2] };
		const outdatedKanbanStatus = { schemaVersion: 9, entries: [{ future: 'diagnostic' }], extra: true };
		const { plugin, disk } = harness({ ...legacySettings(), pendingKanbanSync, outdatedKanbanStatus });
		await plugin.loadSettings();
		expect(isSupportedKanbanStore(plugin.settings.pendingKanbanSync)).toBe(false);
		expect(isSupportedKanbanStore(plugin.settings.outdatedKanbanStatus)).toBe(false);
		plugin.settings.connections[0].sessionCookie = 'renewed';
		await plugin.saveSettings();
		await plugin.loadSettings();
		expect(disk().pendingKanbanSync).toEqual(pendingKanbanSync);
		expect(disk().outdatedKanbanStatus).toEqual(outdatedKanbanStatus);
	});

	it('serializes saves with independent snapshots, preserves concurrent auth/config and both stores, and recovers after failure', async () => {
		const { plugin, save, disk } = harness();
		await plugin.loadSettings();
		save.mockClear();
		const gate = deferred();
		let firstSnapshot: unknown;
		save.mockImplementationOnce(async (settings: unknown) => {
			firstSnapshot = settings;
			await gate.promise;
			throw new Error('disk unavailable');
		});
		plugin.settings.pendingKanbanSync = { schemaVersion: 1, entries: [pending] };
		const first = plugin.saveSettings();
		const failed = expect(first).rejects.toThrow('disk unavailable');
		await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
		plugin.settings.outdatedKanbanStatus = { schemaVersion: 1, entries: [diagnostic] };
		plugin.settings.connections[1].sessionCookie = 'new-session';
		plugin.settings.global.templatePath = 'templates/new.md';
		const second = plugin.saveSettings();
		const third = plugin.setFilePathForIssueKey('BOARD-2', 'issues/two.md');
		await Promise.resolve();
		expect(save).toHaveBeenCalledTimes(1);
		expect((firstSnapshot as JiraSettingsInterface).connections[1].sessionCookie).toBe('cookie-B');
		gate.resolve();
		await failed;
		await Promise.all([second, third]);
		expect(save).toHaveBeenCalledTimes(3);
		expect(disk().pendingKanbanSync).toEqual({ schemaVersion: 1, entries: [pending] });
		expect(disk().outdatedKanbanStatus).toEqual({ schemaVersion: 1, entries: [diagnostic] });
		expect(disk().connections[1].sessionCookie).toBe('new-session');
		expect(disk().global.templatePath).toBe('templates/new.md');
		expect(disk().issueKeyToFilePathCache).toEqual({
			'BOARD-1': 'issues/one.md',
			[scopedIssueCacheKey(currentIssueContext(plugin), 'BOARD-2')]: 'issues/two.md',
		});
		expect(plugin.getFilePathForIssueKey('BOARD-2')).toBe('issues/two.md');
		await plugin.loadSettings();
		expect(plugin.settings.pendingKanbanSync).toEqual(disk().pendingKanbanSync);
		expect(plugin.settings.outdatedKanbanStatus).toEqual(disk().outdatedKanbanStatus);
	});
});

describe('live Add-connection identity', () => {
	it('serializes simultaneous additions and auth/store saves without colliding IDs or losing updates', async () => {
		const { plugin, save, disk } = harness();
		await plugin.loadSettings();
		const add = addConnectionAction(plugin);
		vi.stubGlobal('crypto', {
			randomUUID: vi
				.fn()
				.mockReturnValueOnce('new-id')
				.mockReturnValueOnce('new-id')
				.mockReturnValueOnce('second-id'),
		});
		const gate = deferred();
		const persist = save.getMockImplementation()!;
		save.mockImplementationOnce(async (settings: unknown) => {
			await gate.promise;
			await persist(settings);
		});
		const firstAdd = add();
		await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
		const secondAdd = add();
		plugin.settings.connections[0].sessionCookie = 'renewed-during-add';
		plugin.settings.pendingKanbanSync = { schemaVersion: 1, entries: [pending] };
		plugin.settings.outdatedKanbanStatus = { schemaVersion: 1, entries: [diagnostic] };
		const saveAuthAndStores = plugin.saveSettings();
		gate.resolve();
		await Promise.all([firstAdd, secondAdd, saveAuthAndStores]);
		expect(
			disk()
				.connections.map((connection) => connection.connectionId)
				.slice(-2),
		).toEqual(['new-id', 'second-id']);
		expect(plugin.getCurrentConnection()!.connectionId).toBe('second-id');
		expect(disk().connections[0].sessionCookie).toBe('renewed-during-add');
		expect(disk().pendingKanbanSync).toEqual({ schemaVersion: 1, entries: [pending] });
		expect(disk().outdatedKanbanStatus).toEqual({ schemaVersion: 1, entries: [diagnostic] });
	});

	it('persists before publication, supports immediate scoped references and retains them on reload/rename/reorder', async () => {
		const { plugin, save, disk } = harness();
		await plugin.loadSettings();
		const add = addConnectionAction(plugin);
		const gate = deferred();
		const persist = save.getMockImplementation()!;
		save.mockImplementationOnce(async (settings: unknown) => {
			await gate.promise;
			await persist(settings);
		});
		const originalConnections = [...plugin.settings.connections];
		const originalIndex = plugin.settings.currentConnectionIndex;
		const adding = add();
		await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
		expect(plugin.settings.connections).toEqual(originalConnections);
		expect(plugin.settings.currentConnectionIndex).toBe(originalIndex);
		gate.resolve();
		await adding;
		const connectionId = plugin.getCurrentConnection()!.connectionId;
		expect(connectionId).toBeTruthy();
		expect(disk().connections.at(-1)?.connectionId).toBe(connectionId);
		const binding = { path: 'issues/new.md', issueKey: 'BOARD-1', connectionId };
		expect(plugin.settings.connections.find((connection) => connection.connectionId === binding.connectionId)).toBe(
			plugin.getCurrentConnection(),
		);
		plugin.getCurrentConnection()!.name = 'Renamed new connection';
		plugin.settings.connections.reverse();
		await plugin.saveSettings();
		await plugin.loadSettings();
		expect(
			plugin.settings.connections.find((connection) => connection.connectionId === binding.connectionId)?.name,
		).toBe('Renamed new connection');
		plugin.settings.connections = plugin.settings.connections.filter(
			(connection) => connection.connectionId !== connectionId,
		);
		plugin.settings.currentConnectionIndex = 0;
		await plugin.saveSettings();
		await add();
		expect(plugin.getCurrentConnection()!.connectionId).not.toBe(connectionId);
	});

	it('does not publish a failed addition and keeps a later addition usable', async () => {
		const { plugin, save } = harness();
		await plugin.loadSettings();
		const add = addConnectionAction(plugin);
		const before = [...plugin.settings.connections];
		save.mockRejectedValueOnce(new Error('disk unavailable'));
		await expect(add()).rejects.toThrow('disk unavailable');
		expect(plugin.settings.connections).toEqual(before);
		expect(plugin.settings.currentConnectionIndex).toBe(1);
		await add();
		expect(plugin.settings.connections).toHaveLength(3);
		expect(plugin.getCurrentConnection()!.connectionId).toBeTruthy();
	});
});
