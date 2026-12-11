#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { connect } from './cdp-client.mjs';
import { execFileSync } from 'node:child_process';

const options = {};
for (let index = 2; index < process.argv.length; index += 2) {
	const name = process.argv[index];
	assert(['--port', '--vault-name', '--manifest', '--report', '--shot', '--serial'].includes(name));
	assert(process.argv[index + 1] && !options[name]);
	options[name] = process.argv[index + 1];
}
for (const name of ['--port', '--vault-name', '--manifest', '--report', '--shot']) assert(options[name], name);
const expected = JSON.parse(await readFile(options['--manifest'], 'utf8'));
assert(['offline-mobile-smoke', 'offline-android-acceptance'].includes(expected.kind));
const vaultName = options['--vault-name'];
const scope = `typeof app !== 'undefined' && app.vault?.getName() === ${JSON.stringify(vaultName)}`;
const report = { passed: false, physicalDevice: true, humanTouchVerified: false, checks: [] };
const client = await connect(options['--port'], { targetUrl: 'http://localhost/', timeoutMs: 10000 });
let identified = false;
let preload;
const requests = [];
const network = (event) => {
	const message = JSON.parse(event.data);
	const request = message.method === 'Network.requestWillBeSent' ? message.params.request : null;
	if (!request) return;
	const url = new URL(request.url);
	if (/\/rest\/api\/[23]\//.test(url.pathname))
		requests.push({ method: request.method, origin: url.origin, path: url.pathname });
};
const evaluate = (expression) =>
	client.evaluate(
		`(async () => { if (!(${scope})) throw new Error('Wrong smoke vault; stop'); return (${expression}); })()`,
	);
const check = (name, value) => {
	report.checks.push({ name, passed: value === true });
	assert.equal(value, true, name);
	console.log('PASS ' + name);
};
const hashFile = (path) =>
	evaluate(`(async () => {
	const text = await app.vault.adapter.read(${JSON.stringify(path)});
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
})()`);
const open = async (path) => {
	await evaluate(`app.workspace.openLinkText(${JSON.stringify(path)}, '', false)`);
	await client.waitFor(
		`(${scope}) && app.workspace.getActiveFile()?.path === ${JSON.stringify(path)} && document.querySelectorAll('.jira-kanban-card').length === 5`,
		15000,
	);
};
const selector = (key) => `.jira-kanban-card[data-key="${key}"]`;
const guards = () =>
	evaluate(`(() => {
	const cards = [...document.querySelectorAll('.jira-kanban-card')];
	return cards.length === 5 && cards.every(card => card.querySelector('[data-action="move-to"]')?.disabled)
		&& !document.querySelector('.jira-kanban-drag-handle')
		&& cards.every(card => /desktop|настольн/i.test(card.querySelector('.jira-kanban-readonly')?.textContent ?? ''));
})()`);

try {
	assert.equal(await client.evaluate(`Boolean(${scope})`), true, 'Select the separate smoke vault first');
	const actualManifest = JSON.parse(await evaluate(`app.vault.adapter.read('device-smoke-manifest.json')`));
	assert.deepEqual(actualManifest, expected, 'The selected vault must be the generated credential-free fixture');
	identified = true;
	check('exact fixture manifest and selected test vault', true);
	report.environment = await evaluate(
		`({mobile: app.isMobile, userAgent: navigator.userAgent, pluginVersion: app.plugins.plugins['jira-sync']?.manifest.version})`,
	);
	check(
		'real mobile host loads production Kanban view',
		await evaluate(
			`app.isMobile === true && app.plugins.plugins['jira-sync']?.kanbanAvailability?.available === true`,
		),
	);
	const main = expected.files.find((file) => file.path === '.obsidian/plugins/jira-sync/main.js');
	report.bundleSha256 = await hashFile(main.path);
	check('installed bundle hash matches tested desktop artifact', report.bundleSha256 === main.sha256);
	const fixtures = expected.files.filter((file) => file.path.startsWith('Notes/'));
	const verifyBoards = async () => {
		for (const path of ['Flat.base', 'Nested.base']) {
			const original = await readFile(join(dirname(options['--manifest']), path), 'utf8');
			const current = await evaluate(`app.vault.adapter.read(${JSON.stringify(path)})`);
			// Bases canonically saves JSON-subset fixtures as YAML. All values must remain identical.
			assert.deepEqual(parse(current), parse(original), path);
		}
	};
	for (const file of fixtures) assert.equal(await hashFile(file.path), file.sha256, file.path);
	check('initial notes match generated fixture bytes', true);
	await verifyBoards();
	check('initial source and board configuration match fixture values', true);
	client.ws.addEventListener('message', network);
	await client.send('Network.enable');
	await open('Flat.base');
	check(
		'flat view conserves five exact note paths',
		await evaluate(
			`new Set([...document.querySelectorAll('.jira-kanban-card')].map(card => card.dataset.path)).size === 5 && !document.querySelector('.jira-kanban-children .jira-kanban-card')`,
		),
	);
	check(
		'blank status has its no-value column',
		await evaluate(
			`document.querySelector(${JSON.stringify(selector('MOB-4'))})?.closest('.jira-kanban-column')?.dataset.kind === 'no-value'`,
		),
	);
	check('flat mobile mutations disabled with localized explanation and no handles', await guards());
	await open('Nested.base');
	await client.waitFor(
		`(${scope}) && document.querySelector(${JSON.stringify(selector('MOB-2'))})?.closest('.jira-kanban-children')`,
		10000,
	);
	check(
		'nested child retains Done under its To Do parent',
		await evaluate(`(() => {
		const child = document.querySelector(${JSON.stringify(selector('MOB-2'))});
		return child.closest('.jira-kanban-children')?.closest('.jira-kanban-card')?.dataset.key === 'MOB-1'
			&& child.querySelector('.jira-kanban-value')?.textContent === 'Done'
			&& child.closest('.jira-kanban-column')?.dataset.columnId === 'status-0';
	})()`),
	);
	check(
		'orphan remains a root with a visible reason',
		await evaluate(`(() => {
		const card = document.querySelector(${JSON.stringify(selector('MOB-3'))});
		return !card.closest('.jira-kanban-children') && card.querySelector('.jira-kanban-parent')?.dataset.reason === 'missing-parent';
	})()`),
	);
	check('nested mobile mutations remain disabled', await guards());
	check(
		'internal and external link destinations retained',
		await evaluate(`(() => {
		const card = document.querySelector(${JSON.stringify(selector('MOB-1'))});
		return card.querySelector('[data-property="note.related"] a')?.dataset.href === 'Notes/MOB-2 Child'
			&& card.querySelector('[data-property="note.reference"] a')?.href === 'https://example.com/';
	})()`),
	);
	await evaluate(`document.querySelector(${JSON.stringify(selector('MOB-2'))}).click()`);
	await client.waitFor(`(${scope}) && app.workspace.getActiveFile()?.path === 'Notes/MOB-2 Child.md'`, 10000);
	check('DOM activation of nested child opens the exact child note', true);
	await open('Flat.base');
	const source = `(() => {
		const errors = []; window.__kanbanDeviceErrors = errors;
		const remember = value => { if (${scope}) errors.push(String(value).slice(0, 300)); };
		const onError = event => remember(event.message);
		const onRejection = event => remember(event.reason?.message ?? event.reason);
		const original = console.error;
		console.error = function(...args) { remember(args[0]); return original.apply(this, args); };
		addEventListener('error', onError); addEventListener('unhandledrejection', onRejection);
		window.__kanbanDeviceRestore = () => { console.error = original; removeEventListener('error', onError); removeEventListener('unhandledrejection', onRejection); };
	})()`;
	preload = await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
	const token = 'device-' + Date.now();
	await evaluate(`window.__kanbanOldDocument = ${JSON.stringify(token)}`);
	await evaluate(`(async()=>{app.workspace.requestSaveLayout();await app.workspace.requestSaveLayout.run();return null})()`);
	await client.send('Page.reload');
	await client.waitFor(
		`window.__kanbanOldDocument !== ${JSON.stringify(token)} && (${scope}) && app.plugins?.plugins['jira-sync']?.kanbanAvailability?.available === true && document.querySelectorAll('.jira-kanban-card').length === 5`,
		30000,
	);
	check('mobile page reload restores Kanban without reopening', await guards());
	report.startupErrors = await evaluate(`window.__kanbanDeviceErrors ?? []`);
	check('no captured startup errors or console errors in test vault', report.startupErrors.length === 0);
	for (const file of fixtures) assert.equal(await hashFile(file.path), file.sha256, file.path);
	check('notes remain byte-identical', true);
	await verifyBoards();
	check('source and board configuration values remain identical', true);
	check(
		'no pending or outdated records fabricated',
		await evaluate(
			`(() => { const s = app.plugins.plugins['jira-sync'].settings; return !(s.pendingKanbanSync?.entries?.length) && !(s.outdatedKanbanStatus?.entries?.length); })()`,
		),
	);
	report.jiraRequests = requests;
	check('viewing, DOM activation and reload send no Jira requests', requests.length === 0);
	report.passed = true;
} catch (error) {
	report.error = error.message;
	process.exitCode = 1;
} finally {
	if (identified) {
		try {
			await evaluate('true');
			await mkdir(dirname(options['--shot']), { recursive: true });
			const shot = options['--serial']
				? execFileSync('adb', ['-s', options['--serial'], 'exec-out', 'screencap', '-p'], { maxBuffer: 8 * 1024 * 1024 })
				: Buffer.from((await client.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
			await writeFile(options['--shot'], shot);
			report.screenshot = options['--shot'];
			await evaluate('window.__kanbanDeviceRestore?.()');
		} catch {
			/* Do not capture another vault or hide the original check failure. */
		}
	}
	if (preload) {
		try {
			await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: preload.identifier });
		} catch (error) {
			report.cleanupError = error.message;
			report.passed = false;
			process.exitCode = 1;
		}
	}
	client.ws.removeEventListener('message', network);
	client.close();
	await mkdir(dirname(options['--report']), { recursive: true });
	await writeFile(options['--report'], JSON.stringify(report, null, 2));
	console.log(
		`${report.checks.filter((check) => check.passed).length}/${report.checks.length}; passed=${report.passed}; ${options['--report']}`,
	);
	if (report.error) console.error(report.error);
}
