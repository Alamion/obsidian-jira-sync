import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { getLanguage, Notice, requestUrl } from 'obsidian';
import type JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { baseRequest, postScopedIssueCreation } from '../../../src/api/base';
import { authenticate, getAuthHeaders, scopedAuthMessageKey } from '../../../src/api/auth';
import {
	fetchIssueFields,
	fetchDetailedTransitions,
	fetchIssueEditMetadata,
	fetchAssignableUsers,
	postIssueTransition,
	putIssueField,
} from '../../../src/api/issues';
import { fetchScopedSelf } from '../../../src/api/self';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { createMetadataClient } from '../../../src/kanban/creation/createMetadata';
import { useTranslations } from '../../../src/localization/translator';
import type { ScopedAuthError } from '../../../src/interfaces/kanban';

vi.mock('obsidian', async (original) => ({
	...(await original<typeof import('obsidian')>()),
	requestUrl: vi.fn(),
	Notice: vi.fn(),
	getLanguage: vi.fn(() => 'en'),
}));

function harness() {
	const settings = structuredClone(DEFAULT_SETTINGS);
	settings.connections = ['a', 'b'].map((id) => ({
		...structuredClone(DEFAULT_SETTINGS.connections[0]),
		connectionId: id,
		jiraUrl: `https://jira.invalid/${id}`,
		apiToken: `secret-token-${id}`,
		email: `${id}@example.invalid`,
		username: id,
		password: `secret-password-${id}`,
		sessionCookie: `secret-cookie-${id}`,
	}));
	const getCurrentConnection = vi.fn(() => settings.connections[settings.currentConnectionIndex]);
	const saveSettings = vi.fn(async () => {});
	const plugin = { settings, getCurrentConnection, saveSettings, register: vi.fn() } as unknown as JiraPlugin;
	return { plugin, settings, getCurrentConnection, saveSettings };
}
const response = (status = 200, json: unknown = {}) => ({ status, json, text: 'unsafe response secret-token-a' });
const http = vi.mocked(requestUrl);
let logs: unknown[][];
beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getLanguage).mockReturnValue('en');
	logs = [];
	for (const method of ['log', 'warn', 'error', 'debug', 'info'] as const)
		vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
			logs.push(args);
		});
	http.mockResolvedValue(response() as Awaited<ReturnType<typeof requestUrl>>);
});
afterEach(() => {
	vi.restoreAllMocks();
	window.localStorage.removeItem('language');
});

