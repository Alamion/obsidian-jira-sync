import { beforeEach, describe, expect, it, vi } from 'vitest';
import type JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { MappingSampleController } from '../../../src/settings/mappings/sampleController';
import { fetchIssue } from '../../../src/api/issues';
import { ScopedRequestError } from '../../../src/api/base';
import { ScopedAuthenticationError } from '../../../src/api/auth';
import { sampleFailureMessage } from '../../../src/settings/mappings/sampleFailure';

vi.mock('../../../src/api/issues', () => ({ fetchIssue: vi.fn() }));
const fetch = vi.mocked(fetchIssue);
function fixture() {
	const settings = structuredClone(DEFAULT_SETTINGS);
	settings.connections = ['a', 'b'].map((id) => ({
		...structuredClone(DEFAULT_SETTINGS.connections[0]),
		connectionId: id,
		name: id.toUpperCase(),
		jiraUrl: `https://${id}.example.test`,
		apiToken: `secret-${id}`,
	}));
	const plugin = {
		settings,
		getCurrentConnection: () => settings.connections[settings.currentConnectionIndex],
		saveSettings: vi.fn(),
	} as unknown as JiraPlugin;
	const controller = new MappingSampleController(plugin);
	return { plugin, settings, controller };
}
function pending() {
	let resolve!: (value: unknown) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise((a, b) => {
		resolve = a;
		reject = b;
	});
	return { promise, resolve, reject };
}
const sample = (key = 'TEST-1') => ({ key, id: '1', fields: { summary: key, nested: { n: 0 } } });

