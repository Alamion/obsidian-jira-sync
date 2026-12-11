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
const evaluate = (source) => c.evaluate(`(async()=>{if(!(${scope}))throw Error('Wrong Android test vault');return (${source})})()`);
const wait = (source) => c.waitFor(`(${scope}) && (${source})`, 15000);
const report = { passed: false, physicalFingerTouch: false, checks: [] };
const check = (name, value) => {
	assert.equal(value, true, name);
	report.checks.push(name);
	console.log(`PASS ${name}`);
};
const change = (name, value) => evaluate(`(()=>{
	const e=document.querySelector('[data-mapping="${name}"]');
	e.value=${JSON.stringify(value)};
	e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return null;
})()`);
const click = (selector) => evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)}).click();return null})()`);
const shot = async (name) => {
	await wait(`[...document.getAnimations()].filter(a=>a.effect?.getTiming().iterations!==Infinity).every(a=>a.playState!=='running')`);
	await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
	const { stdout } = await execFile('adb', ['-s', options['--serial'], 'exec-out', 'screencap', '-p'], { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 });
	await writeFile(join(options['--output'], `${name}.png`), stdout);
};
const snapshot = () => evaluate(`(async()=>{
	await app.plugins.plugins['jira-sync'].settingsSaveChain;
	return {settings:await app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json'),
	files:(await Promise.all(app.vault.getFiles().map(async f=>[f.path,await app.vault.read(f)]))).sort((a,b)=>a[0].localeCompare(b[0]))};
})()`);
const closeDraft = async () => {
	await evaluate(`(()=>{
		for(let i=0;i<2 && document.querySelector('[data-mapping="close"]') && !document.querySelector('.jira-confirm-modal');i++)
			document.querySelector('[data-mapping="close"]').click();
		document.querySelector('.jira-confirm-modal button.mod-cta')?.click();return null;
	})()`);
	await wait(`!document.querySelector('[data-mapping="field-name"]')`);
};
const back = async () => {
	await execFile('adb', ['-s', options['--serial'], 'shell', 'input', 'keyevent', 'KEYCODE_BACK']);
};
let before;
let theme;
let owned = false;
try {
	assert.equal(await evaluate(`!!document.querySelector('[data-mapping="field-name"]')`), false, 'Close existing draft first');
	theme = await evaluate(`document.body.classList.contains('theme-light')?'light':'dark'`);
	report.environment = await evaluate(`({ua:navigator.userAgent,width:innerWidth,height:innerHeight})`);
	await evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null})()`);
	before = await snapshot();
	await click('[data-mapping="catalog"]');
	owned = true;
	await wait(`!!document.querySelector('.jira-mapping-catalog')`);
	const names = await evaluate(`[...document.querySelector('[data-mapping="catalog-select"]').options].map(e=>e.value)`);
	assert.equal(names.length, 19);
	for (const name of names) {
		await change('catalog-select', name);
		assert.equal(await evaluate(`['fromJira','toJira'].every(d=>document.querySelector('[data-catalog-source="'+d+'"] code')?.textContent.includes('=>')) &&
			!document.querySelector('.jira-mapping-catalog textarea,.jira-mapping-catalog [contenteditable="true"]')`), true);
	}
	check('all 19 builtins expose full readonly authored directions', true);
	await change('catalog-select', 'description');
	for (const nextTheme of ['light', 'dark']) {
		await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${nextTheme}');return null})()`);
		assert(await evaluate(`document.querySelector('.jira-mapping-catalog .jira-kanban-inspector-list').clientHeight>=100`), 'catalog content must remain usable');
		await evaluate(`(()=>{document.querySelector('[data-catalog-source="toJira"]').scrollIntoView({block:'center'});return null})()`);
		await shot(`catalog-${nextTheme}`);
	}
	await change('catalog-name', 'mobile_catalog_discard_005');
	await click('[data-mapping="catalog-copy"]');
	await wait(`!!document.querySelector('[data-mapping="field-name"]')`);
	assert.equal(await evaluate(`document.querySelector('[data-mapping="field-name"]').value`), 'mobile_catalog_discard_005');
	assert.equal((await snapshot()).settings, before.settings);
	await closeDraft();
	check('selective builtin copy opens only a draft; Discard writes nothing', (await snapshot()).settings === before.settings);

	await click('[data-mapping="open"]');
	await wait(`!!document.querySelector('[data-mapping="field-name"]')`);
	await change('field-name', 'mobile_value');
	await change('connection', await evaluate(`app.plugins.plugins['jira-sync'].settings.connections[0].connectionId`));
	await change('value-mode', 'note');
	await change('note-path', 'Mobile Test/Mapping input.md');
	await wait(`document.querySelector('[data-mapping="note-value"]').dataset.status==='ready'`);
	assert.match(await evaluate(`document.querySelector('[data-mapping="note-value"]').textContent`), /mobile_value/);
	check('To Jira resolves the named frontmatter field from the real fixture note', true);
	await change('issue-mode', 'json');
	const payload = { key: 'MOB-JSON', fields: { summary: 'Phone JSON', rows: Array.from({ length: 2000 }, (_, i) => ({ index: i, text: 'Fictional JSON sample. '.repeat(24) })), tail: { value: 'PHONE_JSON_NEEDLE' } } };
	const canonical = JSON.stringify(payload, null, 2);
	assert(Buffer.byteLength(canonical) >= 1024 * 1024);
	report.jsonBytes = Buffer.byteLength(canonical);
	await change('issue-json', JSON.stringify(payload));
	await wait(`!!document.querySelector('.jira-mapping-authoring .jira-json-inspector:not([hidden]) .cm-content')`);
	await evaluate(`(()=>{let e=document.querySelector('.jira-mapping-authoring .jira-json-inspector:not([hidden])');while(e){if(e.tagName==='DETAILS')e.open=true;e=e.parentElement;}return null})()`);
	const inspector = '.jira-mapping-authoring .jira-json-inspector:not([hidden])';
	await click(`${inspector} [data-json="expand"]`);
	await wait(`!!document.querySelector('.jira-json-expanded')`);
	await evaluate(`(()=>{window.__phoneJsonView=document.querySelector('.jira-json-expanded .cm-editor');return null})()`);
	await click('.jira-json-expanded [data-json="fold"]');
	await wait(`!!document.querySelector('.jira-json-expanded .cm-foldPlaceholder')`);
	await click('.jira-json-expanded [data-json="find"]');
	await evaluate(`(()=>{const e=document.querySelector('.jira-json-expanded [data-json="query"]');e.value='PHONE_JSON_NEEDLE';e.dispatchEvent(new Event('input',{bubbles:true}));return null})()`);
	await wait(`!!document.querySelector('.jira-json-expanded .cm-searchMatch-selected')`);
	check('1 MiB JSON literal Find reveals a match inside folded content', true);
	await evaluate(`(()=>{document.activeElement?.blur();return null})()`);
	report.jsonGeometry = await evaluate(`[...document.querySelectorAll('.jira-json-expanded .modal-header,.jira-json-expanded .jira-kanban-inspector-list,.jira-json-expanded .jira-json-inspector > .setting-item,.jira-json-expanded .jira-json-search,.jira-json-expanded .cm-scroller')].map(e=>({class:e.className,height:e.clientHeight,style:getComputedStyle(e).flexDirection}))`);
	for (const nextTheme of ['light', 'dark']) {
		await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${nextTheme}');return null})()`);
		await shot(`json-${nextTheme}`);
	}
	assert(await evaluate(`document.querySelector('.jira-json-expanded .cm-scroller').clientHeight>=80`), 'Find must leave a visible JSON document region');
	await click('.jira-json-expanded [data-json="copy"]');
	await wait(`!!document.querySelector('.notice')`);
	const clipboard = await evaluate(`navigator.clipboard.readText().then(text=>({ok:true,text}),()=>({ok:false}))`);
	report.clipboard = { readable: clipboard.ok, expectedCharacters: canonical.length, actualCharacters: clipboard.text?.length,
		notices: await evaluate(`[...document.querySelectorAll('.notice')].map(e=>e.textContent)`) };
	if (clipboard.ok) {
		report.fullCopyPassed = clipboard.text === canonical;
		if (report.fullCopyPassed) check('Android system clipboard contains the complete unfolded canonical JSON', true);
	}
	else report.clipboardReadback = 'unverified; manual paste required';
	await click('.jira-json-expanded [data-json="close-search"]');
	await back();
	// Android may consume the first Back to dismiss an IME before closing the modal.
	if (!await c.waitFor(`!document.querySelector('.jira-json-expanded')`, 1500).then(() => true, () => false)) await back();
	await wait(`!document.querySelector('.jira-json-expanded')`);
	check('native Android Back restores the same CM view and preserves the dirty editor', await evaluate(`document.querySelector('.jira-mapping-authoring .cm-editor')!==window.__phoneJsonView &&
		[...document.querySelectorAll('.jira-mapping-authoring .cm-editor')].includes(window.__phoneJsonView) &&
		document.querySelector('[data-mapping="field-name"]').value==='mobile_value'`));
	await closeDraft();
	assert.deepEqual(await snapshot(), before);
	check('catalog, note inputs and large JSON inspection leave settings/notes/Bases unchanged', true);
	report.passed = report.fullCopyPassed === true;
	assert.equal(report.passed, true, 'Full Android clipboard readback failed; other checks are retained, not a passing suite');
} catch (error) {
	report.error = String(error);
	throw error;
} finally {
	try {
		if (owned) {
			await evaluate(`(()=>{document.querySelector('.jira-json-expanded [data-json="close-expanded"]')?.click();document.querySelector('[data-mapping="catalog-close"]')?.click();return null})()`);
			if (await evaluate(`!!document.querySelector('[data-mapping="field-name"]')`)) await closeDraft();
		}
		if (theme) await evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');delete window.__phoneJsonView;return null})()`);
	} finally {
		await writeFile(join(options['--output'], 'report.json'), JSON.stringify(report, null, 2));
		c.close();
	}
}
