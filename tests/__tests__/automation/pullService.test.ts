import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Notice, requestUrl } from 'obsidian';
import { moveHarness } from '../kanban/moveFixtures';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { automaticNoteIssueResolution, scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { projectJiraNote } from '../../../src/tools/mapObsidianJiraFields';
import { PullService } from '../../../src/sync/pullService';
import { RefreshBaselines } from '../../../src/kanban/refreshBaselines';
import { pullBaselineKey } from '../../../src/sync/pullEvidence';
import type { JiraIssue } from '../../../src/interfaces';
import { withIssueImport } from '../../../src/file_operations/issueImportCoordinator';

vi.mock('obsidian', async (original) => ({
	...(await original<typeof import('obsidian')>()),
	requestUrl: vi.fn(),
	Notice: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());
async function setup() {
	const h = moveHarness(),
		note = h.add();
	const context = captureRequestContext(h.settings.connections, note.ref.connectionId);
	h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, note.ref.issueKey)] = {
		path: note.file.path,
		ctime: note.file.stat.ctime,
	};
	const fields = {
		status: { id: '1', name: 'To Do' },
		priority: { id: '3', name: 'Low' },
		updated: '2026-12-01T10:00:00Z',
	};
	const issue = { key: note.ref.issueKey, fields } as unknown as JiraIssue;
	const content = projectJiraNote(h.plugin, await h.app.vault.read(note.file), issue, '2').content;
	await h.app.vault.process(note.file, () => content);
	h.remote.set(note.ref.issueKey, fields);
	const target = {
		file: note.file,
		path: note.file.path,
		fileCtime: note.file.stat.ctime,
		issueKey: note.ref.issueKey,
		context,
	};
	const service = new PullService(h.plugin);
	const key = pullBaselineKey(context, target.path, target.fileCtime, target.issueKey);
	return { ...h, ...note, target, key, service, content };
}
describe('conservative board-independent background pull', () => {
	it('skips a busy manual/import operation instead of nesting a lock or dispatching GET', async () => {
		const h = await setup();
		await withIssueImport(h.plugin, h.target.context, h.ref.issueKey, async () => {
			expect(await h.service.refresh(h.target, () => true)).toMatchObject({
				kind: 'skipped',
				reason: 'issue-busy',
			});
		});
		expect(h.ledger).toEqual([]);
	});
	it.each([true, false])('validates numeric-self GET identity before bootstrap: matching=%s', async (matching) => {
		const h = await setup();
		vi.mocked(requestUrl).mockResolvedValueOnce({
			status: 200,
			text: '',
			json: {
				key: h.ref.issueKey,
				id: matching ? '108205' : '999',
				self: h.target.context.expectedBaseUrl + '/rest/api/2/issue/108205',
				fields: h.remote.get(h.ref.issueKey),
			},
		} as never);
		const result = await h.service.refresh(h.target, () => true);
		expect(result.kind).toBe(matching ? 'current' : 'failed');
		expect(await h.app.vault.read(h.file)).toBe(h.content);
		expect(!!new RefreshBaselines(h.plugin).get(h.key)).toBe(matching);
	});
	it('resolves stamped numeric REST self without losing account or conflicting-self guards', async () => {
		const h = await setup();
		const fm = { key: h.ref.issueKey, self: h.target.context.expectedBaseUrl + '/rest/api/2/issue/108205' };
		expect(automaticNoteIssueResolution(h.plugin, h.file, fm)).toMatchObject({
			kind: 'resolved',
			context: { connectionId: h.target.context.connectionId },
		});
		expect(
			automaticNoteIssueResolution(h.plugin, h.file, {
				...fm,
				self: 'https://other.invalid/rest/api/2/issue/108205',
				link: h.target.context.expectedBaseUrl + '/browse/' + h.ref.issueKey,
			}).kind,
		).toBe('blocked');
	});
	it('skips before GET if a strong content digest is unavailable', async () => {
		const h = await setup();
		const digest = vi.spyOn(globalThis.crypto.subtle, 'digest').mockRejectedValue(new Error('unavailable'));
		try {
			expect(await h.service.refresh(h.target, () => true)).toMatchObject({
				kind: 'skipped',
				reason: 'safe-hash-unavailable',
			});
			expect(h.ledger).toEqual([]);
		} finally {
			digest.mockRestore();
		}
	});

	it('does not pull any open source editor, but permits a reading-only tab', async () => {
		const h = await setup();
		(h.app.workspace as any).getLeavesOfType = () => [{ view: { file: h.file, getMode: () => 'source' } }];
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({
			kind: 'skipped',
			reason: 'note-being-edited',
		});
		expect(h.ledger).toEqual([]);
		(h.app.workspace as any).getLeavesOfType = () => [{ view: { file: h.file, getMode: () => 'preview' } }];
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({ kind: 'current' });
	});

	it('skips ambiguous or aliased ordinary key/status roles without guessing a board contract', async () => {
		const h = await setup();
		await h.app.vault.process(h.file, (text) => text.replace('status: To Do', 'status: To Do\nstage: To Do'));
		h.settings.fieldMapping.fieldMappings.stage = {
			fromJira: () => 'To Do',
			toJira: () => null,
			jiraFieldName: 'status',
		};
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({
			kind: 'skipped',
			reason: 'pull-role-unavailable',
		});
		expect(h.ledger).toEqual([]);
	});
	it('never writes during bootstrap even if a converter changes its answer between projections', async () => {
		const h = await setup();
		let calls = 0;
		h.settings.fieldMapping.fieldMappings.priority = {
			fromJira: () => (++calls === 1 ? 'Low' : 'High'),
			toJira: () => null,
		};
		const process = vi.spyOn(h.app.vault, 'process');
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({
			kind: 'skipped',
			reason: 'initial-pull-required',
		});
		expect(process).not.toHaveBeenCalled();
		expect(await h.app.vault.read(h.file)).toBe(h.content);
	});
	it('bootstraps only an equal strict projection without note write, focus or Notice', async () => {
		const h = await setup(),
			process = vi.spyOn(h.app.vault, 'process');
		const notices = vi.mocked(Notice).mock.calls.length;
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({ kind: 'current' });
		expect(process).not.toHaveBeenCalled();
		expect(vi.mocked(Notice).mock.calls.length).toBe(notices);
		expect(new RefreshBaselines(h.plugin).get(h.key)).toBeDefined();
		expect(h.ledger).toHaveLength(1);
	});

	it('uses verified baseline for an atomic remote update and skips identical writes', async () => {
		const h = await setup();
		await h.service.refresh(h.target, () => true);
		h.remote.get(h.ref.issueKey)!.priority = { id: '1', name: 'High' };
		const process = vi.spyOn(h.app.vault, 'process');
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({ kind: 'updated' });
		expect(await h.app.vault.read(h.file)).toContain('priority: High');
		expect(process).toHaveBeenCalledTimes(1);
		process.mockClear();
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({ kind: 'current' });
		expect(process).not.toHaveBeenCalled();
	});

	it('does not perform an initial differing pull without verified evidence', async () => {
		const h = await setup();
		h.remote.get(h.ref.issueKey)!.priority = { id: '1', name: 'High' };
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({
			kind: 'skipped',
			reason: 'initial-pull-required',
		});
		expect(await h.app.vault.read(h.file)).toBe(h.content);
		expect(new RefreshBaselines(h.plugin).get(h.key)).toBeUndefined();
	});

	it('does not GET or overwrite a locally modified note', async () => {
		const h = await setup();
		await h.service.refresh(h.target, () => true);
		h.ledger.length = 0;
		await h.app.vault.process(h.file, (text) => text + '\nUser work\n');
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({
			kind: 'skipped',
			reason: 'locally-modified',
		});
		expect(h.ledger).toEqual([]);
	});

	it.each(['content', 'mapping', 'account', 'cancel', 'stamp', 'editor'] as const)(
		'refuses changed %s during GET',
		async (kind) => {
			const h = await setup();
			await h.service.refresh(h.target, () => true);
			h.remote.get(h.ref.issueKey)!.priority = { id: '1', name: 'High' };
			let active = true;
			h.delay(async () => {
				if (kind === 'content') await h.app.vault.process(h.file, (text) => text + '\nUser\n');
				if (kind === 'mapping') h.settings.fetchIssue.expand = ['changed'];
				if (kind === 'account') h.settings.connections[0].username = 'changed';
				if (kind === 'cancel') active = false;
				if (kind === 'stamp') h.settings.issueKeyToFilePathCache = {};
				if (kind === 'editor')
					(h.app.workspace as any).getLeavesOfType = () => [
						{ view: { file: h.file, getMode: () => 'source' } },
					];
			});
			expect((await h.service.refresh(h.target, () => active)).kind).not.toBe('updated');
			expect(await h.app.vault.read(h.file)).toContain('priority: Low');
		},
	);

	it('blocks active editors, pending/opaque journals and key-only single-account fallback before GET', async () => {
		const h = await setup();
		h.settings.issueKeyToFilePathCache = {};
		h.settings.connections = [h.settings.connections[0]];
		expect((await h.service.refresh(h.target, () => true)).kind).toBe('skipped');
		expect(h.ledger).toEqual([]);
		h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(h.target.context, h.ref.issueKey)] = {
			path: h.file.path,
			ctime: h.file.stat.ctime,
		};
		h.settings.pendingKanbanCreation = { schemaVersion: 999, entries: [] };
		expect((await h.service.refresh(h.target, () => true)).kind).toBe('skipped');
		expect(h.ledger).toEqual([]);
	});

	it('fails the whole strict projection on converter failure and never seeds evidence', async () => {
		const h = await setup();
		h.settings.fieldMapping.fieldMappings.priority = {
			fromJira: () => {
				throw new Error('private');
			},
			toJira: () => null,
		};
		expect(await h.service.refresh(h.target, () => true)).toMatchObject({
			kind: 'failed',
			reason: 'mapping-failed',
		});
		expect(await h.app.vault.read(h.file)).toBe(h.content);
		expect(new RefreshBaselines(h.plugin).get(h.key)).toBeUndefined();
	});
});
