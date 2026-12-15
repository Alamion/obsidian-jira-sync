import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	MappingPreviewClient,
	approvedPreviewTarget,
	currentPreviewTarget,
	type PreviewWorkerBinding,
} from '../../../src/settings/mappings/preview/client';
import { Platform } from 'obsidian';
import { preparePreviewRun } from '../../../src/settings/mappings/preview/prepare';
import { previewPolicy } from '../../../src/settings/mappings/preview/policy';
import { validTaggedValue, formatPreviewValue } from '../../../src/settings/mappings/preview/protocol';

const target = { desktop: true, platform: 'linux', obsidian: '1.12.7', electron: '39.8.3' };
const intent = { sessionId: 'session', generation: 1, expressionRevision: 2, sourceRevision: 3 };
const input = () => ({
	source: 'issue.fields.summary',
	direction: 'fromJira' as const,
	apiVersion: '3' as const,
	issue: { fields: { summary: 'Synthetic secret' } },
	dataSource: {},
	intent,
});
function fixture(stamp = target, timers: Pick<Window, 'setTimeout' | 'clearTimeout'> = window) {
	const workers: { worker: PreviewWorkerBinding['worker']; release: ReturnType<typeof vi.fn>; posted: unknown[] }[] =
		[];
	const spawn = vi.fn(() => {
		const posted: unknown[] = [];
		const worker = {
			onmessage: null,
			onerror: null,
			postMessage: (data: unknown) => {
				posted.push(data);
			},
			terminate: vi.fn(),
		} as PreviewWorkerBinding['worker'];
		const release = vi.fn();
		workers.push({ worker, release, posted });
		return { worker, release };
	});
	const client = new MappingPreviewClient(stamp, spawn, timers);
	const emit = (index: number, data: unknown) => workers[index].worker.onmessage?.({ data } as MessageEvent);
	const ready = async () => {
		const p = client.check();
		emit(workers.length - 1, { type: 'ready' });
		expect(await p).toBe(true);
	};
	const reply = (index: number, override: Record<string, unknown> = {}) => {
		const request = (workers[index].posted[0] as { request: { requestId: string; intent: unknown } }).request;
		emit(index, {
			type: 'result',
			requestId: request.requestId,
			intent: request.intent,
			status: 'success',
			output: { kind: 'number', value: 0 },
			elapsedMs: 1,
			...override,
		});
	};
	return { client, workers, spawn, emit, ready, reply };
}
afterEach(() => vi.useRealTimers());
describe('preview input boundary', () => {
	it('bounds related field depth and nodes and rejects related getters before reading them', () => {
		const issue = { key: 'SRC-1', fields: {} as Record<string, unknown> };
		const related = {
			schemaVersion: 1 as const,
			policyRevision: 'related-read-v1' as const,
			sources: {
				source: { state: 'ready' as const, issues: [issue], relationsByKey: {} },
			},
		};
		let deep: unknown = 1;
		for (let i = 0; i < previewPolicy.inputDepth + 1; i++) deep = { child: deep };
		for (const value of [deep, Array(previewPolicy.inputNodes + 1).fill(0)]) {
			issue.fields.value = value;
			expect(preparePreviewRun({ ...input(), related }, 'r').status).toBe('unsupported-input');
		}
		const getter = vi.fn(() => 'private');
		issue.fields = Object.defineProperty({}, 'value', { enumerable: true, get: getter });
		expect(preparePreviewRun({ ...input(), related }, 'r').status).toBe('unsupported-input');
		expect(getter).not.toHaveBeenCalled();
	});
	it('transfers only an explicit related snapshot with combined input budgets', () => {
		const related = {
			schemaVersion: 1 as const,
			policyRevision: 'related-read-v1' as const,
			sources: { source: { state: 'ready' as const, issues: [], relationsByKey: {} } },
		};
		const result = preparePreviewRun({ ...input(), source: 'related.one("source")?.key', related }, 'r');
		expect(result.status).toBe('prepared');
		if (result.status === 'prepared') expect(result.request.input.related).toEqual(related);
		expect(
			preparePreviewRun({ ...input(), related, issue: 'x'.repeat(previewPolicy.inputBytes) }, 'r').status,
		).toBe('unsupported-input');
	});
	it.each(['158.0.8127.92', '159.0.8154.58'])(
		'identifies verified Android WebView %s, not arbitrary mobile or Chrome',
		(webview) => {
			const android = {
				desktop: false,
				platform: 'android',
				obsidian: '1.15.1',
				electron: '',
				android: '16',
				webview,
			};
			expect(approvedPreviewTarget(android)).toBe(true);
			for (const changed of [
				{ desktop: true },
				{ platform: 'ios' },
				{ obsidian: '1.15.2' },
				{ android: '15' },
				{ webview: '158.0.8127.93' },
				{ webview: '159.0.8154.59' },
				{ webview: '' },
				{ electron: '39.8.3' },
			])
				expect(approvedPreviewTarget({ ...android, ...changed })).toBe(false);
			const mobile = Platform.isMobileApp;
			const desktop = Platform.isDesktopApp;
			try {
				Object.assign(Platform, { isMobileApp: true, isDesktopApp: false });
				const view = (userAgent: string) => ({ navigator: { userAgent } }) as Window;
				const detected = currentPreviewTarget(
					view(
						`Mozilla/5.0 (Linux; Android 16; CPH2653 Build/BP2A; wv) AppleWebKit/537.36 Chrome/${webview} Mobile Safari/537.36 obsidian/1.15.1`,
					),
				);
				expect(detected).toMatchObject({
					desktop: false,
					platform: 'android',
					android: '16',
					webview: android.webview,
					electron: '',
				});
				expect(approvedPreviewTarget({ ...detected, obsidian: '1.15.1' })).toBe(true);
				expect(
					approvedPreviewTarget({
						...currentPreviewTarget(
							view(`Mozilla/5.0 (Linux; Android 16) Chrome/${webview} Mobile Safari/537.36`),
						),
						obsidian: '1.15.1',
					}),
				).toBe(false);
			} finally {
				Object.assign(Platform, { isMobileApp: mobile, isDesktopApp: desktop });
			}
		},
	);
	it('preserves nested undefined and rejects sparse/malformed tagged arrays', () => {
		const value = {
			kind: 'object' as const,
			value: [['absent', { kind: 'undefined' as const }]] as [string, { kind: 'undefined' }][],
		};
		expect(validTaggedValue(value)).toBe(true);
		expect(formatPreviewValue(value)).toBe('{"absent": undefined}');
		expect(validTaggedValue({ kind: 'array', value: [['1000000000', { kind: 'null' }]] })).toBe(false);
	});
	it('normalizes without host execution, copies selected inputs and excludes extraneous references', () => {
		const source = input();
		Object.assign(source, { plugin: { secret: true }, context: { apiToken: 'do-not-transfer' } });
		const prepared = preparePreviewRun(source, 'request');
		expect(prepared.status).toBe('prepared');
		if (prepared.status !== 'prepared') return;
		expect(prepared.request.normalizedSource).toBe('return issue.fields.summary;');
		expect(JSON.stringify(prepared.request)).not.toMatch(/do-not-transfer|apiToken|plugin/);
		expect(prepared.request.input.issue).not.toBe(source.issue);
	});
	it('rejects source/input limits, accessors and unsupported values before transfer', () => {
		for (const source of [
			{ ...input(), source: 'x'.repeat(previewPolicy.sourceBytes + 1) },
			{ ...input(), issue: { value: 'x'.repeat(previewPolicy.inputBytes + 1) } },
			{
				...input(),
				issue: {
					get trap() {
						throw new Error('getter executed');
					},
				},
			},
			{ ...input(), issue: { value: BigInt(1) } },
			{ ...input(), issue: { value: new Date() } },
		])
			expect(preparePreviewRun(source, 'request').status).toBe('unsupported-input');
		expect(preparePreviewRun({ ...input(), source: '(issue) => {' }, 'request').status).toBe('expression-error');
	});
	it('does not execute input or syntax validation and never echoes private source in diagnostics', () => {
		const constructor = vi.spyOn(globalThis, 'Function').mockImplementation(() => {
			throw new Error('host execution');
		});
		try {
			expect(preparePreviewRun({ ...input(), source: 'globalThis.__previewExecution = 1' }, 'r').status).toBe(
				'prepared',
			);
			expect(constructor).not.toHaveBeenCalled();
		} finally {
			constructor.mockRestore();
		}
	});
});
describe('bounded correlated preview transport', () => {
	it('allocates and cancels initialization/execution deadlines in the supplied owner window', async () => {
		let id = 0;
		const active = new Set<number>();
		const timers = {
			setTimeout: vi.fn(() => {
				active.add(++id);
				return id;
			}),
			clearTimeout: vi.fn((timer?: number) => {
				if (timer !== undefined) active.delete(timer);
			}),
		} as unknown as Pick<Window, 'setTimeout' | 'clearTimeout'>;
		const mainTimer = vi.spyOn(window, 'setTimeout');
		try {
			const h = fixture(target, timers);
			await h.ready();
			expect(active.size).toBe(0);
			const pending = h.client.run(input());
			h.emit(1, { type: 'ready' });
			expect(active.size).toBe(1);
			h.client.dispose();
			expect((await pending).status).toBe('cancelled');
			expect(active.size).toBe(0);
			expect(timers.setTimeout).toHaveBeenCalledTimes(3);
			expect(mainTimer).not.toHaveBeenCalled();
		} finally {
			mainTimer.mockRestore();
		}
	});
	it('permits only the approved target and initializes without sending any expression', async () => {
		expect(approvedPreviewTarget(target)).toBe(true);
		expect(approvedPreviewTarget({ ...target, obsidian: '1.15.1' })).toBe(true);
		const current = fixture({ ...target, obsidian: '1.15.1', electron: '43.8.9' });
		await current.ready();
		expect(current.client.capability).toBe('available');
		for (const stamp of [
			{ ...target, desktop: false },
			{ ...target, platform: 'darwin' },
			{ ...target, obsidian: '1.10.1' },
			{ ...target, electron: '40.0.0' },
			{ ...target, electron: '43.8.9' },
			{ ...target, obsidian: '1.15.1', electron: '43.8.10' },
		]) {
			const h = fixture(stamp);
			expect(await h.client.check()).toBe(false);
			expect((await h.client.run(input())).status).toBe('unavailable');
			expect(h.spawn).not.toHaveBeenCalled();
		}
		const h = fixture();
		await h.ready();
		expect(h.workers[0].posted).toHaveLength(0);
		expect(h.workers[0].release).toHaveBeenCalledOnce();
	});
	it('uses a fresh worker, waits for ready and accepts only matching current intent', async () => {
		const h = fixture();
		await h.ready();
		const running = h.client.run(input());
		expect(h.workers[1].posted).toHaveLength(0);
		h.emit(1, { type: 'ready' });
		h.reply(1, { requestId: 'stale' });
		expect(h.client.isRunning()).toBe(true);
		h.reply(1);
		expect(await running).toMatchObject({ status: 'success', output: { kind: 'number', value: 0 } });
		expect(h.workers[1].worker.terminate).toHaveBeenCalledOnce();
		expect(h.workers[1].release).toHaveBeenCalledOnce();
	});
	it('cancels before starting another run and ignores a late result', async () => {
		const h = fixture();
		await h.ready();
		const old = h.client.run(input());
		h.emit(1, { type: 'ready' });
		const current = h.client.run({ ...input(), intent: { ...intent, expressionRevision: 4 } });
		expect((await old).status).toBe('cancelled');
		h.reply(1);
		h.emit(2, { type: 'ready' });
		h.reply(2);
		expect((await current).status).toBe('success');
	});
	it('separates cold-init and execution deadlines and disposes every binding', async () => {
		vi.useFakeTimers();
		const h = fixture();
		const checking = h.client.check();
		await vi.advanceTimersByTimeAsync(previewPolicy.initializationMs);
		expect(await checking).toBe(false);
		expect(h.workers[0].release).toHaveBeenCalledOnce();
		const h2 = fixture();
		await h2.ready();
		const running = h2.client.run(input());
		h2.emit(1, { type: 'ready' });
		await vi.advanceTimersByTimeAsync(previewPolicy.watchdogMs);
		expect((await running).status).toBe('timeout');
		expect(h2.workers[1].release).toHaveBeenCalledOnce();
		h2.client.dispose();
		expect((await h2.client.run(input())).status).toBe('unavailable');
	});
	it('rejects malformed or oversized worker output without rendering or logging it', async () => {
		const h = fixture();
		await h.ready();
		const p = h.client.run(input());
		h.emit(1, { type: 'ready' });
		h.reply(1, { output: { kind: 'string', value: 'x'.repeat(previewPolicy.outputBytes + 1) } });
		expect((await p).status).toBe('unavailable');
	});
});