describe('captured request context and API contract', () => {
	it('reuses creation metadata across dialog clients but forces fresh submission metadata', async () => {
		const { plugin, settings } = harness();
		const captured = () => captureRequestContext(settings.connections, 'a');
		http.mockResolvedValue(
			response(200, {
				values: [{ fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string' } }],
				isLast: true,
			}) as Awaited<ReturnType<typeof requestUrl>>,
		);
		const first = await createMetadataClient(plugin, captured()).fields('100', '200');
		expect(await createMetadataClient(plugin, captured()).fields('100', '200')).toEqual(first);
		expect(http).toHaveBeenCalledTimes(1);
		await createMetadataClient(plugin, captured(), true).fields('100', '200');
		expect(http).toHaveBeenCalledTimes(2);
	});
	it('discovers Cloud initiality from the project/type workflow initial transition, not status order', async () => {
		const { plugin, settings, getCurrentConnection } = harness();
		settings.connections[0].apiVersion = '3';
		const captured = captureRequestContext(settings.connections, 'a');
		http.mockResolvedValueOnce(
			response(200, {
				values: [
					{
						projectIds: ['100'],
						workflowScheme: {
							defaultWorkflow: 'Other',
							issueTypeMappings: { '200': 'Task flow' },
						},
					},
				],
			}) as Awaited<ReturnType<typeof requestUrl>>,
		);
		http.mockResolvedValueOnce(
			response(200, {
				values: [
					{
						id: { name: 'Task flow' },
						transitions: [
							{ type: 'directed', from: ['3'], to: '9' },
							{ type: 'initial', from: [], to: '3' },
						],
					},
				],
				total: 1,
				isLast: true,
			}) as Awaited<ReturnType<typeof requestUrl>>,
		);
		expect(await createMetadataClient(plugin, captured).initialStatus('100', '200')).toBe('3');
		expect(http.mock.calls[1][0].url).toContain('workflowName=Task+flow');
		expect(getCurrentConnection).not.toHaveBeenCalled();
	});
	it('treats unavailable workflow metadata as unknown without guessing or making a mutation', async () => {
		const { plugin, settings } = harness();
		settings.connections[0].apiVersion = '3';
		const captured = captureRequestContext(settings.connections, 'a');
		http.mockRejectedValueOnce(new Error('forbidden'));
		expect(await createMetadataClient(plugin, captured).initialStatus('100', '200')).toBeUndefined();
		expect(http.mock.calls.every(([request]) => request.method.toUpperCase() === 'GET')).toBe(true);
	});
	it('retains the create response key only for the narrow one-POST creation endpoint', async () => {
		const { plugin, settings, getCurrentConnection } = harness();
		const captured = captureRequestContext(settings.connections, 'a');
		http.mockResolvedValue(response(201, { key: 'CREATE-1' }) as Awaited<ReturnType<typeof requestUrl>>);
		expect(await postScopedIssueCreation(plugin, { fields: { summary: 'Create' } }, captured)).toEqual({
			key: 'CREATE-1',
		});
		expect(http).toHaveBeenCalledOnce();
		expect(http.mock.calls[0][0].url).toBe('https://jira.invalid/a/rest/api/2/issue');
		expect(
			await baseRequest(plugin, 'post', '/issue/BOARD-1/transitions', '{}', undefined, 0, captured),
		).toBeNull();
		expect(getCurrentConnection).not.toHaveBeenCalled();
	});
	it('isolates same-key concurrent requests when global selection changes mid-flight', async () => {
		const { plugin, settings, getCurrentConnection } = harness();
		const a = captureRequestContext(settings.connections, 'a');
		const b = captureRequestContext(settings.connections, 'b');
		let release!: () => void;
		http.mockImplementationOnce(async () => {
			await new Promise<void>((done) => {
				release = done;
			});
			return response(200, { key: 'BOARD-1', fields: { status: 'A' } }) as Awaited<ReturnType<typeof requestUrl>>;
		});
		const first = fetchIssueFields(plugin, 'BOARD-1', ['status'], a);
		await vi.waitFor(() => expect(http).toHaveBeenCalledTimes(1));
		settings.currentConnectionIndex = 1;
		http.mockResolvedValueOnce(
			response(200, { key: 'BOARD-1', fields: { status: 'B' } }) as Awaited<ReturnType<typeof requestUrl>>,
		);
		expect((await fetchIssueFields(plugin, 'BOARD-1', ['status'], b)).fields.status).toBe('B');
		release();
		expect((await first).fields.status).toBe('A');
		expect(http.mock.calls.map(([p]) => [p.url, p.headers?.Authorization])).toEqual([
			['https://jira.invalid/a/rest/api/2/issue/BOARD-1?fields=status', 'Bearer secret-token-a'],
			['https://jira.invalid/b/rest/api/2/issue/BOARD-1?fields=status', 'Bearer secret-token-b'],
		]);
		expect(getCurrentConnection).not.toHaveBeenCalled();
	});

	it.each(['bearer', 'basic', 'session'] as const)(
		'keeps %s success, rejection and retry free of unsafe logs/Notices',
		async (method) => {
			const { plugin, settings, getCurrentConnection } = harness();
			settings.connections[0].authMethod = method;
			const context = captureRequestContext(settings.connections, 'a');
			await getAuthHeaders(plugin, context);
			await postIssueTransition(plugin, 'BOARD-1', 'to-4', context);
			http.mockResolvedValueOnce(
				response(403, { errorMessages: ['secret-password-a unsafe reason'] }) as Awaited<
					ReturnType<typeof requestUrl>
				>,
			);
			await expect(postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).rejects.toMatchObject({
				kind: 'scoped-request-error',
				outcome: 'rejected',
				status: 403,
			});
			http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
			if (method === 'session') {
				http.mockResolvedValueOnce(
					response(200, { session: { value: 'new-secret-cookie' } }) as Awaited<
						ReturnType<typeof requestUrl>
					>,
				);
				http.mockResolvedValueOnce(response(204) as Awaited<ReturnType<typeof requestUrl>>);
				expect(await postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).toBeNull();
			} else {
				await expect(postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).rejects.toMatchObject({
					kind: 'scoped-auth-error',
					code: 'authentication-failed',
				});
			}
			expect(logs).toEqual([]);
			expect(Notice).not.toHaveBeenCalled();
			expect(getCurrentConnection).not.toHaveBeenCalled();
		},
	);

	it('authenticates and retries only an explicit session 401 on the captured connection', async () => {
		const { plugin, settings, saveSettings } = harness();
		settings.connections[0].authMethod = 'session';
		const context = captureRequestContext(settings.connections, 'a');
		http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
		http.mockImplementationOnce(async () => {
			settings.currentConnectionIndex = 1;
			return response(200, { session: { value: 'renewed' } }) as Awaited<ReturnType<typeof requestUrl>>;
		});
		http.mockResolvedValueOnce(response(204) as Awaited<ReturnType<typeof requestUrl>>);
		expect(await postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).toBeNull();
		expect(http.mock.calls.map(([p]) => p.url)).toEqual([
			'https://jira.invalid/a/rest/api/2/issue/BOARD-1/transitions',
			'https://jira.invalid/a/rest/auth/1/session',
			'https://jira.invalid/a/rest/api/2/issue/BOARD-1/transitions',
		]);
		expect(http.mock.calls[2][0].headers?.Cookie).toBe('JSESSIONID=renewed');
		expect(settings.connections[1].sessionCookie).toBe('secret-cookie-b');
		expect(saveSettings).toHaveBeenCalledTimes(1);
	});

	it.each([undefined, 500, 502, 503, 408])('never retries uncertain transport/server outcome %s', async (status) => {
		const { plugin, settings } = harness();
		const context = captureRequestContext(settings.connections, 'a');
		if (status) http.mockResolvedValueOnce(response(status) as Awaited<ReturnType<typeof requestUrl>>);
		else http.mockRejectedValueOnce(new Error('unsafe secret-token-a socket error'));
		await expect(postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).rejects.toMatchObject({
			kind: 'scoped-request-error',
			outcome: 'outcome-unknown',
		});
		expect(http).toHaveBeenCalledTimes(1);
		expect(logs).toEqual([]);
	});

	it.each(['remove', 'url', 'account', 'version', 'token'] as const)(
		'blocks changed %s before sending',
		async (change) => {
			const { plugin, settings } = harness();
			const context = captureRequestContext(settings.connections, 'a');
			if (change === 'remove') settings.connections.shift();
			if (change === 'url') settings.connections[0].jiraUrl = 'https://other.invalid';
			if (change === 'account') settings.connections[0].email = 'other@example.invalid';
			if (change === 'version') settings.connections[0].apiVersion = '3';
			if (change === 'token') settings.connections[0].apiToken = 'other-account-token';
			await expect(postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).rejects.toMatchObject({
				outcome: 'blocked',
			});
			expect(http).not.toHaveBeenCalled();
		},
	);

	it('rechecks identity after awaiting headers and after session authentication', async () => {
		const { plugin, settings } = harness();
		settings.connections[0].authMethod = 'session';
		settings.connections[0].sessionCookie = '';
		const context = captureRequestContext(settings.connections, 'a');
		http.mockImplementationOnce(async () => {
			settings.connections.shift();
			return response(200, { session: { value: 'renewed' } }) as Awaited<ReturnType<typeof requestUrl>>;
		});
		await expect(postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).rejects.toMatchObject({
			outcome: 'blocked',
		});
		expect(http).toHaveBeenCalledTimes(1);
	});

	it('exposes localizable auth reasons once without legacy Notices', async () => {
		for (const code of ['missing-credentials', 'session-expired', 'authentication-failed'] as const) {
			const { plugin, settings } = harness();
			if (code === 'missing-credentials') settings.connections[0].apiToken = '';
			if (code === 'session-expired') {
				settings.connections[0].authMethod = 'session';
				settings.connections[0].username = '';
				settings.connections[0].password = '';
				http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
			}
			if (code === 'authentication-failed')
				http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
			const context = captureRequestContext(settings.connections, 'a');
			await expect(baseRequest(plugin, 'get', '/myself', undefined, undefined, 1, context)).rejects.toMatchObject(
				{ kind: 'scoped-auth-error', code },
			);
			const key = scopedAuthMessageKey({ kind: 'scoped-auth-error', code });
			for (const locale of ['en', 'ru']) {
				const strings = parse(readFileSync(`src/localization/source/${locale}/kanban.yaml`, 'utf8'));
				expect(strings.auth[code]).toBeTruthy();
				expect(key).toBe(`auth.${code}`);
			}
		}
		expect(Notice).not.toHaveBeenCalled();
	});

	it('reports failed session authentication safely and stops a second 401', async () => {
		const { plugin, settings } = harness();
		settings.connections[0].authMethod = 'session';
		const context = captureRequestContext(settings.connections, 'a');
		http.mockRejectedValueOnce(new Error('secret-password-a'));
		await expect(authenticate(plugin, context)).rejects.toMatchObject({
			kind: 'scoped-auth-error',
			code: 'authentication-failed',
		});
		http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
		http.mockResolvedValueOnce(
			response(200, { session: { value: 'new-cookie' } }) as Awaited<ReturnType<typeof requestUrl>>,
		);
		http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
		await expect(postIssueTransition(plugin, 'BOARD-1', 'to-4', context)).rejects.toMatchObject({
			kind: 'scoped-auth-error',
			code: 'session-expired',
		});
		expect(http).toHaveBeenCalledTimes(4);
		expect(logs).toEqual([]);
		expect(Notice).not.toHaveBeenCalled();
	});

	it.each(['en', 'ru'])('lets the board render exactly one real %s message per typed auth error', async (locale) => {
		vi.mocked(getLanguage).mockReturnValue(locale);
		const strings = parse(readFileSync(`src/localization/source/${locale}/kanban.yaml`, 'utf8'));
		for (const code of ['missing-credentials', 'session-expired', 'authentication-failed'] as const) {
			vi.mocked(Notice).mockClear();
			const { plugin, settings } = harness();
			if (code === 'missing-credentials') settings.connections[0].apiToken = '';
			if (code === 'session-expired') {
				settings.connections[0].authMethod = 'session';
				settings.connections[0].password = '';
			}
			if (code !== 'missing-credentials')
				http.mockResolvedValueOnce(response(401) as Awaited<ReturnType<typeof requestUrl>>);
			let caught: unknown;
			try {
				await fetchScopedSelf(plugin, captureRequestContext(settings.connections, 'a'));
			} catch (error) {
				caught = error;
			}
			expect(caught).toMatchObject({ kind: 'scoped-auth-error', code });
			expect(Notice).not.toHaveBeenCalled();
			new Notice(useTranslations('kanban').t(scopedAuthMessageKey(caught as ScopedAuthError)));
			expect(Notice).toHaveBeenCalledExactlyOnceWith(strings.auth[code]);
		}
	});

	it('keeps a bounded Jira rejection reason while redacting known credentials and ignoring unsafe text', async () => {
		const { plugin, settings } = harness();
		const context = captureRequestContext(settings.connections, 'a');
		http.mockResolvedValueOnce(
			response(400, {
				errors: { resolution: 'Resolution is required' },
				errorMessages: ['secret-token-a denied', 'Authorization: Basic unsafe', '<script>unsafe</script>'],
			}) as Awaited<ReturnType<typeof requestUrl>>,
		);
		const error = await postIssueTransition(plugin, 'BOARD-1', '21', context).catch((caught: unknown) => caught);
		expect(error).toMatchObject({
			outcome: 'rejected',
			reason: 'jira-http-400',
			detail: '[redacted] denied; Resolution is required',
		});
		expect(JSON.stringify(error)).not.toContain('secret-token-a');
		expect(logs).toEqual([]);
	});

	it('does not treat unreadable successful write bodies as transport failure', async () => {
		const { plugin, settings } = harness();
		const context = captureRequestContext(settings.connections, 'a');
		http.mockResolvedValueOnce({
			status: 200,
			get json() {
				throw new Error('unsafe body');
			},
		} as Awaited<ReturnType<typeof requestUrl>>);
		expect(await postIssueTransition(plugin, 'BOARD-1', '21', context)).toBeNull();
		expect(http).toHaveBeenCalledTimes(1);
	});

	it('blocks a canonical read if the account changes while its response is in flight', async () => {
		const { plugin, settings } = harness();
		const context = captureRequestContext(settings.connections, 'a');
		http.mockImplementationOnce(async () => {
			settings.connections[0].username = 'replaced';
			return response(200, { key: 'BOARD-1', fields: { status: 'Done' } }) as Awaited<
				ReturnType<typeof requestUrl>
			>;
		});
		await expect(fetchIssueFields(plugin, 'BOARD-1', ['status'], context)).rejects.toMatchObject({
			outcome: 'blocked',
		});
	});

	it('preserves legacy default selection, logging, null success and auth Notices', async () => {
		const { plugin, settings, getCurrentConnection } = harness();
		http.mockResolvedValueOnce(response(204) as Awaited<ReturnType<typeof requestUrl>>);
		expect(await baseRequest(plugin, 'put', '/issue/BOARD-1', '{}')).toBeNull();
		expect(getCurrentConnection).toHaveBeenCalled();
		expect(logs.length).toBeGreaterThan(0);
		settings.connections[0].jiraUrl = '';
		expect(await authenticate(plugin)).toBe(false);
		expect(Notice).toHaveBeenCalledTimes(1);
	});

	it('retains detailed metadata and canonical user identities with explicit scoped endpoints', async () => {
		const { plugin, settings } = harness();
		const context = captureRequestContext(settings.connections, 'a');
		const offers = [
			{
				id: '21',
				name: 'Finish',
				to: { id: '4', name: 'Done', statusCategory: { key: 'done' } },
				hasScreen: true,
				fields: { resolution: { required: true, name: 'Resolution' } },
			},
		];
		http.mockResolvedValueOnce(response(200, { transitions: offers }) as Awaited<ReturnType<typeof requestUrl>>);
		expect(await fetchDetailedTransitions(plugin, 'BOARD-1', context, 9)).toMatchObject([
			{
				actionId: '21',
				destination: offers[0].to,
				hasScreen: true,
				fields: offers[0].fields,
				generation: 9,
				connectionId: 'a',
				issueKey: 'BOARD-1',
			},
		]);
		expect(http.mock.calls[0][0].url).toContain('?expand=transitions.fields');
		http.mockResolvedValueOnce(
			response(200, {
				fields: { priority: { required: false, operations: ['set'], schema: { type: 'priority' } } },
			}) as Awaited<ReturnType<typeof requestUrl>>,
		);
		expect(await fetchIssueEditMetadata(plugin, 'BOARD-1', context)).toHaveProperty('priority');
		http.mockResolvedValueOnce(
			response(200, { accountId: 'cloud', displayName: 'Alice' }) as Awaited<ReturnType<typeof requestUrl>>,
		);
		expect(await fetchScopedSelf(plugin, context)).toMatchObject({ kind: 'cloud', accountId: 'cloud' });
		http.mockResolvedValueOnce(
			response(200, [{ accountId: 'cloud', displayName: 'Alice' }]) as Awaited<ReturnType<typeof requestUrl>>,
		);
		expect(await fetchAssignableUsers(plugin, 'BOARD-1', 'Alice', 'cloud', context)).toMatchObject([
			{ accountId: 'cloud', kind: 'cloud' },
		]);
		expect(http.mock.calls.at(-1)?.[0].url).toContain('issueKey=BOARD-1&query=Alice');
		http.mockResolvedValueOnce(
			response(200, [{ name: 'alice', key: 'u1', displayName: 'Alice' }]) as Awaited<
				ReturnType<typeof requestUrl>
			>,
		);
		expect(await fetchAssignableUsers(plugin, 'BOARD-1', 'alice', 'server', context)).toMatchObject([
			{ kind: 'server', name: 'alice', key: 'u1' },
		]);
		expect(http.mock.calls.at(-1)?.[0].url).toContain('username=alice');
	});

	it('writes only exact transition IDs or one supported field, preserving explicit null', async () => {
		const { plugin, settings } = harness();
		const context = captureRequestContext(settings.connections, 'a');
		http.mockResolvedValue(response(204) as Awaited<ReturnType<typeof requestUrl>>);
		await postIssueTransition(plugin, 'BOARD-1', 'action-21', context);
		expect(http.mock.calls[0][0].body).toBe('{"transition":{"id":"action-21"}}');
		await putIssueField(plugin, 'BOARD-1', 'assignee', null, context);
		expect(http.mock.calls[1][0].body).toBe('{"fields":{"assignee":null}}');
		for (const field of ['status', 'parent', 'rank', 'summary', '__proto__'])
			await expect(putIssueField(plugin, 'BOARD-1', field, {}, context)).rejects.toMatchObject({
				outcome: 'blocked',
			});
		await expect(postIssueTransition(plugin, '../other', '21', context)).rejects.toMatchObject({
			outcome: 'blocked',
		});
		expect(http).toHaveBeenCalledTimes(2);
	});

	it.each(['https://evil.invalid/x', '//evil.invalid/x', '/../other', '/issue/../../other'])(
		'blocks arbitrary/escaping request paths %s',
		async (path) => {
			const { plugin, settings } = harness();
			await expect(
				baseRequest(
					plugin,
					'get',
					path,
					undefined,
					undefined,
					1,
					captureRequestContext(settings.connections, 'a'),
				),
			).rejects.toMatchObject({ outcome: 'blocked' });
			expect(http).not.toHaveBeenCalled();
		},
	);
});
