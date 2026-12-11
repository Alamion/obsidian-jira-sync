#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { execFile as exec } from 'node:child_process';
import { promisify } from 'node:util';
import { connect } from './cdp-client.mjs';
import { proveHistoryWarning } from './board/v2-timekeep-proof.mjs';

const options = {};
for (let index = 2; index < process.argv.length; index += 2) {
	const key = process.argv[index];
	assert(['--port', '--vault-name', '--serial', '--output'].includes(key));
	assert(process.argv[index + 1] && !options[key]);
	options[key] = process.argv[index + 1];
}
for (const key of ['--port', '--vault-name', '--serial', '--output']) assert(options[key], key);
await mkdir(options['--output'], { recursive: true });
const c = await connect(options['--port'], { targetUrl: 'http://localhost/', timeoutMs: 10000 });
const scope = `typeof app!=='undefined' && app.vault.getName()===${JSON.stringify(options['--vault-name'])} && app.isMobile===true`;
const evaluate = (source) => c.evaluate(`(async()=>{if(!(${scope}))throw Error('Wrong Android test vault');return (${source})})()`);
const waitFor = (source, timeout = 15000) => c.waitFor(`(${scope}) && (${source})`, timeout);
const report = { passed: false, physicalFingerTouch: false, coldAppStartup: false, nativeHttpBridgeObserved: false, checks: [] };
const requests = [];
const observe = (event) => {
	const message = JSON.parse(event.data);
	const request = message.method === 'Network.requestWillBeSent' ? message.params.request : null;
	if (request && /\/rest\/api\/[23]\//.test(new URL(request.url).pathname)) requests.push({ method: request.method });
};
c.ws.addEventListener('message', observe);
await c.send('Network.enable');
const path = 'Timekeep/Reversed history.md';
const card = `.workspace-leaf.mod-active .jira-kanban-card[data-path="${path}"]`;
const root = card + ' [data-timekeep]';
const toggle = root + ' [data-timekeep-index="0"] [data-action="timekeep-toggle"]';
const readVault = (path) => evaluate(`app.vault.adapter.read(${JSON.stringify(path)})`);
const bounds = async (selector) => {
	await evaluate(`(()=>{delete window.__phoneTimerBounds;document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',inline:'nearest'});return null})()`);
	await waitFor(`(()=>{
		const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;
		const r=e.getBoundingClientRect(),signature=[r.x,r.y,r.width,r.height,visualViewport?.height].join(',');
		const old=window.__phoneTimerBounds;
		window.__phoneTimerBounds={signature,count:old?.signature===signature?old.count+1:0};
		return window.__phoneTimerBounds.count>=3;
	})()`);
	return evaluate(`(()=>{
		const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
		if(!e.contains(document.elementFromPoint(x,y)))throw Error('Timer target not touchable');
		return {x,y};
	})()`);
};
const click = async (selector) => {
	const point = await bounds(selector);
	await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, radiusX: 1, radiusY: 1 }] });
	await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const check = (name, value) => {
	assert.equal(value, true, name);
	report.checks.push(name);
	console.log(`PASS ${name}`);
};
const shot = async (name) => {
	await waitFor(`[...document.getAnimations()].filter(a=>a.effect?.getTiming().iterations!==Infinity).every(a=>a.playState!=='running')`);
	const { stdout } = await promisify(exec)('adb', ['-s', options['--serial'], 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 });
	await writeFile(join(options['--output'], name + '.png'), stdout);
};
try {
	report.environment = await evaluate(`({ua:navigator.userAgent,timekeep:app.plugins.plugins.timekeep?.manifest.version,jira:app.plugins.plugins['jira-sync']?.manifest.version})`);
	assert.equal(report.environment.timekeep, '1.16.0');
	assert.equal(JSON.parse(await readVault('device-smoke-manifest.json')).kind, 'offline-android-acceptance');
	await evaluate(`app.workspace.openLinkText('Timekeep acceptance.base','',false)`);
	await waitFor(`document.querySelectorAll('.workspace-leaf.mod-active .jira-kanban-card').length===3`);
	const before = await evaluate(`(async()=>{await app.plugins.plugins['jira-sync'].settingsSaveChain;return {
		settings:await app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json'),
		files:await Promise.all(app.vault.getFiles().map(async f=>[f.path,await app.vault.read(f)]))
	}})()`);
	await writeFile(join(options['--output'], 'before.json'), JSON.stringify(before), { mode: 0o600 });
	const initial = JSON.parse(before.files.find(([name]) => name === path)[1].match(/```timekeep\n([\s\S]*?)\n```/)[1]);
	assert(initial.entries.length >= 2 && initial.entries.every(entry => entry.endTime), 'Never overwrite or reset existing timer runs');
	assert.equal(initial.entries[0].name, 'Good old interval');
	assert.equal(initial.entries[1].name, 'Reversed old interval');
	const initialMilliseconds = initial.entries.reduce((sum, entry) => sum + Math.max(0, Date.parse(entry.endTime) - Date.parse(entry.startTime)), 0);
	check('malformed tracker is blocked while valid history remains operable', await evaluate(`document.querySelector('.jira-kanban-card[data-path="Timekeep/Malformed.md"] [data-action="timekeep-toggle"]').disabled &&
		!document.querySelector('.jira-kanban-card[data-path="Timekeep/Normal history.md"] [data-action="timekeep-toggle"]').disabled`));
	await click(root + ' [data-action="timekeep-warning"]');
	await waitFor(`!!document.querySelector('.tooltip.jira-timekeep-history-tooltip')`);
	check('one native warning tooltip is available by touch, without inline explanation', await evaluate(`document.querySelectorAll('.tooltip.jira-timekeep-history-tooltip').length===1 &&
		!document.querySelector('.jira-kanban-timekeep-explanation,[data-action="timekeep-warning-close"]')`));
	await shot('warning-tooltip');
	// Dismiss the transient help before touching Start.
	await evaluate(`(()=>{document.activeElement?.blur();return null})()`);
	const label = await evaluate(`document.querySelector(${JSON.stringify(toggle)}).getAttribute('aria-label')`);
	const ru = label.startsWith('Старт');
	await proveHistoryWarning({
		evaluate, waitFor, readVault, bounds, click, check,
		ledger: async () => requests,
		saveLayout: () => evaluate(`(async()=>{app.workspace.requestSaveLayout();await app.workspace.requestSaveLayout.run();return null})()`),
		reload: async (ready) => {
			await c.send('Page.reload');
			await waitFor(ready, 30000);
		},
	}, { path, root, toggle, startLabel: ru ? 'Старт' : 'Start', stopLabel: ru ? 'Стоп' : 'Stop', initialMilliseconds });
	await bounds(toggle);
	await shot('stopped-reopened');
	assert.equal(await readVault('.obsidian/plugins/jira-sync/data.json'), before.settings);
	for (const [name, text] of before.files) {
		if (name === path) continue;
		const current = await readVault(name);
		if (name.endsWith('.base')) assert.deepEqual(parse(current), parse(text), name);
		else assert.equal(current, text, name);
	}
	check('only the intended Timekeep note changed; settings and other fixtures preserved', true);
	check('no Jira request observed in the WebView window', requests.length === 0);
	report.passed = true;
} catch (error) {
	report.error = String(error);
	throw error;
} finally {
	try { await evaluate(`delete window.__phoneTimerBounds`); } finally {
		await writeFile(join(options['--output'], 'report.json'), JSON.stringify(report, null, 2));
		c.close();
	}
}
