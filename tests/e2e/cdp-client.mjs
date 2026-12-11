/**
 * Minimal CDP client for Obsidian. No external dependencies.
 * Works with Node 22 (global fetch + WebSocket).
 */

export function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchPage(port, targetUrl, targetId) {
	const response = await fetch(`http://127.0.0.1:${port}/json/list`);
	if (!response.ok) throw new Error(`CDP HTTP ${response.status}`);
	const targets = await response.json();
	return (
		targets.find(
			(target) =>
				target.type === 'page' &&
				(targetId
					? target.id === targetId
					: targetUrl
						? target.url === targetUrl
						: target.url.includes('index.html')),
		) ?? null
	);
}

export async function waitForCdp(port, timeoutMs = 30000, targetUrl, targetId) {
	const started = Date.now();
	while (Date.now() - started < timeoutMs) {
		try {
			const page = await fetchPage(port, targetUrl, targetId);
			if (page?.webSocketDebuggerUrl) return page;
		} catch {
			// app is still starting
		}
		await delay(300);
	}
	throw new Error(`CDP page not found on port ${port}`);
}

export async function connect(port, options = {}) {
	const page = await waitForCdp(port, options.timeoutMs ?? 30000, options.targetUrl, options.targetId);
	const ws = new WebSocket(page.webSocketDebuggerUrl);
	let seq = 0;
	const pending = new Map();

	ws.onmessage = (event) => {
		const message = JSON.parse(event.data);
		if (!message.id || !pending.has(message.id)) return;
		const { resolve, reject } = pending.get(message.id);
		pending.delete(message.id);
		if (message.error) reject(new Error(JSON.stringify(message.error)));
		else resolve(message.result);
	};

	await new Promise((resolve, reject) => {
		ws.onopen = resolve;
		ws.onerror = reject;
	});

	const send = (method, params = {}, timeoutMs = 15000) => {
		const id = ++seq;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				pending.delete(id);
				reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
			}, timeoutMs);
			pending.set(id, {
				resolve: (value) => {
					clearTimeout(timer);
					resolve(value);
				},
				reject: (error) => {
					clearTimeout(timer);
					reject(error);
				},
			});
			ws.send(JSON.stringify({ id, method, params }));
		});
	};

	const evaluate = async (expression) => {
		const result = await send('Runtime.evaluate', {
			expression,
			awaitPromise: true,
			returnByValue: true,
			userGesture: true,
		});
		if (result.exceptionDetails) {
			const description =
				result.exceptionDetails.exception?.description ||
				result.exceptionDetails.text ||
				'Runtime.evaluate failed';
			throw new Error(description);
		}
		return result.result?.value;
	};

	const waitFor = async (expression, timeout = 8000) => {
		const started = Date.now();
		let lastError = null;
		while (Date.now() - started < timeout) {
			try {
				// Runtime.evaluate already awaits promises. Coerce its resolved value,
				// not the Promise object (which would make async false pass instantly).
				if (await evaluate(`(async()=>Boolean(await (${expression})))()`)) return true;
				lastError = null;
			} catch (error) {
				lastError = error;
			}
			await delay(150);
		}
		throw new Error(
			`Timed out waiting for: ${expression}${lastError ? ` (last error: ${lastError.message})` : ''}`,
		);
	};

	return {
		ws,
		page,
		send,
		evaluate,
		waitFor,
		close: () => ws.close(),
	};
}
