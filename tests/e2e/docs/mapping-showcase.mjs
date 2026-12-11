import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Current production settings with fictional inputs; no working vault or live Jira. */
export async function run(h) {
	const root = dirname(process.env.REPORT_PATH);
	const locale = process.env.E2E_LOCALE ?? 'en';
	assert(['en', 'ru'].includes(locale));
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`app.workspace.layoutReady && !!app.plugins.plugins['jira-sync']`);
	await h.client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
	await h.evaluate(`(async()=>{app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();
		const p=app.plugins.plugins['jira-sync'];for(const key of Object.keys(p.settings.collapsedSections))p.settings.collapsedSections[key]=key==='fieldMappings';
		await p.saveSettings();
		app.setting.open();app.setting.openTabById('jira-sync');
		const header=document.querySelector('.jira-field-mappings').closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();
		document.querySelector('[data-mapping="open"]').click();return null})()`);
	await h.waitFor(`!!document.querySelector('[data-mapping="issue-json"]')`);
	const change = (name, value) => h.evaluate(`(()=>{const e=document.querySelector('[data-mapping="${name}"]');
		e.value=${JSON.stringify(value)};e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return null})()`);
	const source = async (direction, text) => {
		await h.evaluate(`(()=>{document.querySelector('[data-mapping="${direction}"] .cm-content').focus();return null})()`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', { type, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
		await h.client.send('Input.insertText', { text });
	};
	const shot = async name => {
		await h.evaluate(`(()=>{document.activeElement?.blur();return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))})()`);
		await h.waitFor(`!document.querySelector('.notice')`);
		await h.waitFor(`[...document.getAnimations()].filter(a=>a.effect?.getTiming().iterations!==Infinity).every(a=>a.playState!=='running')`);
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	const offset = (await h.ledger()).length;
	await change('field-name', 'team_name');
	await change('jira-field-tag', 'customfield_10042');
	await change('connection', await h.evaluate(`app.plugins.plugins['jira-sync'].settings.connections[0].connectionId`));
	await change('issue-mode', 'json');
	const issue = { key: 'DEMO-42', fields: { summary: 'Plan the next release', customfield_10042: { value: 'Platform' }, status: { name: 'In Progress' } } };
	await change('issue-json', JSON.stringify(issue, null, 2));
	await change('value', '{"label":"Platform"}');
	await source('expression', 'issue.fields.customfield_10042.value');
	await source('to-expression', '({ value: value.label })');
	await h.waitFor(`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
		document.querySelector('[data-mapping="to-result"]').dataset.status==='success'`);
	assert.equal(await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent`), '"Platform"');
	for (const theme of ['light', 'dark']) {
		await h.evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
			document.querySelector('.jira-mapping-authoring .jira-kanban-inspector-list').scrollTop=0;return null})()`);
		await shot(`mapping-editor-${locale}-${theme}`);
	}
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	await h.evaluate(`(()=>{document.querySelector('.jira-field-mappings').scrollIntoView({block:'start'});return null})()`);
	await shot(`mapping-settings-${locale}`);
	await h.click('[data-mapping="catalog"]');
	await h.waitFor(`!!document.querySelector('.jira-mapping-catalog')`);
	await change('catalog-select', 'summary');
	await shot(`mapping-catalog-${locale}`);
	await h.click('[data-mapping="catalog-close"]');
	await h.click('[data-mapping-record="team_name"] [data-mapping="edit"]');
	await h.waitFor(`!!document.querySelector('[data-mapping="issue-json"]')`);
	await change('issue-mode', 'json');
	await change('issue-json', JSON.stringify(issue, null, 2));
	await h.waitFor(`!!document.querySelector('.jira-mapping-authoring .jira-json-inspector:not([hidden]) .cm-content')`);
	await h.evaluate(`(()=>{for(const panel of document.querySelectorAll('.jira-mapping-authoring details'))panel.open=true;return null})()`);
	await h.click('.jira-mapping-authoring .jira-json-inspector:not([hidden]) [data-json="expand"]');
	await h.waitFor(`!!document.querySelector('.jira-json-expanded')`);
	await h.click('.jira-json-expanded [data-json="find"]');
	await h.evaluate(`(()=>{const e=document.querySelector('.jira-json-expanded [data-json="query"]');e.value='Platform';e.dispatchEvent(new Event('input',{bubbles:true}));return null})()`);
	await h.waitFor(`!!document.querySelector('.jira-json-expanded .cm-searchMatch-selected')`);
	await shot(`mapping-json-${locale}`);
	await h.click('.jira-json-expanded [data-json="close-expanded"]');
	await h.click('[data-mapping="close"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	const entries = [
		{ name: 'Plan release', startTime: '2026-12-01T10:00:00Z', endTime: '2026-12-01T10:30:00Z', subEntries: null },
		{ name: 'Review documentation', startTime: '2026-12-01T10:30:00Z', endTime: '2026-12-01T10:45:00Z', subEntries: null },
	];
	await h.evaluate(`(async()=>{
		await app.vault.createFolder('Showcase report');
		await app.vault.create('Showcase report/Release planning.md',${JSON.stringify('```timekeep\n' + JSON.stringify({ entries }) + '\n```\n')});
		const p=app.plugins.plugins['jira-sync'];p.settings.global.issuesFolder='Showcase report';
		p.settings.timekeep.statisticsTimeType='days';
		for(const key of Object.keys(p.settings.collapsedSections))p.settings.collapsedSections[key]=key==='statistics';
		await p.saveSettings();app.setting.openTabById('jira-sync');return null})()`);
	await h.waitFor(`document.querySelectorAll('.all-periods-display .timekeep-entry').length===2`);
	await h.evaluate(`(()=>{for(const e of document.querySelectorAll('.all-periods-display details'))e.open=true;
		document.querySelector('.timekeep-settings').scrollIntoView({block:'start'});return null})()`);
	await shot(`statistics-${locale}`);
	assert.equal((await h.ledger()).length, offset);
	h.check('fictional mapping settings/editor/catalog/JSON/statistics screenshots use the production UI without Jira requests', true);
}
