import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { fetchIssue } from '../../../src/api/issues';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { updateJiraToLocal, type PullCommitReceipt } from '../../../src/tools/mapObsidianJiraFields';
import { publishPullReceipt, pullBaselineKey } from '../../../src/sync/pullEvidence';
import { RefreshBaselines } from '../../../src/kanban/refreshBaselines';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
async function setup(fields: string[] = ['*all']) {
	const h = moveHarness(),
		note = h.add();
	const context = captureRequestContext(h.settings.connections, note.ref.connectionId);
	h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, note.ref.issueKey)] = {
		path: note.file.path,
		ctime: note.file.stat.ctime,
	};
	h.remote.set(note.ref.issueKey, {
		status: { id: '4', name: 'Done' },
		priority: { id: '1', name: 'High' },
		updated: '2026-12-01T10:00:00Z',
	});
	const issue = await fetchIssue(h.plugin, note.ref.issueKey, context, fields);
	let receipt: PullCommitReceipt | undefined;
	const write = async () => {
		await updateJiraToLocal(h.plugin, note.file, issue, undefined, undefined, context, 'ordinary', undefined, {
			receipt: (value) => {
				receipt = value;
			},
		});
		return receipt;
	};
	return { ...h, ...note, context, issue, write, receipt: () => receipt };
}
describe('operation-local evidence for ordinary multi-phase pulls', () => {
	it('seeds only a complete known commit with matching exact readback', async () => {
		const h = await setup();
		expect((await h.write())?.kind).toBe('verified');
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(true);
		expect(
			new RefreshBaselines(h.plugin).get(
				pullBaselineKey(h.context, h.file.path, h.file.stat.ctime, h.ref.issueKey),
			),
		).toBeDefined();
	});

	it('ordinary swallowed conversion failure remains unavailable even when the writer succeeds', async () => {
		const h = await setup();
		h.settings.fieldMapping.fieldMappings.priority = {
			fromJira: () => {
				throw new Error('converter');
			},
			toJira: () => null,
		};
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'debug').mockImplementation(() => {});
		expect(await h.write()).toMatchObject({ kind: 'unavailable', reason: 'mapping-incomplete' });
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(false);
		expect(h.settings.kanbanRefreshBaselines).toBeUndefined();
		vi.restoreAllMocks();
	});

	it('does not seed a partial-field response or an unproven manually supplied response', async () => {
		const h = await setup(['status']);
		expect((await h.write())?.kind).toBe('unavailable');
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(false);
	});

	it('detects an edit between frontmatter and section phases without changing ordinary semantics', async () => {
		const h = await setup();
		const phase = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			await phase(file, callback);
			await h.app.vault.process(file, (text) => text.replace('priority: High', 'priority: User'));
		});
		expect(await h.write()).toMatchObject({ kind: 'unavailable', reason: 'intervening-edit' });
		expect(await h.app.vault.read(h.file)).toContain('priority: User');
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(false);
	});

	it('detects a post-commit edit before readback instead of blessing the late snapshot', async () => {
		const h = await setup();
		const process = h.app.vault.process.bind(h.app.vault);
		let calls = 0;
		vi.spyOn(h.app.vault, 'process').mockImplementation(async (file, callback) => {
			const result = await process(file, callback);
			if (++calls === 2) await process(file, (text) => text + '\nUser work\n');
			return result;
		});
		expect((await h.write())?.kind).toBe('unavailable');
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(false);
	});

	it('rejects a once-verified receipt after content, mapping or context changes', async () => {
		const h = await setup();
		await h.write();
		h.settings.fetchIssue.expand = ['changed'];
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(false);
		h.settings.fetchIssue.expand = [];
		await h.app.vault.process(h.file, (text) => text + '\nUser work\n');
		expect(await publishPullReceipt(h.plugin, h.receipt())).toBe(false);
		expect(h.settings.kanbanRefreshBaselines).toBeUndefined();
	});
});
