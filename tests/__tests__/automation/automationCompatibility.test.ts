import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestUrl } from 'obsidian';
import JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { AutomationStore } from '../../../src/automation/automationStore';
import { AutomationScheduler } from '../../../src/automation/scheduler';
import { PullService } from '../../../src/sync/pullService';
import { moveHarness } from '../kanban/moveFixtures';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { projectJiraNote } from '../../../src/tools/mapObsidianJiraFields';
import type { JiraIssue } from '../../../src/interfaces';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/settings/JiraSettingTab', () => ({ JiraSettingTab: class {} }));
vi.mock('../../../src/commands', () => ({}));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {}, JQLSearchModal: class {} }));
vi.mock('../../../src/postprocessing/livePreview', () => ({ createJiraSyncExtension: vi.fn() }));
vi.mock('../../../src/postprocessing/reading', () => ({ hideJiraPointersReading: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

describe('upgrade and opaque safety state', () => {
	it.each([undefined, null, { schemaVersion: 90, rules: [{ enabled: true }] }])(
		'loads/saves old or future automation unchanged without enabling work: %j',
		async (raw) => {
			const plugin = new JiraPlugin();
			const opaque = { schemaVersion: 90, entries: [{ privateMarker: 'preserve' }] };
			const disk = {
				...structuredClone(DEFAULT_SETTINGS),
				jiraAutomation: raw,
				pendingKanbanSync: opaque,
				pendingKanbanCreation: opaque,
				kanbanRefreshBaselines: opaque,
			};
			vi.spyOn(plugin, 'loadData').mockResolvedValue(disk);
			vi.spyOn(plugin, 'saveData').mockResolvedValue();
			await plugin.loadSettings();
			await plugin.saveSettings((settings) => ({
				collapsedSections: { ...settings.collapsedSections, automation: true },
			}));
			const saved = vi.mocked(plugin.saveData).mock.lastCall![0];
			expect(saved.jiraAutomation).toEqual(raw);
			for (const name of ['pendingKanbanSync', 'pendingKanbanCreation', 'kanbanRefreshBaselines'])
				expect(saved[name]).toEqual(opaque);
			const run = vi.fn();
			await new AutomationScheduler(new AutomationStore(plugin), run).evaluate();
			expect(run).not.toHaveBeenCalled();
			expect(requestUrl).not.toHaveBeenCalled();
		},
	);

	it.each(['pendingKanbanSync', 'pendingKanbanCreation', 'outdatedKanbanStatus'] as const)(
		'preserves unsupported %s and blocks GET and note writes',
		async (property) => {
			const h = moveHarness(),
				note = h.add('SAFE-1');
			const context = captureRequestContext(h.settings.connections, 'a');
			h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, note.ref.issueKey)] = {
				path: note.file.path,
				ctime: note.file.stat.ctime,
			};
			const opaque = { schemaVersion: 90, entries: [{ future: true }] };
			h.settings[property] = opaque;
			const before = await h.app.vault.read(note.file);
			const result = await new PullService(h.plugin).refresh(
				{
					file: note.file,
					path: note.file.path,
					fileCtime: note.file.stat.ctime,
					issueKey: note.ref.issueKey,
					context,
				},
				() => true,
			);
			expect(result.kind).toBe('skipped');
			expect(h.ledger).toEqual([]);
			expect(await h.app.vault.read(note.file)).toBe(before);
			expect(h.settings[property]).toEqual(opaque);
		},
	);

	it('treats an unknown baseline as no write authority and never replaces it', async () => {
		const h = moveHarness(),
			note = h.add('SAFE-1');
		const context = captureRequestContext(h.settings.connections, 'a');
		h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, note.ref.issueKey)] = {
			path: note.file.path,
			ctime: note.file.stat.ctime,
		};
		const fields = {
			status: { id: '1', name: 'To Do' },
			priority: { id: '3', name: 'Low' },
			updated: '2026-12-02T09:00:00Z',
		};
		h.remote.set(note.ref.issueKey, fields);
		await h.app.vault.process(
			note.file,
			(text) =>
				projectJiraNote(h.plugin, text, { key: note.ref.issueKey, fields } as unknown as JiraIssue, '2')
					.content,
		);
		const before = await h.app.vault.read(note.file);
		const opaque = { schemaVersion: 90, entries: [{ future: true }] };
		h.settings.kanbanRefreshBaselines = opaque;
		const target = {
			file: note.file,
			path: note.file.path,
			fileCtime: note.file.stat.ctime,
			issueKey: note.ref.issueKey,
			context,
		};
		const service = new PullService(h.plugin);
		expect((await service.refresh(target, () => true)).kind).toBe('current');
		fields.priority = { id: '1', name: 'High' };
		expect(await service.refresh(target, () => true)).toMatchObject({
			kind: 'skipped',
			reason: 'initial-pull-required',
		});
		expect(await h.app.vault.read(note.file)).toBe(before);
		expect(h.settings.kanbanRefreshBaselines).toEqual(opaque);
	});
});
