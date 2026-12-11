import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { connect, waitForCdp } from './cdp-client.mjs';
import { captureExternalOpens, createBoardHelpers } from './board/helpers.mjs';

test('native popout opt-in delegates only about:blank and keeps external navigation captured', () => {
	const delegated = [];
	const shell = { openExternal() {}, openPath() {} };
	const window = {
		require: () => ({ shell }),
		open: (...args) => {
			delegated.push(args);
			return {};
		},
	};
	runInNewContext(`(${captureExternalOpens.toString()})()`, {
		window,
		document: { addEventListener() {}, removeEventListener() {} },
		console: { error() {} },
	});
	assert.equal(window.open('about:blank'), null);
	window.__boardExternalCapture.allowInternalPopout = true;
	assert.equal(window.open('https://outside.invalid'), null);
	assert.equal(window.open('file:///etc/passwd'), null);
	assert.ok(window.open('about:blank'));
	assert.deepEqual(delegated, [['about:blank']]);
});

test('CDP selects an owned popout by ID even when page URLs are identical', async (t) => {
	t.mock.method(globalThis, 'fetch', async () => ({
		ok: true,
		json: async () => [
			{ type: 'page', id: 'main', url: 'index.html', webSocketDebuggerUrl: 'ws://fixture/main' },
			{ type: 'page', id: 'owned-popout', url: 'index.html', webSocketDebuggerUrl: 'ws://fixture/popout' },
		],
	}));
	assert.equal((await waitForCdp(12345, 1000, undefined, 'owned-popout')).id, 'owned-popout');
});

test('native helpers reject a newer bundled host before installing renderer capture or running a suite', async () => {
	const expressions = [];
	const client = {
		send: async () => {},
		waitFor: async () => {},
		evaluate: async (expression) => {
			expressions.push(expression);
			return '1.12.7';
		},
	};
	await assert.rejects(
		createBoardHelpers(client, {
			jiraUrl: 'http://127.0.0.1:19090',
			expectedHostVersion: '1.10.3',
		}),
		/Compatibility run must keep the requested Obsidian version/,
	);
	assert.deepEqual(expressions, ["require('electron').ipcRenderer.sendSync('version')"]);
});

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
