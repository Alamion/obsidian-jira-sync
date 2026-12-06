import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { AutomationStore } from '../../../src/automation/automationStore';
import { FolderRefresh } from '../../../src/automation/folderRefresh';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { scopedIssueCacheKey } from '../../../src/tools/cacheUtils';
import { baseRequest, retryAfterTimestamp } from '../../../src/api/base';
import { projectJiraNote } from '../../../src/tools/mapObsidianJiraFields';
import type { JiraIssue } from '../../../src/interfaces';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const now = Date.parse('2026-12-02T10:00:00Z');
beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

async function setup(session = false) {
	const h = moveHarness();
	if (session)
		Object.assign(h.settings.connections[0], {
			authMethod: 'session',
			password: 'fixture-password',
			sessionCookie: '',
		});
	const store = new AutomationStore(h.plugin);
	const rule = await store.add(
		now - 60000,
		{
			folder: '',
			enabled: true,
			cron: '* * * * *',
			catchUpOnResume: true,
		},
		'UTC',
	);
	const claim = await store.claim(rule.id, rule.revision, now, 'scheduled', 'UTC');
	const add = async (key: string, account = 'a') => {
		const note = h.add(key, account);
		const context = captureRequestContext(h.settings.connections, account);
		const fields = {
			status: { id: '1', name: 'To Do' },
			priority: { id: '3', name: 'Low' },
			updated: '2026-12-02T09:00:00Z',
		};
		h.remote.set(key, fields);
		const issue = { key, fields } as unknown as JiraIssue;
		await h.app.vault.process(
			note.file,
			(text) => projectJiraNote(h.plugin, text, issue, context.apiVersion).content,
		);
		h.settings.issueKeyToFilePathCache[scopedIssueCacheKey(context, key)] = {
			path: note.file.path,
			ctime: note.file.stat.ctime,
		};
		return { ...note, context };
	};
	return { ...h, store, rule, claim, add, runner: new FolderRefresh(h.plugin, store) };
}

