import { beforeEach, describe, expect, it, vi } from 'vitest';
import type JiraPlugin from '../../../src/main';
import { Platform, requestUrl } from 'obsidian';
import { nodeMutationRequest } from '../../../src/api/nodeMutationRequest';
import { baseRequest } from '../../../src/api/base';
import { captureRequestContext } from '../../../src/tools/kanbanConnection';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import {
	canRequestScopedMutation,
	initializeScopedMutationTransport,
	MutationTransportUnavailableError,
	requestScopedMutation,
} from '../../../src/api/nodeMutationTransport';

vi.unmock('../../../src/api/nodeMutationTransport');
vi.mock('obsidian', async (original) => ({
	...(await original<typeof import('obsidian')>()),
	Platform: { isDesktopApp: true },
	requestUrl: vi.fn(),
}));
vi.mock('../../../src/api/nodeMutationRequest', () => ({ nodeMutationRequest: vi.fn() }));

const network = vi.mocked(nodeMutationRequest);
const params = { url: 'https://jira.invalid/rest/api/3/issue/BOARD-1/transitions', method: 'POST', headers: {} };
function owner() {
	const cleanup: Array<() => void> = [];
	const register = vi.fn((callback: () => void) => cleanup.push(callback));
	return { plugin: { register } as unknown as JiraPlugin, register, unload: () => cleanup.forEach((fn) => fn()) };
}
function apiOwner() {
	const h = owner();
	const settings = structuredClone(DEFAULT_SETTINGS);
	Object.assign(settings.connections[0], {
		connectionId: 'transport-test',
		jiraUrl: 'https://jira.invalid/context',
		apiToken: 'fixture-token',
	});
	Object.assign(h.plugin, {
		settings,
		saveSettings: vi.fn(async () => {}),
		getCurrentConnection: vi.fn(() => settings.connections[0]),
	});
	const context = captureRequestContext(settings.connections, 'transport-test');
	return { ...h, settings, context };
}
beforeEach(() => {
	vi.clearAllMocks();
	Platform.isDesktopApp = true;
	network.mockResolvedValue({
		status: 204,
		text: '',
		get json() {
			return null;
		},
	});
});

describe('scoped mutation platform and lifecycle boundary', () => {
	it('blocks mobile before loading or calling a Node transport and never falls back to requestUrl', async () => {
		Platform.isDesktopApp = false;
		const h = owner();
		expect(canRequestScopedMutation()).toBe(false);
		await expect(requestScopedMutation(h.plugin, params)).rejects.toBeInstanceOf(MutationTransportUnavailableError);
		expect(network).not.toHaveBeenCalled();
		expect(h.register).not.toHaveBeenCalled();
		expect(requestUrl).not.toHaveBeenCalled();
	});
	it('passes exact mutation parameters and owns cleanup once per plugin', async () => {
		const h = owner();
		expect(canRequestScopedMutation()).toBe(true);
		expect((await requestScopedMutation(h.plugin, params)).status).toBe(204);
		await requestScopedMutation(h.plugin, { ...params, method: 'PUT', body: '{"fields":{"priority":null}}' });
		expect(h.register).toHaveBeenCalledOnce();
		expect(network.mock.calls[0][0]).toBe(params);
		const completed = network.mock.calls.map(([, options]) => options!.signal!);
		expect(completed[0]).not.toBe(completed[1]);
		h.unload();
		expect(completed.every((signal) => !signal.aborted)).toBe(true);
		expect(requestUrl).not.toHaveBeenCalled();
	});
	it('aborts every in-flight request on unload and rejects future dispatches', async () => {
		const h = owner();
		network.mockImplementation(
			(_params, options) =>
				new Promise((_resolve, reject) => {
					options!.signal!.addEventListener('abort', () => reject(new Error('mutation-aborted')), {
						once: true,
					});
				}),
		);
		const first = requestScopedMutation(h.plugin, params);
		const second = requestScopedMutation(h.plugin, params);
		const settled = Promise.allSettled([first, second]);
		h.unload();
		expect((await settled).every((result) => result.status === 'rejected')).toBe(true);
		expect(network.mock.calls.every(([, options]) => options!.signal!.aborted)).toBe(true);
		await expect(requestScopedMutation(h.plugin, params)).rejects.toBeInstanceOf(MutationTransportUnavailableError);
		expect(network).toHaveBeenCalledTimes(2);
		expect(requestUrl).not.toHaveBeenCalled();
	});
	it('propagates uncertain network failure without another send or host fallback', async () => {
		const h = owner();
		network.mockRejectedValueOnce(new Error('mutation-transport-error'));
		await expect(requestScopedMutation(h.plugin, params)).rejects.toThrow('mutation-transport-error');
		expect(network).toHaveBeenCalledOnce();
		expect(requestUrl).not.toHaveBeenCalled();
	});
	it('blocks the first dispatch if the plugin unloaded before any mutation began', async () => {
		const h = owner();
		initializeScopedMutationTransport(h.plugin);
		h.unload();
		await expect(requestScopedMutation(h.plugin, params)).rejects.toBeInstanceOf(MutationTransportUnavailableError);
		expect(network).not.toHaveBeenCalled();
		expect(h.register).toHaveBeenCalledOnce();
	});
});

