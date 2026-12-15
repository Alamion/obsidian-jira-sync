import { apiVersion, Platform } from 'obsidian';
import { previewPolicy } from './policy';
import { previewWorkerSource } from './embedded';
import { preparePreviewRun } from './prepare';
import { validRelatedTrace, relatedFailureCodes } from '../../../tools/relatedMappingContext';
import type { RelatedFailureCode } from '../../../interfaces/relatedIssueMapping';
import {
	validTaggedValue,
	type PreviewRequest,
	type PreviewResult,
	type PreviewRun,
	type PreviewStatus,
} from './protocol';

export interface PreviewTarget {
	desktop: boolean;
	platform: string;
	obsidian: string;
	electron: string;
	android?: string;
	webview?: string;
}
export interface PreviewWorkerBinding {
	worker: {
		onmessage: ((event: MessageEvent) => void) | null;
		onerror: ((event: ErrorEvent) => void) | null;
		postMessage(value: unknown): void;
		terminate(): void;
	};
	release(): void;
}
export function approvedPreviewTarget(target: PreviewTarget): boolean {
	return (
		(target.desktop &&
			target.platform === 'linux' &&
			((['1.12.7', '1.15.1'].includes(target.obsidian) && target.electron === '39.8.3') ||
				(target.obsidian === '1.15.1' && target.electron === '43.8.9'))) ||
		(!target.desktop &&
			target.platform === 'android' &&
			target.obsidian === '1.15.1' &&
			target.android === '16' &&
			(target.webview === '158.0.8127.92' || target.webview === '159.0.8154.58') &&
			target.electron === '')
	);
}
export function currentPreviewTarget(view: Window): PreviewTarget {
	const agent = view.navigator.userAgent;
	const android = Platform.isMobileApp && /Android ([\d.]+)/.exec(agent)?.[1];
	return {
		desktop: Platform.isDesktopApp,
		obsidian: apiVersion,
		platform: android ? 'android' : /Linux/.test(agent) ? 'linux' : 'unverified',
		electron: /Electron\/([\d.]+)/.exec(agent)?.[1] ?? '',
		...(android ? { android, webview: /; wv\).*Chrome\/([\d.]+)/.exec(agent)?.[1] ?? '' } : {}),
	};
}
export function browserPreviewBinding(
	view: Window & Pick<typeof window, 'URL' | 'Blob' | 'Worker'>,
): PreviewWorkerBinding {
	const url = view.URL.createObjectURL(new view.Blob([previewWorkerSource], { type: 'text/javascript' }));
	try {
		return { worker: new view.Worker(url), release: () => view.URL.revokeObjectURL(url) };
	} catch (error) {
		view.URL.revokeObjectURL(url);
		throw error;
	}
}

/** Dedicated Worker per check/run; it receives only the bounded request, never plugin state. */
export class MappingPreviewClient {
	capability: 'checking' | 'available' | 'unavailable';
	private sequence = 0;
	private disposed = false;
	private active?: { finish(result: PreviewResult): void };
	constructor(
		private target: PreviewTarget,
		private spawn: () => PreviewWorkerBinding = () => browserPreviewBinding(window),
		private readonly timers: Pick<Window, 'setTimeout' | 'clearTimeout'> = window,
	) {
		this.capability = approvedPreviewTarget(target) ? 'checking' : 'unavailable';
	}

	async check(): Promise<boolean> {
		if (this.disposed || !approvedPreviewTarget(this.target)) return false;
		if (this.capability === 'available') return true;
		const result = await this.launch(null);
		this.capability = result.diagnostic === 'engine-ready' && !this.disposed ? 'available' : 'unavailable';
		return this.capability === 'available';
	}

	run(input: PreviewRun): Promise<PreviewResult> {
		this.cancel();
		if (this.disposed || this.capability !== 'available' || !approvedPreviewTarget(this.target))
			return Promise.resolve({ status: 'unavailable', diagnostic: 'target-or-engine-unavailable' });
		const prepared = preparePreviewRun(input, `${input.intent.sessionId}:${++this.sequence}`);
		if (prepared.status !== 'prepared') return Promise.resolve(prepared);
		return this.launch(prepared.request);
	}

