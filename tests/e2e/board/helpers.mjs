import assert from 'node:assert/strict';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { connect, delay } from '../cdp-client.mjs';
import { assertLoopbackUrl } from '../fake-jira.mjs';

/** Runs only in the isolated renderer. Fail closed if the Electron opener cannot be captured. */
export function captureExternalOpens() {
	if (window.__boardExternalCapture) return true;
	const shell = window.require('electron').shell;
	const destinations = [];
	const originals = new Map();
	const errors = [];
	const originalError = console.error;
	console.error = (...args) => {
		errors.push(args.map((value) => (value instanceof Error ? value.stack : String(value))).join(' '));
		originalError.apply(console, args);
	};
	for (const name of ['openExternal', 'openPath']) {
		const original = shell[name];
		if (typeof original !== 'function') throw new Error(`Cannot capture Electron ${name}`);
		const replacement = (destination) => {
			destinations.push({ kind: name, destination: String(destination) });
			return Promise.resolve(name === 'openPath' ? '' : undefined);
		};
		shell[name] = replacement;
		if (shell[name] !== replacement) throw new Error(`Electron ${name} is not replaceable`);
		originals.set(name, original);
	}
	const originalOpen = window.open;
	window.open = (destination, ...args) => {
		destinations.push({ kind: 'window.open', destination: String(destination) });
		// Native Obsidian popouts bootstrap an about:blank window. Only an explicit,
		// short-lived fixture opt-in may delegate that exact URL; HTTP stays captured.
		if (window.__boardExternalCapture?.allowInternalPopout === true && String(destination) === 'about:blank')
			return originalOpen.call(window, destination, ...args);
		return null;
	};
	const listener = (event) => {
		const anchor = event.target.closest?.('a[href]');
		if (!anchor || event.defaultPrevented) return;
		const destination = anchor.href;
		if (/^https?:/i.test(destination)) {
			event.preventDefault();
			destinations.push({ kind: 'anchor', destination });
		}
	};
	document.addEventListener('click', listener);
	window.__boardExternalCapture = {
		destinations,
		errors,
		allowInternalPopout: false,
		restore() {
			for (const [name, original] of originals) shell[name] = original;
			window.open = originalOpen;
			console.error = originalError;
			document.removeEventListener('click', listener);
			delete window.__boardExternalCapture;
		},
	};
	return true;
}