describe('scoped API transport routing', () => {
	it('routes scoped POST/PUT through Node while retaining the host API for scoped GET', async () => {
		const h = apiOwner();
		for (const method of ['post', 'put']) {
			expect(await baseRequest(h.plugin, method, '/issue/BOARD-1', '{}', undefined, 1, h.context)).toBeNull();
		}
		expect(network.mock.calls.map(([p]) => p.method)).toEqual(['post', 'put']);
		expect(requestUrl).not.toHaveBeenCalled();
		vi.mocked(requestUrl).mockResolvedValue({ status: 200, json: { key: 'BOARD-1' } } as Awaited<
			ReturnType<typeof requestUrl>
		>);
		expect(await baseRequest(h.plugin, 'get', '/issue/BOARD-1', undefined, undefined, 1, h.context)).toEqual({
			key: 'BOARD-1',
		});
		expect(requestUrl).toHaveBeenCalledOnce();
		expect(network).toHaveBeenCalledTimes(2);
		expect(h.plugin.getCurrentConnection).not.toHaveBeenCalled();
	});
	it('reports a mobile mutation as blocked before authentication, network or journal persistence', async () => {
		const h = apiOwner();
		Platform.isDesktopApp = false;
		await expect(
			baseRequest(h.plugin, 'post', '/issue/BOARD-1/transitions', '{}', undefined, 1, h.context),
		).rejects.toMatchObject({ outcome: 'blocked', reason: 'mutation-transport-unavailable' });
		expect(network).not.toHaveBeenCalled();
		expect(requestUrl).not.toHaveBeenCalled();
		expect(h.plugin.saveSettings).not.toHaveBeenCalled();
	});
	it('does not dispatch when the first session login finishes after plugin unload', async () => {
		const h = apiOwner();
		Object.assign(h.settings.connections[0], {
			authMethod: 'session',
			username: 'fixture-user',
			password: 'fixture-password',
			sessionCookie: '',
		});
		const context = captureRequestContext(h.settings.connections, 'transport-test');
		initializeScopedMutationTransport(h.plugin);
		let release!: (response: Awaited<ReturnType<typeof requestUrl>>) => void;
		vi.mocked(requestUrl).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					release = resolve;
				}) as ReturnType<typeof requestUrl>,
		);
		const request = baseRequest(h.plugin, 'post', '/issue/BOARD-1/transitions', '{}', undefined, 1, context);
		await vi.waitFor(() => expect(requestUrl).toHaveBeenCalledOnce());
		h.unload();
		release({ status: 200, json: { session: { value: 'renewed-fixture-cookie' } } } as Awaited<
			ReturnType<typeof requestUrl>
		>);
		await expect(request).rejects.toMatchObject({ outcome: 'blocked', reason: 'mutation-transport-unavailable' });
		expect(network).not.toHaveBeenCalled();
	});
	it('refreshes an explicitly rejected session once through the host and retries only the captured Node mutation', async () => {
		const h = apiOwner();
		Object.assign(h.settings.connections[0], {
			authMethod: 'session',
			username: 'fixture-user',
			password: 'fixture-password',
			sessionCookie: 'old-fixture-cookie',
		});
		const context = captureRequestContext(h.settings.connections, 'transport-test');
		network.mockResolvedValueOnce({ status: 401, text: '', json: null });
		vi.mocked(requestUrl).mockResolvedValueOnce({
			status: 200,
			json: { session: { value: 'renewed-fixture-cookie' } },
		} as Awaited<ReturnType<typeof requestUrl>>);
		expect(
			await baseRequest(h.plugin, 'post', '/issue/BOARD-1/transitions', '{}', undefined, 1, context),
		).toBeNull();
		expect(network).toHaveBeenCalledTimes(2);
		expect(network.mock.calls[1][0].headers.Cookie).toBe('JSESSIONID=renewed-fixture-cookie');
		expect(requestUrl).toHaveBeenCalledOnce();
		expect(vi.mocked(requestUrl).mock.calls[0][0]).toMatchObject({
			method: 'post',
			url: 'https://jira.invalid/context/rest/auth/1/session',
		});
	});
	it('classifies a failed Node send as uncertain without a host fallback or retry', async () => {
		const h = apiOwner();
		network.mockRejectedValueOnce(new Error('unsafe fixture-token error'));
		await expect(
			baseRequest(h.plugin, 'post', '/issue/BOARD-1/transitions', '{}', undefined, 1, h.context),
		).rejects.toMatchObject({ outcome: 'outcome-unknown', reason: 'transport-uncertain' });
		expect(network).toHaveBeenCalledOnce();
		expect(requestUrl).not.toHaveBeenCalled();
	});
});