	private launch(request: PreviewRequest | null): Promise<PreviewResult> {
		this.cancel();
		return new Promise((resolve) => {
			let binding: PreviewWorkerBinding | undefined,
				started = false;
			let timer: number;
			const active = {
				finish: (result: PreviewResult): void => {
					if (this.active !== active) return;
					this.timers.clearTimeout(timer);
					binding?.worker.terminate();
					binding?.release();
					this.active = undefined;
					if (result.status === 'unavailable' && result.diagnostic !== 'engine-ready')
						this.capability = 'unavailable';
					resolve(result);
				},
			};
			this.active = active;
			timer = this.timers.setTimeout(
				() => active.finish({ status: 'unavailable', diagnostic: 'initialization-timeout' }),
				previewPolicy.initializationMs,
			);
			try {
				binding = this.spawn();
				binding.worker.onerror = () =>
					active.finish({ status: 'unavailable', diagnostic: 'engine-unavailable' });
				binding.worker.onmessage = ({ data }: MessageEvent<unknown>) => {
					if (this.active !== active || !data || typeof data !== 'object') return;
					const frame = data as Record<string, unknown>;
					if (frame.type === 'unavailable') {
						active.finish({ status: 'unavailable', diagnostic: 'engine-unavailable' });
						return;
					}
					if (frame.type === 'ready' && !started) {
						started = true;
						this.timers.clearTimeout(timer);
						if (!request) {
							active.finish({ status: 'unavailable', diagnostic: 'engine-ready' });
							return;
						}
						timer = this.timers.setTimeout(
							() =>
								active.finish({
									status: 'timeout',
									intent: request.intent,
									diagnostic: 'execution-watchdog',
								}),
							previewPolicy.watchdogMs,
						);
						try {
							binding!.worker.postMessage({ type: 'run', request });
						} catch {
							active.finish({ status: 'unavailable', diagnostic: 'transfer-unavailable' });
						}
						return;
					}
					if (!started || !request || frame.type !== 'result' || frame.requestId !== request.requestId)
						return;
					const intent = frame.intent;
					if (
						!intent ||
						typeof intent !== 'object' ||
						!Object.entries(request.intent).every(
							([key, value]) => (intent as Record<string, unknown>)[key] === value,
						)
					)
						return;
					const statuses: PreviewStatus[] = [
						'success',
						'expression-error',
						'related-error',
						'timeout',
						'memory-limit',
						'output-limit',
						'unsupported-input',
						'unsupported-output',
						'cancelled',
						'unavailable',
					];
					if (
						!statuses.includes(frame.status as PreviewStatus) ||
						(frame.status === 'success' && !validTaggedValue(frame.output)) ||
						(frame.trace !== undefined && !validRelatedTrace(frame.trace)) ||
						(frame.status === 'related-error' &&
							(!relatedFailureCodes.includes(frame.relatedFailure as RelatedFailureCode) ||
								!validRelatedTrace(frame.trace) ||
								frame.trace.failure !== frame.relatedFailure)) ||
						(frame.diagnostic !== undefined &&
							(typeof frame.diagnostic !== 'string' || frame.diagnostic.length > 500))
					) {
						active.finish({ status: 'unavailable', diagnostic: 'invalid-worker-response' });
						return;
					}
					active.finish({
						status: frame.status as PreviewStatus,
						intent: request.intent,
						...(frame.status === 'success' ? { output: frame.output as PreviewResult['output'] } : {}),
						diagnostic: typeof frame.diagnostic === 'string' ? frame.diagnostic : undefined,
						...(validRelatedTrace(frame.trace) ? { trace: frame.trace } : {}),
						...(frame.status === 'related-error'
							? { relatedFailure: frame.relatedFailure as RelatedFailureCode }
							: {}),
						elapsedMs:
							typeof frame.elapsedMs === 'number' && Number.isFinite(frame.elapsedMs)
								? frame.elapsedMs
								: undefined,
					});
				};
			} catch {
				active.finish({ status: 'unavailable', diagnostic: 'engine-unavailable' });
			}
		});
	}
	cancel(): void {
		this.active?.finish({ status: 'cancelled' });
	}
	isRunning(): boolean {
		return Boolean(this.active);
	}
	dispose(): void {
		this.disposed = true;
		this.cancel();
		this.capability = 'unavailable';
	}
}
