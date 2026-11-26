import { afterEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';
import { KanbanRuntime } from '../../../src/kanban/kanbanRuntime';
import { captureKanbanNote, writeKanbanProperties } from '../../../src/file_operations/kanbanMove';
import { moveHarness, request } from './moveFixtures';
import { fetchAndOpenIssue } from '../../../src/commands/getIssue';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const disposers: Array<() => void> = [];
afterEach(() => {
	disposers.splice(0).forEach((dispose) => dispose());
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function setup() {
	vi.useFakeTimers();
	const h = moveHarness();
	disposers.push(h.dispose);
	const source = h.add('BOARD-1', 'a', 'issues/one.md');
	const document = {
		filters: { and: ['file.inFolder("issues")', 'file.ext == "md"'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Board',
				jiraKanban: JSON.stringify(source.source.config),
				groupBy: { property: 'note.status' },
			},
		],
	};
	const base = h.app.vault.seedFile('board.base', stringify(document));
	const runtime = new KanbanRuntime(h.plugin);
	await runtime.registerLifecycle();
	const saveDocument = async () => {
		document.views[0].jiraKanban = JSON.stringify(source.source.config);
		await h.app.vault.process(base, () => stringify(document));
		await vi.advanceTimersByTimeAsync(1);
	};
	return { h, source, runtime, document, saveDocument };
}

describe('closed supported source and fresh exact-note evidence', () => {
	it('retains pending while another source candidate has no cache, then recovers on the first indexed refresh', async () => {
		const x = await setup();
		const provider = { name: 'Board', config: () => x.source.source.config, source: () => x.source.source };
		const unregister = x.runtime.registerView(provider);
		x.h.fault({ lost: true });
		expect(
			await x.runtime.run(provider, x.source.ref, (service) => service.move(request(x.source.ref))),
		).toMatchObject({ kind: 'pending-sync' });
		unregister();
		x.h.fault({});
		const other = x.h.app.vault.seedFile('issues/unindexed.md', 'An ordinary note without frontmatter.');
		const readCache = vi.mocked(x.h.app.metadataCache.getFileCache).getMockImplementation()!;
		let indexed = false;
		vi.mocked(x.h.app.metadataCache.getFileCache).mockImplementation((file) => {
			if (file === x.source.file) return null; // Exact-target persisted evidence remains sufficient.
			if (file === other) return indexed ? {} : null;
			return readCache(file);
		});
		const before = await x.h.app.vault.read(x.source.file);
		expect(await x.runtime.service.refreshPending('scheduled')).toMatchObject([{ kind: 'still-pending' }]);
		expect(x.runtime.store.pending()).toHaveLength(1);
		expect(x.h.app.fileManager.writes).toHaveLength(0);
		expect(await x.h.app.vault.read(x.source.file)).toBe(before);
		expect(x.runtime.resolveSource(x.source.ref, x.source.source, { key: 'BOARD-1' })).toBeNull();
		indexed = true; // A known cache with no frontmatter proves this candidate has no Jira key.
		expect(x.runtime.resolveSource(x.source.ref, x.source.source, { key: 'BOARD-1' })?.scopedIssueCount).toBe(1);
		expect(await x.runtime.service.refreshPending('scheduled')).toMatchObject([{ kind: 'reconciled' }]);
		expect(x.runtime.store.pending()).toEqual([]);
		expect(await x.h.app.vault.read(x.source.file)).toContain('status: Done');
	});

	it('does not require metadata for notes outside the current source', async () => {
		const x = await setup();
		const outside = x.h.app.vault.seedFile('elsewhere/unindexed.md', 'Not a source candidate.');
		const readCache = vi.mocked(x.h.app.metadataCache.getFileCache).getMockImplementation()!;
		vi.mocked(x.h.app.metadataCache.getFileCache).mockImplementation((file) =>
			file === outside || file === x.source.file ? null : readCache(file),
		);
		const capture = await captureKanbanNote(x.h.plugin, x.runtime, x.source.ref, 'note.status', x.source.source);
		await writeKanbanProperties(x.h.plugin, x.runtime, capture, { status: 'Done' });
		expect(await x.h.app.vault.read(x.source.file)).toContain('status: Done');
	});

	it.each(['replace', 'ctime'] as const)(
		'rejects %s during the persisted initial capture read before resolving source',
		async (change) => {
			const x = await setup();
			const read = x.h.app.vault.read.bind(x.h.app.vault);
			vi.spyOn(x.h.app.vault, 'read').mockImplementationOnce(async (file) => {
				const content = await read(file);
				if (change === 'replace') x.h.app.vault.seedFile(file.path, content, file.stat.ctime);
				else file.stat.ctime++;
				return content;
			});
			const boundary = vi.spyOn(x.runtime, 'resolveSource');
			await expect(captureKanbanNote(x.h.plugin, x.runtime, x.source.ref, 'note.status')).rejects.toThrow(
				'note-missing-or-reused',
			);
			expect(boundary).not.toHaveBeenCalled();
			expect(x.h.app.fileManager.writes).toHaveLength(0);
		},
	);
	it('clears a stale diagnostic through real normal sync while its closed source target metadata is invalidated', async () => {
		const x = await setup();
		const provider = { name: 'Board', config: () => x.source.source.config, source: () => x.source.source };
		const unregister = x.runtime.registerView(provider);
		x.h.remote.set(x.source.ref.issueKey, { status: { id: '2', name: 'In Progress' } });
		x.h.fault({ reject: true });
		expect(
			await x.runtime.run(provider, x.source.ref, (service) => service.move(request(x.source.ref))),
		).toMatchObject({ kind: 'rejected' });
		unregister();
		x.h.fault({});
		expect(x.runtime.store.outdated()).toHaveLength(1);
		const readCache = vi.mocked(x.h.app.metadataCache.getFileCache).getMockImplementation()!;
		let invalidated = false;
		vi.mocked(x.h.app.metadataCache.getFileCache).mockImplementation((file) =>
			invalidated && file === x.source.file ? null : readCache(file),
		);
		const write = vi.mocked(x.h.app.fileManager.processFrontMatter).getMockImplementation()!;
		vi.mocked(x.h.app.fileManager.processFrontMatter).mockImplementation(async (file, fn) => {
			await write(file, fn);
			invalidated = true;
			x.h.settings.currentConnectionIndex = 1;
		});
		const boundary = vi.spyOn(x.runtime, 'resolveSource');
		const offset = x.h.ledger.length;
		await fetchAndOpenIssue(x.h.plugin, x.source.file, x.source.ref.issueKey);
		expect(invalidated).toBe(true);
		expect(await x.h.app.vault.read(x.source.file)).toContain('status: In Progress');
		expect(x.runtime.store.outdated()).toEqual([]);
		expect(x.h.ledger.slice(offset).every((row) => row.method.toUpperCase() === 'GET')).toBe(true);
		expect(boundary.mock.calls.some(([, , fm]) => fm?.key === 'BOARD-1' && fm.status === 'In Progress')).toBe(true);
		// Fresh exact-file evidence is scoped to that call; metadata remains unavailable afterwards.
		expect(x.runtime.resolveSource(x.source.ref)).toBeNull();
	});
	it.each([
		{ or: ['file.inFolder("issues")', 'status == "To Do"'] },
		{ and: ['file.inFolder("elsewhere")', 'status == "To Do"'] },
		{ or: ['file.ext == "md"', { and: ['file.inFolder("issues")', 'formula.matches'] }] },
		{ and: ['file.ext == "md"', { or: ['file.inFolder("issues")', 'status == "To Do"'] }] },
	])('refuses unsupported branches anywhere in a closed source: %j', async (filter) => {
		const x = await setup();
		const capture = await captureKanbanNote(x.h.plugin, x.runtime, x.source.ref, 'note.status', x.source.source);
		// Put the unknown expression in the view filter as well as the Base filter to exercise both guards.
		for (const location of ['base', 'view'] as const) {
			Object.assign(x.document, { filters: location === 'base' ? filter : undefined });
			Object.assign(x.document.views[0], { filters: location === 'view' ? filter : undefined });
			await x.saveDocument();
			expect(x.runtime.resolveSource(x.source.ref, x.source.source, { key: 'BOARD-1' })).toBeNull();
			await expect(writeKanbanProperties(x.h.plugin, x.runtime, capture, { status: 'Done' })).rejects.toThrow(
				'source-membership-changed',
			);
		}
		expect(x.h.app.fileManager.writes).toHaveLength(0);
		expect(x.h.ledger).toEqual([]);
	});

	it('completes GET-only recovery when its own host write invalidates target metadata', async () => {
		const x = await setup();
		const provider = { name: 'Board', config: () => x.source.source.config, source: () => x.source.source };
		const unregister = x.runtime.registerView(provider);
		x.h.fault({ lost: true });
		expect(
			await x.runtime.run(provider, x.source.ref, (service) => service.move(request(x.source.ref))),
		).toMatchObject({
			kind: 'pending-sync',
		});
		unregister();
		x.h.fault({});
		const readCache = vi.mocked(x.h.app.metadataCache.getFileCache).getMockImplementation()!;
		let invalidated = false;
		vi.mocked(x.h.app.metadataCache.getFileCache).mockImplementation((file) =>
			invalidated && file === x.source.file ? null : readCache(file),
		);
		const write = vi.mocked(x.h.app.fileManager.processFrontMatter).getMockImplementation()!;
		vi.mocked(x.h.app.fileManager.processFrontMatter).mockImplementation(async (file, fn) => {
			await write(file, fn);
			invalidated = true;
		});
		const boundary = vi.spyOn(x.runtime, 'resolveSource');
		const mutations = x.h.ledger.filter((call) => call.method.toUpperCase() !== 'GET').length;
		expect(await x.runtime.service.refreshPending('scheduled')).toMatchObject([{ kind: 'reconciled' }]);
		expect(invalidated).toBe(true);
		expect(x.runtime.store.pending()).toEqual([]);
		expect(await x.h.app.vault.read(x.source.file)).toContain('status: Done');
		expect(boundary.mock.calls.some(([, , fm]) => fm?.key === 'BOARD-1' && fm.status === 'Done')).toBe(true);
		expect(x.h.ledger.filter((call) => call.method.toUpperCase() !== 'GET')).toHaveLength(mutations);
		// No permanent membership fallback: without fresh evidence the unavailable cache remains guarded.
		expect(x.runtime.resolveSource(x.source.ref, x.source.source)).toBeNull();
	});

	it.each([
		'key',
		'delete',
		'replace',
		'ctime',
		'rebind',
		'provenance',
		'duplicate',
		'excluded',
		'unsupported',
		'limit',
		'mapping',
	] as const)('retains the %s guard while exact-target metadata is unavailable', async (kind) => {
		const x = await setup();
		const capture = await captureKanbanNote(x.h.plugin, x.runtime, x.source.ref, 'note.status', x.source.source);
		const readCache = vi.mocked(x.h.app.metadataCache.getFileCache).getMockImplementation()!;
		vi.mocked(x.h.app.metadataCache.getFileCache).mockImplementation((file) =>
			file === x.source.file ? null : readCache(file),
		);
		if (kind === 'key') await x.h.app.vault.process(x.source.file, (text) => text.replace('BOARD-1', 'OTHER-1'));
		if (kind === 'delete') await x.h.app.vault.delete(x.source.file);
		if (kind === 'replace')
			x.h.app.vault.seedFile(x.source.file.path, await x.h.app.vault.read(x.source.file), 101);
		if (kind === 'ctime') x.source.file.stat.ctime++;
		if (kind === 'rebind') x.source.source.config.connectionBindings[0].connectionId = 'b';
		if (kind === 'provenance') {
			x.source.source.config.connectionBindings = [];
			await x.h.app.vault.process(x.source.file, (text) =>
				text.replace('keep: intact', 'self: https://else.invalid/rest/api/2/issue/BOARD-1'),
			);
		}
		if (kind === 'duplicate') {
			const duplicate = x.h.add('BOARD-1', 'a', 'issues/duplicate.md');
			x.source.source.config.connectionBindings.push(...duplicate.source.config.connectionBindings);
		}
		if (kind === 'excluded') x.document.filters.and = ['file.inFolder("elsewhere")'];
		if (kind === 'unsupported') x.document.filters.and = ['status == "To Do"'];
		if (kind === 'limit') Object.assign(x.document.views[0], { limit: 1 });
		if (kind === 'mapping')
			x.h.settings.fieldMapping.fieldMappings.status = { toJira: () => null, fromJira: () => 'changed' };
		await x.saveDocument();
		await expect(writeKanbanProperties(x.h.plugin, x.runtime, capture, { status: 'Done' })).rejects.toThrow();
		expect(x.h.app.fileManager.writes).toHaveLength(0);
		expect(x.h.ledger).toEqual([]);
	});
});