describe('shared account cooldown and dispatch boundary', () => {
	it('does not lose an HTTP 401 when an editor opens while its response is in flight', async () => {
		const h = await setup();
		const first = await h.add('SAFE-1');
		await h.add('SAFE-2');
		await h.add('SAFE-3', 'b');
		const original = h.http.getMockImplementation()!;
		h.http.mockImplementation(async (request) => {
			if (request.headers?.Authorization === 'Bearer secret-a') {
				(h.app.workspace as unknown as { getLeavesOfType: () => unknown[] }).getLeavesOfType = () => [
					{ view: { file: first.file, getMode: () => 'source' } },
				];
				return { status: 401, headers: {}, json: {}, text: '' } as never;
			}
			return original(request);
		});
		await h.runner.run(h.rule, h.claim, () => true);
		expect(
			h.http.mock.calls.filter(([request]) => request.headers?.Authorization === 'Bearer secret-a'),
		).toHaveLength(1);
	});
	it('persists Retry-After from a rate-limited session login without issuing its issue GET', async () => {
		const h = await setup(true);
		const note = await h.add('SAFE-1');
		await h.add('SAFE-2');
		await h.add('SAFE-3', 'b');
		const original = h.http.getMockImplementation()!;
		h.http.mockImplementation(async (request) =>
			request.url.endsWith('/session')
				? ({ status: 429, headers: { 'Retry-After': '120' }, json: {}, text: 'private' } as never)
				: original(request),
		);
		const result = await h.runner.run(h.rule, h.claim, () => true);
		expect(result.counts).toMatchObject({ failed: 1, skipped: 1, current: 1 });
		expect(h.store.notBefore(note.context)).toBe(now + 120000);
		expect(h.http.mock.calls.filter(([request]) => request.url.includes('/issue/SAFE-1'))).toHaveLength(0);
	});
	it('discards a session response after cancellation without persisting its cookie or sending a GET', async () => {
		const h = await setup(true);
		const context = captureRequestContext(h.settings.connections, 'a');
		let active = true;
		h.http.mockImplementation(async () => {
			active = false;
			return { status: 200, json: { session: { value: 'late-cookie' } } } as never;
		});
		await expect(
			baseRequest(h.plugin, 'get', '/issue/SAFE-1', undefined, undefined, 1, context, () => {
				if (!active) throw new Error('automation-rule-changed');
			}),
		).rejects.toThrow('automation-rule-changed');
		expect(h.http).toHaveBeenCalledTimes(1);
		expect(h.settings.connections[0].sessionCookie).toBe('');
	});
	it('blocks session authentication itself when the dispatch predicate has already cancelled', async () => {
		const h = await setup(true);
		const context = captureRequestContext(h.settings.connections, 'a');
		h.http.mockResolvedValue({ status: 200, json: { session: { value: 'fixture-cookie' } } } as never);
		await expect(
			baseRequest(h.plugin, 'get', '/issue/SAFE-1', undefined, undefined, 1, context, () => {
				throw new Error('automation-rule-changed');
			}),
		).rejects.toThrow('automation-rule-changed');
		expect(h.http).not.toHaveBeenCalled();
	});

	it('rechecks cooldown after authentication and before the actual issue GET', async () => {
		const h = await setup(true);
		const note = await h.add('SAFE-1');
		h.http.mockImplementation(async (request) => {
			if (request.url.endsWith('/session')) {
				await h.store.cooldown(note.context, now + 120000);
				return { status: 200, json: { session: { value: 'fixture-cookie' } } } as never;
			}
			return { status: 200, json: { key: 'SAFE-1', fields: h.remote.get('SAFE-1') } } as never;
		});
		const result = await h.runner.run(h.rule, h.claim, () => true);
		expect(h.http.mock.calls.map(([request]) => new URL(request.url).pathname)).toEqual([
			'/context/rest/auth/1/session',
		]);
		expect(result.counts).toMatchObject({ skipped: 1, failed: 0 });
		expect(result.problems[0].reason).toBe('account-cooldown');
	});

	it('cannot dispatch through another runner wrapper after an uncertain cooldown save', async () => {
		const h = await setup();
		const note = await h.add('SAFE-1');
		h.failSave(() => true);
		await expect(h.store.cooldown(note.context, now + 60000)).rejects.toThrow();
		h.failSave(undefined);
		await expect(
			new FolderRefresh(h.plugin, new AutomationStore(h.plugin)).run(h.rule, h.claim, () => true),
		).rejects.toThrow('automation-cooldown-save-failed');
		expect(h.http).not.toHaveBeenCalled();
	});

	it.each([401, 403, 429])('halts only the failing account in the run after HTTP %s', async (status) => {
		const h = await setup();
		await h.add('SAFE-1');
		await h.add('SAFE-2');
		await h.add('SAFE-3', 'b');
		const original = h.http.getMockImplementation()!;
		h.http.mockImplementation(async (request) =>
			request.headers?.Authorization === 'Bearer secret-a'
				? ({ status, headers: { 'Retry-After': '120' }, json: {}, text: '' } as never)
				: original(request),
		);
		const result = await h.runner.run(h.rule, h.claim, () => true);
		expect(h.http).toHaveBeenCalledTimes(2);
		expect(result.counts).toMatchObject({ failed: 1, skipped: 1, current: 1, unprocessed: 0 });
		expect(result.kind).toBe('partial');
	});

	it.each([undefined, 'not-a-date', 42])(
		'uses a durable 60s fallback on malformed Retry-After: %s',
		async (value) => {
			const h = await setup();
			const note = await h.add('SAFE-1');
			await h.add('SAFE-2');
			h.http.mockResolvedValue({
				status: 429,
				headers: { 'Retry-After': value },
				json: { token: 'secret-a' },
				text: 'private',
			} as never);
			const result = await h.runner.run(h.rule, h.claim, () => true);
			expect(h.http).toHaveBeenCalledTimes(1);
			expect(h.store.notBefore(note.context)).toBe(now + 60000);
			expect(JSON.stringify(result)).not.toMatch(/secret-a|private|Retry-After/);
		},
	);

	it('keeps the max deadline across rules, physical data reload, delete/recreate and shorter headers', async () => {
		const h = await setup();
		const note = await h.add('SAFE-1');
		await h.store.cooldown(note.context, now + 120000);
		await h.store.cooldown(note.context, now + 30000);
		await h.store.remove(h.rule.id, h.rule.revision);
		const replacement = await h.store.add(
			now - 60000,
			{ folder: '', cron: '* * * * *', enabled: true, catchUpOnResume: true },
			'UTC',
		);
		// New plugin identity with only serialized settings, not the old store/WeakMap.
		const reloaded = { ...h.plugin, settings: JSON.parse(JSON.stringify(h.settings)) };
		const store = new AutomationStore(reloaded);
		expect(store.notBefore(note.context)).toBe(now + 120000);
		expect(store.notBefore(captureRequestContext(h.settings.connections, 'b'))).toBe(0);
		const claim = await h.store.claim(replacement.id, replacement.revision, now, 'scheduled', 'UTC');
		const result = await new FolderRefresh(h.plugin, new AutomationStore(h.plugin)).run(
			replacement,
			claim,
			() => true,
		);
		expect(result.counts.skipped).toBe(1);
		expect(h.http).not.toHaveBeenCalled();
	});
});

describe('untrusted Retry-After parsing', () => {
	it.each([42, null, {}, ['120']])('never throws for malformed header values: %j', (value) => {
		expect(retryAfterTimestamp({ 'Retry-After': value } as never, now)).toBeUndefined();
	});
	it('rejects ambiguous duplicate headers and non-existent HTTP calendar dates', () => {
		expect(retryAfterTimestamp({ 'Retry-After': '120', 'retry-after': '300' }, now)).toBeUndefined();
		expect(retryAfterTimestamp({ 'Retry-After': 'Tue, 31 Feb 2027 10:00:00 GMT' }, now)).toBeUndefined();
	});
});
