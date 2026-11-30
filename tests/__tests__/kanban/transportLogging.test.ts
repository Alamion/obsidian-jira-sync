import { describe, expect, it, vi } from 'vitest';
import { requestUrl } from 'obsidian';
import { baseRequest } from '../../../src/api/base';
import { debugLog } from '../../../src/tools/debugLogging';
import { moveHarness } from './moveFixtures';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/tools/debugLogging', () => ({ debugLog: vi.fn() }));

describe('legacy HTTP debug boundary', () => {
	it('logs only method/status, not headers, account URLs, query, body or response contents', async () => {
		const h = moveHarness();
		vi.mocked(debugLog).mockClear();
		vi.mocked(requestUrl).mockResolvedValueOnce({
			status: 200,
			json: { private: 'private-response' },
			text: 'private-response',
			headers: { 'set-cookie': 'private-cookie' },
			arrayBuffer: new ArrayBuffer(0),
		});
		await baseRequest(h.plugin, 'GET', '/issue/PRIVATE-1', 'private-body', { private: 'private-query' });
		expect(vi.mocked(debugLog).mock.calls).toEqual([
			['Jira request', { method: 'GET' }],
			['Jira response', { method: 'GET', status: 200 }],
		]);
	});
});
