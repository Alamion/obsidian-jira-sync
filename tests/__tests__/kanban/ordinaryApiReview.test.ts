import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestUrl } from 'obsidian';
import { fetchIssuesByJQL, addWorkLog } from '../../../src/api/issues';
import { baseRequest } from '../../../src/api/base';
import { moveHarness } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const issue = (key: string) => ({ key, fields: { summary: key } });
const reply = (json: unknown, status = 200) =>
	({ status, json, text: 'PRIVATE SERVER ECHO' }) as Awaited<ReturnType<typeof requestUrl>>;
beforeEach(() => {
	vi.mocked(requestUrl).mockReset();
});

describe('production ordinary Jira API review regressions', () => {
	it('Cloud follows all tokens without approximate-count and retains captured routing', async () => {
		const h = moveHarness(),
			calls: string[] = [];
		h.settings.connections[0].apiVersion = '3';
		vi.mocked(requestUrl).mockImplementation(async (p) => {
			calls.push(p.url);
			h.settings.currentConnectionIndex = 1;
			const body = JSON.parse(p.body!);
			return reply(
				body.nextPageToken
					? { issues: [issue('T-2')], isLast: true }
					: { issues: [issue('T-1')], nextPageToken: 'next' },
			);
		});
		expect((await fetchIssuesByJQL(h.plugin, 'project = T')).map((i) => i.key)).toEqual(['T-1', 'T-2']);
		expect(calls).toHaveLength(2);
		expect(calls.every((url) => url.endsWith('/rest/api/3/search/jql'))).toBe(true);
	});
	it('rejects repeated tokens and duplicate results instead of looping or returning false completeness', async () => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = '3';
		vi.mocked(requestUrl)
			.mockResolvedValueOnce(reply({ issues: [issue('T-1')], nextPageToken: 'next' }))
			.mockResolvedValueOnce(reply({ issues: [issue('T-2')], nextPageToken: 'next' }));
		await expect(fetchIssuesByJQL(h.plugin, 'x')).rejects.toThrow('invalid-search-pagination');
		expect(requestUrl).toHaveBeenCalledTimes(2);
	});
	it('respects a caller limit and permits zero without requests', async () => {
		const h = moveHarness();
		expect(await fetchIssuesByJQL(h.plugin, 'x', 0)).toEqual([]);
		vi.mocked(requestUrl).mockResolvedValueOnce(reply({ issues: [issue('T-1')], nextPageToken: 'more' }));
		expect(await fetchIssuesByJQL(h.plugin, 'x', 1)).toHaveLength(1);
		expect(requestUrl).toHaveBeenCalledTimes(1);
	});
	it('Server rejects an empty page below total instead of repeatedly requesting the same offset', async () => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = '2';
		vi.mocked(requestUrl)
			.mockResolvedValueOnce(reply({ issues: [issue('T-1')], startAt: 0, total: 3 }))
			.mockResolvedValueOnce(reply({ issues: [], startAt: 1, total: 3 }));
		await expect(fetchIssuesByJQL(h.plugin, 'x')).rejects.toThrow('search-pagination-no-progress');
		expect(requestUrl).toHaveBeenCalledTimes(2);
	});
	it('Server uses current total and accepts a legitimate shrinking result set', async () => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = '2';
		vi.mocked(requestUrl)
			.mockResolvedValueOnce(reply({ issues: [issue('T-1')], startAt: 0, total: 3 }))
			.mockResolvedValueOnce(reply({ issues: [], startAt: 1, total: 1 }));
		expect(await fetchIssuesByJQL(h.plugin, 'x')).toHaveLength(1);
	});
	it('Server accepts a key-only page that omits the fields property', async () => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = '2';
		vi.mocked(requestUrl).mockResolvedValueOnce(
			reply({
				issues: [
					{ id: '1', key: 'T-1', self: 'https://jira.invalid/context/rest/api/2/issue/1' },
					{ id: '2', key: 'T-2', self: 'https://jira.invalid/context/rest/api/2/issue/2' },
				],
				startAt: 0,
				total: 2,
			}),
		);
		const issues = await fetchIssuesByJQL(h.plugin, 'x', 10, ['key']);
		expect(issues.map((entry) => entry.key)).toEqual(['T-1', 'T-2']);
		expect(issues.every((entry) => entry.fields !== null && typeof entry.fields === 'object')).toBe(true);
		expect(JSON.parse(vi.mocked(requestUrl).mock.calls[0][0].body!)).toMatchObject({
			fields: ['key'],
			maxResults: 10,
			startAt: 0,
		});
	});
	it('Server still rejects a page that omits requested real fields', async () => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = '2';
		vi.mocked(requestUrl).mockResolvedValueOnce(
			reply({ issues: [{ id: '1', key: 'T-1' }], startAt: 0, total: 1 }),
		);
		await expect(fetchIssuesByJQL(h.plugin, 'x', 10, ['summary'])).rejects.toThrow('invalid-search-page');
	});
	it('stops if the captured connection is edited between pages, without borrowing another account', async () => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = '3';
		vi.mocked(requestUrl).mockImplementationOnce(async () => {
			h.settings.connections[0].apiToken = 'replaced';
			return reply({ issues: [issue('T-1')], nextPageToken: 'more' });
		});
		await expect(fetchIssuesByJQL(h.plugin, 'x')).rejects.toThrow('connection-changed');
		expect(requestUrl).toHaveBeenCalledTimes(1);
	});
	it.each(['2', '3'] as const)('worklog API %s uses the correct comment representation', async (version) => {
		const h = moveHarness();
		h.settings.connections[0].apiVersion = version;
		vi.mocked(requestUrl).mockResolvedValue(reply({ id: '1' }));
		await addWorkLog(h.plugin, 'T-1', '1h', '2020-01-01T00:00:00.000+0000', '**worked**', false);
		const body = JSON.parse(vi.mocked(requestUrl).mock.calls[0][0].body!);
		expect(body.started).toBe('2020-01-01T00:00:00.000+0000');
		if (version === '3') expect(body.comment).toMatchObject({ type: 'doc', version: 1 });
		else expect(body.comment).toBe('**worked**');
		await addWorkLog(h.plugin, 'T-1', '1h', 'date', '', false);
		expect(JSON.parse(vi.mocked(requestUrl).mock.calls[1][0].body!)).not.toHaveProperty('comment');
	});
	it('ordinary HTTP and transport failures cannot echo private payload/response text', async () => {
		const h = moveHarness();
		vi.mocked(requestUrl).mockResolvedValueOnce(reply({}, 400));
		await expect(baseRequest(h.plugin, 'post', '/issue', 'PRIVATE NOTE')).rejects.toThrow(
			/^Jira request failed: HTTP 400$/,
		);
		vi.mocked(requestUrl).mockRejectedValueOnce(new Error('PRIVATE NOTE https://private.invalid'));
		await expect(baseRequest(h.plugin, 'get', '/issue/T-1')).rejects.toThrow(
			/^Jira request failed: transport error$/,
		);
	});
});
