// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import type { AddressInfo, Socket } from 'node:net';
import {
	nodeMutationRequest,
	type MutationRequest,
	type MutationTransportOptions,
} from '../../../src/api/nodeMutationRequest';

interface ReceivedRequest {
	method: string | undefined;
	path: string | undefined;
	headers: IncomingMessage['headers'];
	body: string;
	socket: Socket;
	dripWrites: number;
}

interface Connection {
	socket: Socket;
	closed: Promise<void>;
}

let certificate: string;
let key: string;
let server: http.Server;
let tlsServer: https.Server;
let redirectServer: http.Server;
let origin: string;
let tlsOrigin: string;
let redirectOrigin: string;
let received: ReceivedRequest[];
let connections: Connection[];
let activeSockets: Set<Socket>;
let requestWaiters: Map<string, (request: ReceivedRequest) => void>;

async function listen(server: http.Server | https.Server, protocol = 'http'): Promise<string> {
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			server.off('error', reject);
			resolve();
		});
	});
	return `${protocol}://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function trackConnections(server: http.Server | https.Server): void {
	server.on('connection', (socket) => {
		activeSockets.add(socket);
		connections.push({
			socket,
			closed: new Promise<void>((resolve) =>
				socket.once('close', () => {
					activeSockets.delete(socket);
					resolve();
				}),
			),
		});
	});
}

function handle(request: IncomingMessage, response: ServerResponse): void {
	const entry: ReceivedRequest = {
		method: request.method,
		path: request.url,
		headers: request.headers,
		body: '',
		socket: request.socket,
		dripWrites: 0,
	};
	received.push(entry);
	request.setEncoding('utf8');
	request.on('data', (chunk: string) => {
		entry.body += chunk;
	});
	request.on('end', () => {
		if (entry.path === '/drop') {
			request.socket.destroy();
		} else if (entry.path === '/truncated') {
			response.writeHead(200, { 'Content-Length': '100' });
			response.end('short', () => request.socket.end());
		} else if (entry.path === '/headers-stall') {
			// Leave the real connection open without a response until the client's deadline.
		} else if (entry.path === '/stall') {
			response.writeHead(200, { 'Content-Length': '100' });
			response.write('short');
		} else if (entry.path === '/drip') {
			response.writeHead(200, { 'Content-Length': '10000' });
			response.write('start');
			const interval = setInterval(() => {
				entry.dripWrites++;
				response.write('x');
			}, 15);
			response.once('close', () => clearInterval(interval));
		} else if (entry.path?.startsWith('/redirect/')) {
			response.writeHead(Number(entry.path.split('/').at(-1)), {
				Location: `${redirectOrigin}/credential-target`,
			});
			response.end();
		} else {
			const status = /^\/\d+$/.test(entry.path ?? '') ? Number(entry.path!.slice(1)) : 200;
			response.writeHead(status, { 'Content-Type': 'application/json' });
			response.end(status === 204 ? undefined : JSON.stringify({ result: 'fixture' }));
		}
		requestWaiters.get(entry.path ?? '')?.(entry);
		requestWaiters.delete(entry.path ?? '');
	});
}

function nextRequest(path: string): Promise<ReceivedRequest> {
	return new Promise((resolve) => requestWaiters.set(path, resolve));
}

function send(path: string, changes: Partial<MutationRequest> = {}, options: MutationTransportOptions = {}) {
	return nodeMutationRequest(
		{
			url: origin + path,
			method: 'POST',
			headers: { Authorization: 'Bearer fixture-token', Cookie: 'fixture=session' },
			body: '{"value":"fixture"}',
			contentType: 'application/json',
			...changes,
		},
		options,
	);
}

async function expectAllConnectionsClosed(): Promise<void> {
	await Promise.all(connections.map(({ closed }) => closed));
	expect(activeSockets.size).toBe(0);
}

beforeAll(async () => {
	certificate = await readFile(new URL('../../fixtures/transport/tls-cert.pem', import.meta.url), 'utf8');
	key = await readFile(new URL('../../fixtures/transport/tls-key.pem', import.meta.url), 'utf8');
});

beforeEach(async () => {
	received = [];
	connections = [];
	activeSockets = new Set();
	requestWaiters = new Map();
	server = http.createServer(handle);
	tlsServer = https.createServer({ key, cert: certificate }, handle);
	redirectServer = http.createServer(handle);
	for (const item of [server, tlsServer, redirectServer]) trackConnections(item);
	origin = await listen(server);
	tlsOrigin = await listen(tlsServer, 'https');
	redirectOrigin = await listen(redirectServer);
});

afterEach(async () => {
	vi.restoreAllMocks();
	await Promise.all(
		[server, tlsServer, redirectServer].map(
			(item) =>
				new Promise<void>((resolve, reject) => {
					if (!item?.listening) {
						resolve();
						return;
					}
					item.close((error) => (error ? reject(error) : resolve()));
					item.closeAllConnections();
				}),
		),
	);
	await expectAllConnectionsClosed();
});

describe('single-attempt Node mutation HTTP contract', () => {
	it('accepts empty 204 and preserves client/server statuses with lazy JSON', async () => {
		const empty = await send('/204');
		expect(empty.status).toBe(204);
		expect(empty.text).toBe('');
		expect(() => empty.json).toThrow();
		for (const status of [400, 401, 403, 409, 429, 500, 502, 503]) {
			const result = await send(`/${status}`);
			expect(result.status).toBe(status);
			expect(result.json).toEqual({ result: 'fixture' });
		}
		expect(received.map(({ path }) => path)).toEqual([
			'/204',
			'/400',
			'/401',
			'/403',
			'/409',
			'/429',
			'/500',
			'/502',
			'/503',
		]);
	});

	it.each(['POST', 'PUT'])(
		'preserves exact %s headers, URL and UTF-8 body at the server boundary',
		async (method) => {
			const body = JSON.stringify({ value: 'Значение', fields: { priority: { id: '1' } } });
			const path = '/echo?fields=status%2Cpriority&expand=names';
			expect((await send(path, { method, body })).status).toBe(200);
			expect(received).toHaveLength(1);
			expect(received[0]).toMatchObject({
				method,
				path,
				body,
				headers: {
					authorization: 'Bearer fixture-token',
					cookie: 'fixture=session',
					'content-type': 'application/json',
				},
			});
		},
	);

	it.each(['POST', 'PUT'])(
		'never replays %s after the server consumes the body and drops the socket',
		async (method) => {
			await expect(send('/drop', { method })).rejects.toThrow('mutation-transport-error');
			expect(received).toHaveLength(1);
			expect(received[0]).toMatchObject({ method, path: '/drop', body: '{"value":"fixture"}' });
			await expectAllConnectionsClosed();
		},
	);

	it('rejects a truncated response rather than reporting its 200 header as success', async () => {
		await expect(send('/truncated')).rejects.toThrow(/mutation-response-(incomplete|error)/);
		expect(received).toHaveLength(1);
		await expectAllConnectionsClosed();
	});

	it.each(['/headers-stall', '/stall', '/drip'])('applies one absolute deadline through %s', async (path) => {
		const started = performance.now();
		await expect(send(path, {}, { timeoutMs: 150 })).rejects.toThrow('mutation-timeout');
		expect(performance.now() - started).toBeGreaterThanOrEqual(100);
		expect(performance.now() - started).toBeLessThan(1500);
		expect(received).toHaveLength(1);
		if (path === '/drip') expect(received[0].dripWrites).toBeGreaterThan(1);
		await expectAllConnectionsClosed();
	});

	it.each([301, 302, 303, 307, 308])(
		'does not follow HTTP %s or forward credentials/body to its target',
		async (status) => {
			const path = `/redirect/${status}`;
			expect((await send(path)).status).toBe(status);
			expect(received).toHaveLength(1);
			expect(received[0].path).toBe(path);
			expect(received.some(({ path }) => path === '/credential-target')).toBe(false);
		},
	);

	it('rejects an untrusted TLS certificate before any HTTP request and accepts the explicit fixture CA', async () => {
		await expect(send('/204', { url: `${tlsOrigin}/204` })).rejects.toThrow('mutation-transport-error');
		expect(received).toHaveLength(0);
		expect((await send('/204', { method: 'PUT', url: `${tlsOrigin}/204` }, { ca: certificate })).status).toBe(204);
		expect(received).toHaveLength(1);
		expect(received[0].method).toBe('PUT');
	});

	it('enforces certificate verification even when the ambient insecure TLS flag is set', async () => {
		const previous = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
		process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
		try {
			await expect(send('/204', { url: `${tlsOrigin}/204` })).rejects.toThrow('mutation-transport-error');
			expect(received).toHaveLength(0);
		} finally {
			if (previous === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
			else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previous;
		}
	});

	it('does not open a connection for an already aborted signal', async () => {
		const controller = new AbortController();
		controller.abort();
		await expect(send('/204', {}, { signal: controller.signal })).rejects.toThrow('mutation-aborted');
		expect(received).toHaveLength(0);
		expect(connections).toHaveLength(0);
	});

	it('cancels an in-flight response and removes its abort listener without leaking a socket', async () => {
		const controller = new AbortController();
		const removed = vi.spyOn(controller.signal, 'removeEventListener');
		const arrival = nextRequest('/stall');
		const result = expect(send('/stall', {}, { signal: controller.signal })).rejects.toThrow('mutation-aborted');
		await arrival;
		controller.abort();
		await result;
		expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
		expect(received).toHaveLength(1);
		await expectAllConnectionsClosed();
	});

	it('removes its abort listener when a request completes successfully', async () => {
		const controller = new AbortController();
		const removed = vi.spyOn(controller.signal, 'removeEventListener');
		expect((await send('/204', {}, { signal: controller.signal })).status).toBe(204);
		expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
		await expectAllConnectionsClosed();
	});

	it.each([{ method: 'GET' }, { method: 'DELETE' }, { url: 'ftp://127.0.0.1/resource' }, { url: 'not a URL' }])(
		'rejects invalid request input before network activity: %o',
		async (changes) => {
			await expect(async () => send('/204', changes)).rejects.toThrow();
			expect(received).toHaveLength(0);
			expect(connections).toHaveLength(0);
		},
	);

	it('rejects URL credentials before network activity', async () => {
		await expect(send('/204', { url: origin.replace('://', '://fixture:secret@') + '/204' })).rejects.toThrow(
			'invalid-mutation-url',
		);
		expect(received).toHaveLength(0);
		expect(connections).toHaveLength(0);
	});

	it('bounds a response body and closes the rejected connection', async () => {
		await expect(send('/200', {}, { maxResponseBytes: 4 })).rejects.toThrow('mutation-response-too-large');
		expect(received).toHaveLength(1);
		await expectAllConnectionsClosed();
	});

	it('uses separate sockets even with a primed real global keep-alive pool', async () => {
		const previous = http.globalAgent;
		const sharedPool = new http.Agent({ keepAlive: true, maxSockets: 1 });
		http.globalAgent = sharedPool;
		try {
			await new Promise<void>((resolve, reject) => {
				const prime = http.get(`${origin}/prime`, (response) => {
					response.resume();
					response.once('error', reject);
					response.once('end', resolve);
				});
				prime.once('error', reject);
			});
			expect(received).toHaveLength(1);
			expect(received[0].socket.destroyed).toBe(false);
			await send('/204');
			await send('/204');
			expect(received).toHaveLength(3);
			expect(new Set(received.map(({ socket }) => socket)).size).toBe(3);
			expect(received[0].socket.destroyed).toBe(false);
		} finally {
			http.globalAgent = previous;
			sharedPool.destroy();
		}
		await expectAllConnectionsClosed();
	});
});
