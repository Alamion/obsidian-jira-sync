import { initializeGuest, runGuest } from './guest';
import { previewPolicyRevision } from './policy';
import type { PreviewRequest } from './protocol';

declare const __MAPPING_HELPER_REVISION__: string;
const scope = self as unknown as {
	postMessage(value: unknown): void;
	onmessage: ((event: MessageEvent) => void) | null;
};
initializeGuest().then(
	() => scope.postMessage({ type: 'ready' }),
	() => scope.postMessage({ type: 'unavailable' }),
);
scope.onmessage = ({ data }: MessageEvent<{ type?: string; request?: PreviewRequest }>) => {
	const request = data?.request;
	if (
		data?.type !== 'run' ||
		!request ||
		typeof request.normalizedSource !== 'string' ||
		request.intent?.policyRevision !== previewPolicyRevision ||
		request.intent.helperRevision !== __MAPPING_HELPER_REVISION__
	) {
		scope.postMessage({ type: 'unavailable' });
		return;
	}
	void runGuest(request)
		.then((result) => {
			scope.postMessage({ type: 'result', requestId: request.requestId, intent: request.intent, ...result });
		})
		.catch(() => {
			scope.postMessage({
				type: 'result',
				requestId: request.requestId,
				intent: request.intent,
				status: 'unavailable',
				diagnostic: 'engine-unavailable',
			});
		});
};
