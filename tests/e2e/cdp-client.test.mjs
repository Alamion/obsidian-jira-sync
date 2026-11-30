import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connect } from './cdp-client.mjs';

test('CDP waits for resolved async predicates, including false and rejected values', async (t) => {
	t.mock.method(globalThis, 'fetch', async () => ({
		ok: true,
		json: async () => [{ type: 'page', url: 'index.html', webSocketDebuggerUrl: 'ws://fixture' }],
	}));
	t.mock.method(globalThis, 'WebSocket', function () {
		const socket = {
			close() {},
			send(raw) {
				const { id, params } = JSON.parse(raw);
				Promise.resolve().then(async () => {
					try {
						const value = await (0, eval)(params.expression);
						socket.onmessage({ data: JSON.stringify({ id, result: { result: { value } } }) });
					} catch (error) {
						socket.onmessage({
							data: JSON.stringify({ id, result: { exceptionDetails: { text: error.message } } }),
						});
					}
				});
			},
		};
		queueMicrotask(() => socket.onopen());
		return socket;
	});
	const client = await connect(12345);
	try {
		globalThis.__cdpPredicateCalls = 0;
		await client.waitFor('(async()=>++globalThis.__cdpPredicateCalls >= 2)()', 1000);
		assert.equal(globalThis.__cdpPredicateCalls, 2);
		await assert.rejects(client.waitFor('Promise.resolve(false)', 30), /Timed out waiting/);
		await assert.rejects(client.waitFor('Promise.reject(new Error("fixture rejected"))', 30), /fixture rejected/);
		await client.waitFor('true');
		await client.waitFor('(()=>{const value={};value.self=value;return value;})()');
	} finally {
		delete globalThis.__cdpPredicateCalls;
		client.close();
	}
});
