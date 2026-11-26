import type { ClientRequest, IncomingMessage } from 'http';

export interface MutationRequest {
	url: string;
	method: string;
	headers: Record<string, string>;
	body?: string;
	contentType?: string;
}
export interface MutationResponse {
	status: number;
	text: string;
	readonly json: unknown;
}
export interface MutationTransportOptions {
	timeoutMs?: number;
	maxResponseBytes?: number;
	ca?: string;
	signal?: AbortSignal;
}

export function nodeMutationRequest(
	params: MutationRequest,
	options: MutationTransportOptions = {},
): Promise<MutationResponse> {
	const url = new URL(params.url);
	if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
		return Promise.reject(new Error('invalid-mutation-url'));
	if (!['POST', 'PUT'].includes(params.method.toUpperCase()))
		return Promise.reject(new Error('invalid-mutation-method'));
	// eslint-disable-next-line @typescript-eslint/no-require-imports -- Keep Node modules out of mobile module loading.
	const transport: typeof import('http') = require(url.protocol === 'https:' ? 'https' : 'http');
	return new Promise((resolve, reject) => {
		let request: ClientRequest | undefined;
		let response: IncomingMessage | undefined;
		let settled = false;
		let length = 0;
		const chunks: Buffer[] = [];
		const finish = (error?: string): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			options.signal?.removeEventListener('abort', abort);
			if (error) {
				reject(new Error(error));
				response?.destroy();
				request?.destroy();
			} else {
				const text = Buffer.concat(chunks).toString('utf8');
				resolve({
					status: response!.statusCode!,
					text,
					get json() {
						return JSON.parse(text) as unknown;
					},
				});
			}
		};
		const abort = (): void => finish('mutation-aborted');
		const timer = setTimeout(() => finish('mutation-timeout'), options.timeoutMs ?? 15000);
		if (options.signal?.aborted) {
			finish('mutation-aborted');
			return;
		}
		options.signal?.addEventListener('abort', abort, { once: true });
		try {
			request = transport.request(
				url,
				{
					method: params.method.toUpperCase(),
					headers: {
						...(params.contentType ? { 'Content-Type': params.contentType } : {}),
						...params.headers,
					},
					agent: false,
					...(url.protocol === 'https:' ? { rejectUnauthorized: true } : {}),
					...(options.ca ? { ca: options.ca } : {}),
				},
				(incoming) => {
					response = incoming;
					incoming.on('data', (chunk: Buffer) => {
						length += chunk.length;
						if (length > (options.maxResponseBytes ?? 65536)) finish('mutation-response-too-large');
						else chunks.push(chunk);
					});
					incoming.once('aborted', () => finish('mutation-response-incomplete'));
					incoming.once('error', () => finish('mutation-response-error'));
					incoming.once('close', () => {
						if (!incoming.complete) finish('mutation-response-incomplete');
					});
					incoming.once('end', () =>
						finish(incoming.complete && incoming.statusCode ? undefined : 'mutation-response-incomplete'),
					);
				},
			);
			request.once('error', () => finish('mutation-transport-error'));
			request.end(params.body);
		} catch {
			finish('mutation-transport-error');
		}
	});
}