/** Real CDP input and read-only assertions; all mutations are explicit fixture/fault operations. */
export async function createBoardHelpers(
	initialClient,
	{ jiraUrl, vaultPath, restartDirectory, port, check, expectedHostVersion } = {},
) {
	const origin = assertLoopbackUrl(jiraUrl).origin;
	let client = initialClient;
	const assertHostVersion = async () => {
		if (!expectedHostVersion) return;
		const actual = await client.evaluate(`require('electron').ipcRenderer.sendSync('version')`);
		assert.equal(actual, expectedHostVersion, 'Compatibility run must keep the requested Obsidian version');
	};
	const settlePluginEnablement = async () => {
		const expected = await client.evaluate(`(async()=>{
			const plugins=app.plugins;
			plugins.requestSaveConfig?.cancel?.();
			await plugins.saveConfig();
			return [...plugins.enabledPlugins].sort();
		})()`);
		const started = Date.now();
		while (true) {
			try {
				const saved = JSON.parse(await readFile(join(vaultPath, '.obsidian/community-plugins.json'), 'utf8'));
				if (JSON.stringify(saved.sort()) === JSON.stringify(expected)) return;
			} catch (error) {
				if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
			}
			assert(Date.now() - started < 10000, 'Core plugin enablement was not durably saved before reload/restart');
			await delay(50);
		}
	};
	const reload = async (readyExpression) => {
		// Do not interrupt Obsidian's deferred core preference writer and turn a
		// restart fixture into an empty community-plugins.json / disabled plugin.
		// This does not flush, repair or replay any plugin safety/recovery store.
		await settlePluginEnablement();
		const token = `${process.pid}-${Date.now()}-${Math.random()}`;
		await client.evaluate(`window.__boardReloadDocument = ${JSON.stringify(token)}`);
		await client.send('Page.reload');
		// Physical gestures and animation frames require a foreground page in the private Xvfb display.
		await client.send('Page.bringToFront');
		try {
			await client.waitFor(
				`window.__boardReloadDocument !== ${JSON.stringify(token)} && (${readyExpression})`,
				30000,
			);
		} catch (error) {
			const state = await client.evaluate(`({
				errors:window.__boardExternalCapture?.errors,
				enabled:typeof app!=='undefined'?[...app.plugins.enabledPlugins]:null,
				trusted:typeof app!=='undefined'?app.plugins.isEnabled():null
			})`);
			throw new Error(error.message + '; reload state=' + JSON.stringify(state));
		}
		await assertHostVersion();
	};
	const captureScript = `(${captureExternalOpens.toString()})()`;
	const preloadScript = `(() => {
		const install = () => { if (typeof window.require !== 'function') return false; ${captureScript}; return true; };
		if (!install()) { const timer = setInterval(() => { if (install()) clearInterval(timer); }, 0); }
	})()`;
	const installCapture = async () => {
		await client.send('Runtime.enable');
		await client.send('Page.enable');
		await client.send('Emulation.setFocusEmulationEnabled', { enabled: true });
		await client.waitFor(`typeof window.require === 'function' && typeof app !== 'undefined' && app.vault`);
		await assertHostVersion();
		await client.evaluate(captureScript);
		await client.send('Page.addScriptToEvaluateOnNewDocument', { source: preloadScript });
		const locale = process.env.E2E_LOCALE ?? 'en';
		assert(['en', 'ru'].includes(locale), 'E2E_LOCALE must select a supported native fixture locale');
		await client.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
		// Reload after installing the preload hook so plugin imports cannot retain an uncaptured opener.
		await reload(
			`typeof app !== 'undefined' && app.workspace.layoutReady && Boolean(app.plugins?.plugins['jira-sync']) && Boolean(window.__boardExternalCapture)`,
		);
		await client.send('Emulation.setDeviceMetricsOverride', {
			width: Number(process.env.E2E_VIEWPORT_WIDTH ?? 1920),
			height: Number(process.env.E2E_VIEWPORT_HEIGHT ?? 1080),
			deviceScaleFactor: 1,
			mobile: false,
		});
		await client.evaluate('new Promise(resolve => requestAnimationFrame(() => resolve(true)))');
	};
	await installCapture();
	const evaluate = (expression) => client.evaluate(expression);
	const waitFor = (expression, timeout) => client.waitFor(expression, timeout);
	const layoutFiles = (layout) => {
		const leaves = (node) =>
			node?.type === 'leaf'
				? [{ id: node.id, type: node.state?.type, file: node.state?.state?.file ?? null }]
				: (node?.children ?? []).flatMap(leaves);
		return { active: layout.active, leaves: leaves(layout.main) };
	};
	const saveLayout = async () => {
		const expected = await evaluate(`(async () => {
			const expected = (${layoutFiles.toString()})(app.workspace.getLayout());
			app.workspace.requestSaveLayout();
			await app.workspace.requestSaveLayout.run();
			return expected;
		})()`);
		const started = Date.now();
		while (true) {
			try {
				const saved = JSON.parse(await readFile(join(vaultPath, '.obsidian/workspace.json'), 'utf8'));
				if (JSON.stringify(layoutFiles(saved)) === JSON.stringify(expected)) return;
			} catch (error) {
				if (error.code !== 'ENOENT') throw error;
			}
			assert(Date.now() - started < 15000, 'Current workspace files were not durably saved before restart');
			await delay(150);
		}
	};
	const bounds = async (selector) => {
		await waitFor(`document.querySelector(${JSON.stringify(selector)})`);
		const result = await evaluate(`(async () => {
			const el = document.querySelector(${JSON.stringify(selector)});
			el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
			await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			// Bases may replace a control during those query/paint frames; measure the current node.
			const current = document.querySelector(${JSON.stringify(selector)});
			if (!current) return null;
			const rect = current.getBoundingClientRect();
			return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width, height: rect.height };
		})()`);
		assert(result.width > 0 && result.height > 0, `Element has no visible bounds: ${selector}`);
		return result;
	};
	const click = async (selector) => {
		await bounds(selector);
		const visiblePoint = `(() => {
			const el = document.querySelector(${JSON.stringify(selector)});
			if (!el) return null;
			let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
			for (let parent = el.parentElement; parent; parent = parent.parentElement) {
				const style = getComputedStyle(parent), r = parent.getBoundingClientRect();
				if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
					left = Math.max(left, r.left + parent.clientLeft);
					right = Math.min(right, r.left + parent.clientLeft + parent.clientWidth);
				}
				if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
					top = Math.max(top, r.top + parent.clientTop);
					bottom = Math.min(bottom, r.top + parent.clientTop + parent.clientHeight);
				}
			}
			for (const r of el.getClientRects()) {
				const l = Math.max(left, r.left), t = Math.max(top, r.top);
				const w = Math.min(right, r.right) - l, h = Math.min(bottom, r.bottom) - t;
				if (w <= 0 || h <= 0) continue;
				const x = l + w / 2, y = t + h / 2;
				if (el.contains(document.elementFromPoint(x, y))) return { x, y };
			}
			return null;
		})()`;
		await waitFor(visiblePoint);
		const { x, y } = await evaluate(visiblePoint);
		await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
		await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
		await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
	};
	const gesture = async (
		handle,
		destination,
		{
			touch = false,
			holdMs = touch ? 600 : 200,
			steps = 20,
			permissionExpression,
			cancel = false,
			onReady,
			bodyDrag = false,
			startAt,
			targetEdge,
			beforeRelease,
		} = {},
	) => {
		assert(Number.isInteger(steps) && steps > 0, 'Gesture requires positive steps');
		// Resolve both after scrolling; target discovery must not invalidate the handle coordinates.
		await bounds(destination);
		const handleBounds = await bounds(handle);
		const start = startAt ? await startAt() : handleBounds;
		if (bodyDrag && !startAt) {
			start.x -= start.width / 2 - 6;
			start.y += start.height / 2 - 6;
		}
		const target = await evaluate(
			`(() => { const r = document.querySelector(${JSON.stringify(destination)}).getBoundingClientRect(); return { x: ${JSON.stringify(targetEdge)}==='left'?r.left+1:${JSON.stringify(targetEdge)}==='right'?r.right-1:${JSON.stringify(targetEdge)}==='gap'?r.right+6:r.x + r.width / 2, y: ${JSON.stringify(targetEdge)}==='below'?r.bottom+40:${JSON.stringify(targetEdge)}==='top'?r.top+4:${JSON.stringify(targetEdge)}==='bottom'?r.bottom-4:r.y + Math.min(r.height / 2, 60) }; })()`,
		);
		if (touch) await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
		const dispatch = async (phase, point) => {
			if (touch)
				await client.send('Input.dispatchTouchEvent', {
					type:
						phase === 'start'
							? 'touchStart'
							: phase === 'move'
								? 'touchMove'
								: cancel
									? 'touchCancel'
									: 'touchEnd',
					touchPoints: phase === 'end' ? [] : [{ x: point.x, y: point.y, id: 1 }],
				});
			else
				await client.send('Input.dispatchMouseEvent', {
					type: phase === 'start' ? 'mousePressed' : phase === 'move' ? 'mouseMoved' : 'mouseReleased',
					x: point.x,
					y: point.y,
					button: 'left',
					buttons: phase === 'end' ? 0 : 1,
					clickCount: phase === 'move' ? 0 : 1,
				});
		};
		let dropStartedAt;
		await dispatch('start', start);
		try {
			await delay(holdMs);
			await dispatch('move', { x: start.x + 8, y: start.y + 8 });
			if (bodyDrag && permissionExpression) {
				await dispatch('move', target);
				await delay(60);
			}
			if (permissionExpression) await waitFor(permissionExpression, 15000);
			if (bodyDrag && permissionExpression) {
				await dispatch('move', { x: start.x + 8, y: start.y + 8 });
				await delay(60);
			}
			await onReady?.({ start, target });
			for (let step = 1; step <= steps; step++) {
				await dispatch('move', {
					x: start.x + ((target.x - start.x) * step) / steps,
					y: start.y + ((target.y - start.y) * step) / steps,
				});
				await delay(16);
			}
			await beforeRelease?.();
			if (cancel && !touch)
				await client.send('Input.dispatchKeyEvent', {
					type: 'keyDown',
					key: 'Escape',
					code: 'Escape',
					windowsVirtualKeyCode: 27,
				});
		} finally {
			dropStartedAt = Date.now();
			await dispatch('end', target);
			if (touch) await client.send('Emulation.setTouchEmulationEnabled', { enabled: false });
		}
		return { dropStartedAt };
	};
	const jiraRequest = async (path, options = {}) => {
		assert(path.startsWith('/') && !path.startsWith('//'), 'Fixture request must use a relative path');
		const url = new URL(origin + path);
		assert.equal(url.origin, origin);
		const response = await fetch(url, { ...options, redirect: 'error' });
		assert(response.ok, `Fixture HTTP ${response.status}`);
		return response.status === 204 ? null : response.json();
	};
	const control = (body) =>
		jiraRequest('/__control', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});
	return {
		get client() {
			return client;
		},
		evaluate,
		waitFor,
		waitSourceCount: async (surface, count, minimumRendered = 1) => {
			await waitFor(
				`(()=>{
				const paths=app.workspace.activeLeaf.view.controller.view.v2?.model?.sourcePaths;
				const cards=[...document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')})];
				return paths?.size===${count} && cards.length>=${minimumRendered} && cards.length<=${count}
					&& new Set(cards.map(card=>card.dataset.path)).size===cards.length
					&& cards.every(card=>paths.has(card.dataset.path));
			})()`,
				30000,
			);
		},
		reload,
		saveLayout,
		bounds,
		click,
		gesture,
		mouseDrag: (handle, destination, options) => gesture(handle, destination, { ...options, touch: false }),
		touchDrag: (handle, destination, options) => gesture(handle, destination, { ...options, touch: true }),
		check,
		readVault: (path) => evaluate(`app.vault.adapter.read(${JSON.stringify(path)})`),
		readSettings: async () =>
			JSON.parse(await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8')),
		ledger: () => jiraRequest('/__ledger'),
		readIssue: (contextPath, key, headers) =>
			jiraRequest(`${contextPath}/rest/api/3/issue/${encodeURIComponent(key)}`, { headers }),
		assertVaultUnchanged: async (path, before) =>
			assert.equal(await evaluate(`app.vault.adapter.read(${JSON.stringify(path)})`), before),
		assertMutations: async (expected) => {
			const ledger = await jiraRequest('/__ledger');
			const writes = ledger.filter(
				(item) =>
					(item.method === 'POST' && item.path.endsWith('/transitions')) ||
					(item.method === 'PUT' && /\/issue\//.test(item.path)),
			);
			assert.equal(writes.length, expected);
			return writes;
		},
		externalDestinations: () => evaluate('window.__boardExternalCapture.destinations.slice()'),
		clearExternalDestinations: () => evaluate('window.__boardExternalCapture.destinations.length = 0'),
		injectJiraFault: (fault) => control({ ...fault, action: 'fault' }),
		setJiraOffline: (contextPath, value) => control({ action: 'offline', contextPath, value }),
		patchJiraFixture: (contextPath, issueKey, fields) =>
			control({ action: 'patch-issue', contextPath, issueKey, fields }),
		seedJiraFixture: (contextPath, issueKey) => control({ action: 'seed-issue', contextPath, issueKey }),
		failNextAppCall: async (target, method) => {
			assert(
				['app.fileManager', "app.plugins.plugins['jira-sync']"].includes(target),
				'Unsupported fault target',
			);
			assert(['processFrontMatter', 'saveData'].includes(method), 'Unsupported fault method');
			await evaluate(`(() => {
				const target = ${target}; const name = ${JSON.stringify(method)}; const original = target[name];
				if (typeof original !== 'function') throw new Error('Missing fault target');
				target[name] = async function(...args) { target[name] = original; throw new Error('Injected isolated-app persistence failure'); };
				return true;
			})()`);
		},
		restart: async ({ beforeReload } = {}) => {
			assert(restartDirectory, 'Restart coordination is not configured');
			await settlePluginEnablement();
			const token = `${process.pid}-${Date.now()}`;
			client.close();
			await writeFile(join(restartDirectory, 'restart.tmp'), token);
			await rename(join(restartDirectory, 'restart.tmp'), join(restartDirectory, 'restart.request'));
			const started = Date.now();
			while (true) {
				try {
					if ((await readFile(join(restartDirectory, 'restart.done'), 'utf8')) === token) break;
				} catch (error) {
					if (error.code !== 'ENOENT') throw error;
				}
				if (Date.now() - started > 90000) throw new Error('Same-profile app restart timed out');
				await delay(200);
			}
			client = await connect(port, { timeoutMs: 30000 });
			await client.send('Emulation.setFocusEmulationEnabled', { enabled: true });
			await client.send('Page.bringToFront');
			await client.waitFor(
				`typeof app !== 'undefined' && app.workspace.layoutReady && app.plugins?.plugins['jira-sync']?.kanbanAvailability?.available === true`,
				30000,
			);
			await assertHostVersion();
			if (beforeReload) await beforeReload();
			await installCapture();
			await waitFor(`Boolean(app.plugins.plugins['jira-sync'])`, 30000);
			await waitFor(`app.workspace.layoutReady && app.workspace.rootSplit`, 30000);
			await waitFor(`app.plugins.plugins['jira-sync']?.kanbanAvailability?.available === true`, 30000);
		},
	};
}
