#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFile as exec } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { connect } from './cdp-client.mjs';

const execFile = promisify(exec);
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
const scope = `app.vault.getName()===${JSON.stringify(options['--vault-name'])} && app.isMobile===true`;
const evaluate = (source) => c.evaluate(`(async()=>{if(!(${scope}))throw Error('Wrong Android scale vault');return (${source})})()`);
const wait = (source) => c.waitFor(`(${scope}) && (${source})`, 15000);
const report = { passed: false, physicalFingerTouch: false, physicalRotation: false, checks: [], metrics: [] };
const check = (name, value) => {
	assert.equal(value, true, name);
	report.checks.push(name);
	console.log(`PASS ${name}`);
};
const snapshot = () => evaluate(`(async()=>{
	await app.plugins.plugins['jira-sync'].settingsSaveChain;
	return {settings:await app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json'),
		files:(await Promise.all(app.vault.getFiles().map(async f=>[f.path,await app.vault.read(f)]))).sort((a,b)=>a[0].localeCompare(b[0]))};
})()`);
const point = async (selector) => {
	await evaluate(`(()=>{delete window.__scaleBounds;document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',inline:'nearest'});return null})()`);
	await wait(`(()=>{
		const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();
		const signature=[r.x,r.y,r.width,r.height,visualViewport?.height].join(','),old=window.__scaleBounds;
		window.__scaleBounds={signature,count:old?.signature===signature?old.count+1:0};
		return window.__scaleBounds.count>=3;
	})()`);
	return evaluate(`(()=>{
		const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
		if(!e.contains(document.elementFromPoint(x,y)))throw Error('Scale control not touchable: '+${JSON.stringify(selector)});
		return {x,y};
	})()`);
};
const tap = async (selector) => {
	const location = await point(selector);
	await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...location, radiusX: 1, radiusY: 1 }] });
	await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const shot = async (name) => {
	await wait(`[...document.getAnimations()].filter(a=>a.effect?.getTiming().iterations!==Infinity).every(a=>a.playState!=='running')`);
	const { stdout } = await execFile('adb', ['-s', options['--serial'], 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 });
	await writeFile(join(options['--output'], name + '.png'), stdout);
};
let theme;
let ownedEditor = false;
try {
	assert.equal(JSON.parse(await evaluate(`app.vault.adapter.read('device-smoke-manifest.json')`)).kind, 'offline-android-acceptance');
	assert.equal(await evaluate(`!!document.querySelector('[data-mapping="field-name"]')`), false, 'Do not replace a draft');
	theme = await evaluate(`document.body.classList.contains('theme-light')?'light':'dark'`);
	report.environment = await evaluate(`({ua:navigator.userAgent,width:innerWidth,height:innerHeight,locale:localStorage.getItem('language')})`);
	await evaluate(`(async()=>{
		await app.workspace.openLinkText('Scale/Layout scale.md','',false);
		app.setting.open();app.setting.openTabById('jira-sync');
		for(const selector of ['.jira-field-mappings','.timekeep-settings']){
			const header=document.querySelector(selector).closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
			if(header.getAttribute('aria-expanded')==='false')header.click();
		}
		return null;
	})()`);
	for (const section of ['kanban-defaults', 'card-layout']) {
		await wait(`!!document.querySelector('[data-section="${section}"] > .jira-collapsible-header')`);
		await evaluate(`(()=>{const h=document.querySelector('[data-section="${section}"] > .jira-collapsible-header');if(h.getAttribute('aria-expanded')==='false')h.click();return null})()`);
	}
	await wait(`document.querySelectorAll('.all-periods-display .timekeep-entry').length===260 &&
		document.querySelectorAll('[data-mapping-record]').length===100 &&
		document.querySelectorAll('.jira-kanban-global-settings [data-layout-cell]').length===24`);
	const before = await snapshot();
	await writeFile(join(options['--output'], 'before.json'), JSON.stringify(before), { mode: 0o600 });
	const stored = JSON.parse(before.settings);
	const records = stored.fieldMapping.fieldMappingsStrings;
	const rows = '.jira-kanban-global-settings .jira-kanban-layout-builder > .jira-kanban-editor-root';
	for (const nextTheme of ['light', 'dark']) {
		await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${nextTheme}');return null})()`);
		// Native details are the existing report grouping owner.
		await evaluate(`(()=>{for(const e of document.querySelectorAll('.all-periods-display .timekeep-group-card'))e.open=false;return null})()`);
		await tap('.all-periods-display .timekeep-group-header');
		await wait(`document.querySelector('.all-periods-display .timekeep-group-card').open`);
		const reportMetrics = await evaluate(`(()=>{
			const e=document.querySelector('.all-periods-display');
			return {height:e.clientHeight,scroll:e.scrollHeight,width:e.clientWidth,scrollWidth:e.scrollWidth,overflow:getComputedStyle(e).overflowY,
				entries:e.querySelectorAll('.timekeep-entry').length,limit:innerHeight*.5};
		})()`);
		assert(reportMetrics.height <= reportMetrics.limit + 1 && reportMetrics.scroll > reportMetrics.height);
		assert(reportMetrics.width + 1 >= reportMetrics.scrollWidth && reportMetrics.entries === 260 && reportMetrics.overflow === 'auto');
		await evaluate(`(()=>{document.querySelector('.all-periods-display .timekeep-entry:last-child').scrollIntoView({block:'center'});return null})()`);
		await shot(`report-${nextTheme}-tail`);
		check(`260-entry native report is bounded with reachable tail (${nextTheme})`, await evaluate(`(()=>{
			const e=document.querySelector('.all-periods-display'),r=e.getBoundingClientRect(),tail=e.querySelector('.timekeep-entry:last-child').getBoundingClientRect();
			return e.scrollTop>0 && tail.top>=r.top-1 && tail.bottom<=r.bottom+1;
		})()`));
		await point('[data-section="kanban-defaults"] > .jira-collapsible-header');
		check(`following settings remain reachable after report (${nextTheme})`, true);

		await evaluate(`(()=>{const e=document.querySelector('.jira-mapping-record-list');e.scrollTop=0;e.scrollIntoView({block:'center'});return null})()`);
		const mappingMetrics = await evaluate(`(()=>{
			const e=document.querySelector('.jira-mapping-record-list');return {height:e.clientHeight,scroll:e.scrollHeight,width:e.clientWidth,
				scrollWidth:e.scrollWidth,limit:innerHeight*.55,addOutside:!e.contains(document.querySelector('[data-mapping="open"]'))};
		})()`);
		assert(mappingMetrics.height <= mappingMetrics.limit + 1 && mappingMetrics.scroll > mappingMetrics.height);
		assert(mappingMetrics.scrollWidth <= mappingMetrics.width + 1 && mappingMetrics.addOutside);
		for (const name of ['scale_mapping_000', 'scale_mapping_099']) {
			const selector = `[data-mapping-record="${name}"] [data-mapping="edit"]`;
			await point(selector);
			await shot(`mappings-${nextTheme}-${name}`);
			await tap(selector);
			ownedEditor = true;
			await wait(`document.querySelector('[data-mapping="field-name"]')?.value==='${name}'`);
			assert(await evaluate(`document.querySelector('.jira-mapping-authoring .jira-kanban-inspector-list').clientHeight>=100`), 'authoring must retain a usable source scroll region');
			assert.equal(await evaluate(`[...document.querySelector('[data-mapping="expression"] .cm-content').querySelectorAll('.cm-line')].map(e=>e.textContent).join(String.fromCharCode(10))`), records[name].fromJira);
			await evaluate(`(()=>{document.querySelector('[data-mapping="expression"]').scrollIntoView({block:'center'});return null})()`);
			await shot(`editor-${nextTheme}-${name}`);
			await evaluate(`(()=>{document.querySelector('[data-mapping="close"]').click();return null})()`);
			await wait(`!document.querySelector('[data-mapping="field-name"]')`);
			ownedEditor = false;
		}
		check(`100 mappings preserve exact first/last multiline source and native Edit access (${nextTheme})`, true);
		for (const action of ['open', 'catalog']) await point(`[data-mapping="${action}"]`);

		await evaluate(`(()=>{
			for(const d of document.querySelectorAll('.jira-kanban-global-settings [data-layout-cell] details'))d.open=true;
			document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-editor').scrollIntoView({block:'start'});return null;
		})()`);
		const layoutMetrics = await evaluate(`(()=>{
			const e=document.querySelector('${rows}'),p=document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-preview');
			return {height:e.clientHeight,scroll:e.scrollHeight,width:e.clientWidth,scrollWidth:e.scrollWidth,limit:innerHeight*.5,
				rows:e.querySelectorAll('[data-row-sort]').length,fields:e.querySelectorAll('[data-layout-cell]').length,
				previewHeight:p.clientHeight,previewScroll:p.scrollHeight,previewFields:p.querySelectorAll('[data-block-id]').length,
				applyOutside:!e.contains(document.querySelector('[data-action="apply-global-layout"]'))};
		})()`);
		assert(layoutMetrics.height <= layoutMetrics.limit + 1 && layoutMetrics.scroll > layoutMetrics.height);
		assert(layoutMetrics.width + 1 >= layoutMetrics.scrollWidth && layoutMetrics.rows === 8 && layoutMetrics.fields === 24);
		assert(layoutMetrics.previewHeight <= layoutMetrics.limit + 1 && layoutMetrics.previewFields === 24 && layoutMetrics.applyOutside);
		check(`mobile layout edit panels stack readably without changing saved row membership (${nextTheme})`, await evaluate(`(()=>{
			const row=document.querySelector('${rows} [data-row-sort]'),cells=[...row.querySelectorAll('[data-layout-cell]')];
			const boxes=cells.map(e=>e.getBoundingClientRect());
			return cells.length===3 && getComputedStyle(row.querySelector('.jira-kanban-layout-editor-cells')).flexDirection==='column' &&
				boxes.every(r=>r.width>=160) && boxes[1].top>=boxes[0].bottom && boxes[2].top>=boxes[1].bottom;
		})()`));
		await point('[data-layout-cell="scale-23"] input[type="text"][placeholder]');
		await shot(`layout-${nextTheme}-last-field`);
		await evaluate(`(()=>{document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-preview [data-block-id="scale-23"]').scrollIntoView({block:'end'});return null})()`);
		await shot(`layout-${nextTheme}-preview-tail`);
		for (const action of ['add-layout-field', 'apply-global-layout', 'discard-global-layout']) await point(`[data-action="${action}"]`);
		check(`24-field/8-row layout has independent bounds and accessible outer controls (${nextTheme})`, true);
		report.metrics.push({ theme: nextTheme, report: reportMetrics, mappings: mappingMetrics, layout: layoutMetrics });
	}
	assert.deepEqual(await snapshot(), before);
	check('all source records, settings, notes and Bases remain unchanged while browsing', true);
	report.passed = true;
} catch (error) {
	report.error = String(error);
	throw error;
} finally {
	try {
		if (ownedEditor && await evaluate(`!!document.querySelector('[data-mapping="field-name"]')`)) {
			await evaluate(`(()=>{document.querySelector('[data-mapping="close"]').click();return null})()`);
		}
		if (theme) await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');delete window.__scaleBounds;return null})()`);
	} finally {
		await writeFile(join(options['--output'], 'report.json'), JSON.stringify(report, null, 2));
		c.close();
	}
}
