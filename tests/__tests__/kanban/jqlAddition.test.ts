import { describe, expect, it, vi } from 'vitest';
import { runJqlAddition } from '../../../src/sync/jqlAddition';
import { fetchIssuesByJQL } from '../../../src/api/issues';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { moveHarness } from './moveFixtures';

vi.mock('../../../src/api/issues', () => ({ fetchIssuesByJQL: vi.fn() }));
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));

describe('optional scoped JQL additions', () => {
	it('uses the captured account and deduplicates query overlap without changing active account', async () => {
		const h = moveHarness(),
			context = captureRequestContext(h.settings.connections, 'b');
		const source = { context, jql: 'key = TEST-1' };
		vi.mocked(fetchIssuesByJQL).mockResolvedValue([{ key: 'TEST-1', fields: {} }] as never);
		const imported = vi.fn(async () => ({ kind: 'blocked' as const, reason: 'fixture' })),
			report = vi.fn();
		await runJqlAddition(h.plugin, [source, source], () => true, imported, report);
		expect(fetchIssuesByJQL).toHaveBeenLastCalledWith(
			h.plugin,
			source.jql,
			1001,
			['key'],
			context,
			expect.any(Function),
		);
		expect(imported).toHaveBeenCalledTimes(1);
		expect(imported).toHaveBeenCalledWith('b', 'TEST-1', expect.any(Function));
		expect(report).toHaveBeenCalledTimes(1);
		expect(h.settings.currentConnectionIndex).toBe(0);
	});
	it('rejects a stale captured account before search or import', async () => {
		const h = moveHarness(),
			context = captureRequestContext(h.settings.connections, 'a');
		h.settings.connections[0].jiraUrl = 'https://changed.example';
		const imported = vi.fn(),
			report = vi.fn();
		await expect(
			runJqlAddition(h.plugin, [{ context, jql: 'key = TEST-1' }], () => true, imported, report),
		).rejects.toThrow();
		expect(imported).not.toHaveBeenCalled();
	});
	it('does no import or reporting when closed while search is pending', async () => {
		const h = moveHarness(),
			context = captureRequestContext(h.settings.connections, 'a');
		let resolve!: (value: never) => void,
			active = true;
		vi.mocked(fetchIssuesByJQL).mockImplementationOnce(
			() =>
				new Promise((done) => {
					resolve = done;
				}),
		);
		const imported = vi.fn(),
			report = vi.fn();
		const running = runJqlAddition(h.plugin, [{ context, jql: 'key = TEST-1' }], () => active, imported, report);
		active = false;
		resolve([{ key: 'TEST-1', fields: {} }] as never);
		await expect(running).rejects.toThrow('jql-addition-cancelled');
		expect(imported).not.toHaveBeenCalled();
		expect(report).not.toHaveBeenCalled();
	});
	it('does not silently import a truncated oversized search', async () => {
		const h = moveHarness(),
			context = captureRequestContext(h.settings.connections, 'a');
		vi.mocked(fetchIssuesByJQL).mockResolvedValueOnce(
			Array.from({ length: 1001 }, (_, i) => ({ key: `TEST-${i}`, fields: {} })) as never,
		);
		const imported = vi.fn();
		await expect(
			runJqlAddition(h.plugin, [{ context, jql: 'project = TEST' }], () => true, imported, vi.fn()),
		).rejects.toThrow('jql-addition-too-many');
		expect(imported).not.toHaveBeenCalled();
	});
	it('no opt-in sources means no network or import work', async () => {
		const h = moveHarness(),
			imported = vi.fn();
		const before = vi.mocked(fetchIssuesByJQL).mock.calls.length;
		await runJqlAddition(h.plugin, [], () => true, imported, vi.fn());
		expect(fetchIssuesByJQL).toHaveBeenCalledTimes(before);
		expect(imported).not.toHaveBeenCalled();
	});
});
