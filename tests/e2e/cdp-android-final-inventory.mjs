#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { connect } from './cdp-client.mjs';

const options = {};
for (let i = 2; i < process.argv.length; i += 2) {
	assert(['--port', '--vault-name', '--serial', '--output'].includes(process.argv[i]));
	options[process.argv[i]] = process.argv[i + 1];
}
for (const key of ['--port', '--vault-name', '--serial', '--output']) assert(options[key], key);
await mkdir(options['--output'], { recursive: true });
const c = await connect(options['--port'], { targetUrl: 'http://localhost/' });
const guard = `app.isMobile && app.vault.getName()===${JSON.stringify(options['--vault-name'])}`;
const evaluate = source => c.evaluate(`(async()=>{if(!(${guard}))throw Error('Wrong disposable phone vault');return (${source})})()`);
const wait = source => c.waitFor(`(${guard}) && (${source})`, 20000);
const report = { passed: false, checks: [], physicalRotation: false };
const check = name => { report.checks.push(name); console.log('PASS ' + name); };
const snapshot = () => evaluate(`(async()=>{
	await app.plugins.plugins['jira-sync'].settingsSaveChain;
	return {settings:await app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json'),
	files:(await Promise.all(app.vault.getFiles().map(async f=>[f.path,await app.vault.read(f)]))).sort((a,b)=>a[0].localeCompare(b[0]))};
})()`);
const tap = async selector => {
	await evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',inline:'nearest'});return null})()`);
	await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();const s=[r.x,r.y,r.width,r.height].join(',');window.__finalBounds={s,n:window.__finalBounds?.s===s?window.__finalBounds.n+1:0};return window.__finalBounds.n>=3})()`);
	const p = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Not reachable: '+${JSON.stringify(selector)});return{x,y}})()`);
	await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, radiusX: 1, radiusY: 1 }] });
	await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const shot = async name => {
	await wait(`[...document.getAnimations()].filter(a=>a.effect?.getTiming().iterations!==Infinity).every(a=>a.playState!=='running')`);
	await writeFile(join(options['--output'], name + '.png'), execFileSync('adb', ['-s', options['--serial'], 'exec-out', 'screencap', '-p']));
};
let theme;
try {
	assert.equal(JSON.parse(await evaluate(`app.vault.adapter.read('device-smoke-manifest.json')`)).kind, 'offline-android-acceptance');
	assert.equal(await evaluate(`!!document.querySelector('[data-mapping="field-name"]')`), false, 'Preserve user draft');
	theme = await evaluate(`document.body.classList.contains('theme-light')?'light':'dark'`);
	report.environment = await evaluate(`({width:innerWidth,height:innerHeight,locale:localStorage.language})`);
	const boardPath = 'Phone final layout.base';
	const board = parse(await evaluate(`app.vault.adapter.read('Timekeep acceptance.base')`));
	const config = JSON.parse(board.views[0].jiraKanban);
	config.viewId = 'phone-final-layout';
	config.mode = 'local';
	config.presentation = {};
	board.filters.and[0] = 'file.inFolder("Scale")';
	board.views[0].name = 'Phone final layout';
	board.views[0].jiraKanban = JSON.stringify(config);
	const boardText = stringify(board);
	await evaluate(`(async()=>{const path=${JSON.stringify(boardPath)},text=${JSON.stringify(boardText)};
		if(!app.vault.getFileByPath(path))await app.vault.create(path,text);return null})()`);
	// Idempotent preparation, never enable a schedule or replace existing rules.
	await evaluate(`(async()=>{
		const p=app.plugins.plugins['jira-sync'],store=p.automation.store;
		const rules=store.read()?.rules;if(!rules)throw Error('Store unavailable');
		if(rules.some(r=>r.enabled)||rules.some(r=>!r.folder.startsWith('Phone final inventory/Rule ')))throw Error('Unexpected rules');
		if(!app.vault.getAbstractFileByPath('Phone final inventory'))await app.vault.createFolder('Phone final inventory');
		for(let i=0;i<100;i++){
			const folder='Phone final inventory/Rule '+String(i).padStart(3,'0')+' — representative folder name';
			if(!app.vault.getAbstractFileByPath(folder))await app.vault.createFolder(folder);
			if(!store.read().rules.some(r=>r.folder===folder))await store.add(Date.now(),{folder,cron:'0 9 * * *',enabled:false,catchUpOnResume:false},'UTC');
		}
		app.setting.open();app.setting.openTabById('jira-sync');
		const h=document.querySelector('[data-section="automation"] > .jira-collapsible-header');
		if(h.getAttribute('aria-expanded')==='false')h.click();
		await p.settingsSaveChain;return null;
	})()`);
	await wait(`document.querySelectorAll('.jira-automation-rule').length===100`);
	const before = await snapshot();
	await writeFile(join(options['--output'], 'before.json'), JSON.stringify(before), { mode: 0o600 });
	for (const next of ['light', 'dark']) {
		await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${next}');return null})()`);
		await tap('[data-action="automation-add"]');
		await wait(`!!document.querySelector('.jira-automation-modal')`);
		await tap('[data-action="automation-cancel"]');
		await wait(`!document.querySelector('.jira-automation-modal')`);
		const last = '.jira-automation-rule:last-child [data-action="automation-edit"]';
		await tap(last);
		await wait(`!!document.querySelector('.jira-automation-modal')`);
		assert(await evaluate(`document.querySelector('.jira-automation-modal input').value.includes('Rule 099')`));
		assert(await evaluate(`document.querySelector('.jira-automation-modal .jira-kanban-inspector-list').clientHeight>=100`),'rule editor must have a usable content region');
		await shot(`rules-${next}-last-edit`);
		await tap('[data-action="automation-cancel"]');
		await wait(`!document.querySelector('.jira-automation-modal')`);
		assert(await evaluate(`(()=>{const e=document.querySelector('.jira-automation-rule-list');return e.scrollHeight>e.clientHeight&&e.clientHeight<=innerHeight*.55+1&&e.scrollWidth<=e.clientWidth+1&&!e.contains(document.querySelector('[data-action="automation-add"]'))})()`));
		await shot(`rules-${next}-tail`);
		check(`100 disabled rules, last Edit/Add and Cancel remain reachable (${next})`);
	}
	assert.deepEqual(await snapshot(), before);
	check('rule browsing/cancellation preserves all settings and vault files');
	await evaluate(`(()=>{app.setting.close();return app.workspace.openLinkText(${JSON.stringify(boardPath)},'',false)})()`);
	await wait(`!!document.querySelector('.workspace-leaf.mod-active .jira-kanban-v2')`);
	const boardBefore = await snapshot();
	for (const next of ['light', 'dark']) {
		await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${next}');return null})()`);
		await tap('.workspace-leaf.mod-active [data-action="board-menu"]');
		await wait(`(()=>{const e=[...document.querySelectorAll('.menu-item')].find(e=>/^(Board settings|Настройки доски)$/.test(e.textContent.trim()));if(!e)return false;e.dataset.finalBoardSettings='';return true})()`);
		await tap('[data-final-board-settings]');
		await wait(`!!document.querySelector('.jira-kanban-settings-modal')`);
		await tap('.jira-kanban-settings-v2 [data-section="card-layout"] > .jira-collapsible-header');
		await wait(`document.querySelectorAll('.jira-kanban-settings-v2 [data-layout-cell]').length===24`);
		await evaluate(`(()=>{for(const e of document.querySelectorAll('.jira-kanban-settings-v2 [data-layout-cell] details'))e.open=true;return null})()`);
		await evaluate(`(()=>{document.querySelector('.jira-kanban-settings-v2 [data-layout-cell="scale-23"] input[type="text"][placeholder]').scrollIntoView({block:'center'});return null})()`);
		assert(await evaluate(`(()=>{const e=document.querySelector('.jira-kanban-settings-v2 [data-layout-cell="scale-23"] input[type="text"][placeholder]'),r=e.getBoundingClientRect(),m=e.closest('.modal').getBoundingClientRect();return r.top>=m.top&&r.bottom<=m.bottom&&r.width>=160})()`));
		await shot(`board-${next}-tail`);
		await tap('[data-action="cancel-board-settings"]');
		await wait(`!document.querySelector('.jira-kanban-settings-modal')`);
		check(`board-local 24-field layout and Cancel use native modal (${next})`);
	}
	const after = await snapshot();
	assert.equal(after.settings, boardBefore.settings);
	assert.deepEqual(after.files.map(([n,t])=>[n,n.endsWith('.base')?parse(t):t]),boardBefore.files.map(([n,t])=>[n,n.endsWith('.base')?parse(t):t]));
	check('board modal cancellation preserves settings, notes and semantic Base configuration');
	report.passed = true;
} catch (error) {
	report.error = String(error);
	throw error;
} finally {
	try {
		if (theme) await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');delete window.__finalBounds;return null})()`);
	} finally { await writeFile(join(options['--output'], 'report.json'), JSON.stringify(report,null,2)); c.close(); }
}