beforeEach(() => vi.resetAllMocks());
describe('shared mapping sample intent', () => {
	it.each([400, 403, 404, 429, 500])('retains only bounded HTTP %s metadata for both sample views', async (status) => {
		const { controller } = fixture();
		fetch.mockRejectedValue(new ScopedRequestError('rejected', 'private-reason', status, 'private-body'));
		await controller.load('TEST-1', 'a');
		expect(controller.state).toMatchObject({ status: 'error', reason: 'fetch-failed', httpStatus: status });
		expect(sampleFailureMessage(controller.state)).toContain(`HTTP ${status}`);
		expect(JSON.stringify(controller.state)).not.toMatch(/private-reason|private-body|secret-a/);
	});

	it('reports authentication failure without disclosing the error or credentials', async () => {
		const { controller } = fixture();
		fetch.mockRejectedValue(new ScopedAuthenticationError('authentication-failed'));
		await controller.load('TEST-1', 'a');
		expect(controller.state.authenticationFailed).toBe(true);
		expect(sampleFailureMessage(controller.state)).toContain('authenticate');
		expect(sampleFailureMessage(controller.state)).not.toContain('secret-a');
	});

	it('does not trust arbitrary status-like error properties', async () => {
		const { controller } = fixture();
		fetch.mockRejectedValue(Object.assign(new Error('secret-response'), { status: 404 }));
		await controller.load('TEST-1', 'a');
		expect(controller.state.httpStatus).toBeUndefined();
		expect(sampleFailureMessage(controller.state)).not.toMatch(/404|secret-response/);
	});

	it('retains the selection before a successful fetch and after a failed fetch', async () => {
		const { controller } = fixture();
		controller.select('unfinished', 'b');
		expect(controller.selection).toEqual({ issueKey: 'unfinished', connectionId: 'b' });
		fetch.mockRejectedValue(new Error('synthetic'));
		await controller.load('TEST-1', 'b');
		expect(controller.state.status).toBe('error');
		expect(controller.selection).toEqual({ issueKey: 'TEST-1', connectionId: 'b' });
		controller.dispose();
	});

	it('debounces settings-session inputs while retaining captured authority', async () => {
		vi.useFakeTimers();
		const { controller, settings } = fixture();
		try {
			fetch.mockResolvedValue(sample('TEST-2') as never);
			controller.schedule('TEST-1', 'a');
			controller.schedule('TEST-2', 'b');
			settings.currentConnectionIndex = 0;
			await vi.advanceTimersByTimeAsync(450);
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(fetch.mock.calls[0][1]).toBe('TEST-2');
			expect(fetch.mock.calls[0][2]?.connectionId).toBe('b');
			expect(controller.currentIssue?.key).toBe('TEST-2');
			controller.schedule('TEST-3', 'b');
			settings.connections[1].apiToken = 'changed-after-capture';
			await vi.advanceTimersByTimeAsync(450);
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(controller.currentIssue).toBeNull();
		} finally {
			controller.dispose();
			vi.useRealTimers();
		}
	});

	it('cancels pending session reads on disposal', async () => {
		vi.useFakeTimers();
		const { controller } = fixture();
		try {
			controller.schedule('TEST-1', 'a');
			controller.dispose();
			await vi.advanceTimersByTimeAsync(450);
			expect(fetch).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});
	it('captures authority before the debounce delay, not when a delayed callback finally runs', async () => {
		const { controller, settings } = fixture();
		const first = controller.prepare('TEST-1');
		settings.currentConnectionIndex = 1;
		fetch.mockResolvedValue(sample() as never);
		await first();
		expect(fetch.mock.calls[0][2]?.connectionId).toBe('a');
		const second = controller.prepare('TEST-2', 'a');
		settings.connections[0].apiToken = 'changed-before-dispatch';
		await second();
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(controller.currentIssue).toBeNull();
	});

	it('uses captured scoped GET and an immutable sample, without settings writes', async () => {
		const { controller, plugin, settings } = fixture();
		const value = sample();
		fetch.mockResolvedValue(value as never);
		await controller.load('TEST-1', 'a');
		const [, key, context, fields, guard] = fetch.mock.calls[0];
		expect(key).toBe('TEST-1');
		expect(context).toMatchObject({ connectionId: 'a', apiVersion: '2' });
		expect(fields).toEqual(['*all']);
		expect(controller.state).toMatchObject({
			status: 'ready',
			sample: { issueKey: key, connectionLabel: 'A', apiVersion: '2' },
		});
		expect(controller.currentIssue).toEqual(value);
		expect(controller.currentIssue).not.toBe(value);
		expect(Object.isFrozen(controller.currentIssue!.fields)).toBe(true);
		settings.currentConnectionIndex = 1;
		expect(() => guard!()).not.toThrow();
		expect(settings.currentConnectionIndex).toBe(1);
		expect(plugin.saveSettings).not.toHaveBeenCalled();
		expect(JSON.stringify(controller.state)).not.toContain('secret-a');
	});

	it('latest request wins; previous dispatch and late failure cannot replace it', async () => {
		const { controller } = fixture(),
			old = pending();
		fetch.mockReturnValueOnce(old.promise as never).mockResolvedValueOnce(sample('TEST-2') as never);
		const first = controller.load('TEST-1', 'a');
		const guard = fetch.mock.calls[0][4]!;
		await controller.load('TEST-2', 'b');
		expect(() => guard()).toThrow('sample-superseded');
		old.reject(new Error('private-error-body'));
		await first;
		expect(controller.currentIssue?.key).toBe('TEST-2');
		expect(controller.state.status).toBe('ready');
	});

	it.each(['apiToken', 'jiraUrl', 'apiVersion', 'email', 'authMethod'] as const)(
		'invalidates %s changes before dispatch and after response',
		async (property) => {
			const { controller, settings } = fixture(),
				read = pending();
			fetch.mockReturnValue(read.promise as never);
			const loading = controller.load('TEST-1', 'a');
			const guard = fetch.mock.calls[0][4]!;
			Object.assign(settings.connections[0], { [property]: 'changed' });
			expect(() => guard()).toThrow();
			read.resolve(sample());
			await loading;
			expect(controller.currentIssue).toBeNull();
			expect(controller.state.status).toBe('error');
		},
	);

	it('guards mutable fields/expand intent, including while auth is pending', async () => {
		const { controller, settings } = fixture(),
			read = pending();
		fetch.mockReturnValue(read.promise as never);
		const loading = controller.load('TEST-1', 'a');
		const guard = fetch.mock.calls[0][4]!;
		settings.fetchIssue.expand.push('names');
		expect(() => guard()).toThrow('sample-source-changed');
		read.resolve(sample());
		await loading;
		expect(controller.currentIssue).toBeNull();
	});

	it('retains failed-fetch sample only as stale and never exposes raw errors', async () => {
		const { controller } = fixture();
		fetch.mockResolvedValueOnce(sample() as never).mockRejectedValueOnce(new Error('secret-response'));
		await controller.load('TEST-1', 'a');
		await controller.load('TEST-2', 'a');
		expect(controller.state).toMatchObject({
			status: 'error',
			sample: { issueKey: 'TEST-1' },
			reason: 'fetch-failed',
		});
		expect(controller.currentIssue).toBeNull();
		expect(JSON.stringify(controller.state)).not.toContain('secret-response');
	});

	it('invalidates an already ready sample after source or credential edits', async () => {
		const { controller, settings } = fixture();
		fetch.mockResolvedValue(sample() as never);
		await controller.load('TEST-1', 'a');
		settings.connections[0].apiToken = 'rotated';
		expect(controller.state.status).toBe('stale');
		expect(controller.currentIssue).toBeNull();
	});

	it('notifies subscribers and cancels publication on clear/dispose', async () => {
		const { controller } = fixture(),
			read = pending(),
			changed = vi.fn();
		const unsubscribe = controller.subscribe(changed);
		fetch.mockReturnValue(read.promise as never);
		const loading = controller.load('TEST-1', 'a');
		controller.clear();
		read.resolve(sample());
		await loading;
		expect(controller.state.status).toBe('empty');
		expect(changed).toHaveBeenCalledTimes(2);
		unsubscribe();
		controller.dispose();
		await controller.load('TEST-2', 'a');
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('rejects invalid keys/context before network and mismatched response identities', async () => {
		const { controller } = fixture();
		await controller.load('../TEST-1', 'a');
		await controller.load('TEST-1', 'missing');
		expect(fetch).not.toHaveBeenCalled();
		fetch.mockResolvedValue(sample('OTHER-1') as never);
		await controller.load('TEST-1', 'a');
		expect(controller.currentIssue).toBeNull();
		expect(controller.state.reason).toBe('invalid-sample');
	});
});
