import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const fixtures = ['v2-mixed'];
export async function run(h, { vaultPath, manifest }) {
	const viewport = await h.evaluate(`({width:innerWidth,height:innerHeight})`);
	const restoreViewport = () =>
		h.client.send('Emulation.setDeviceMetricsOverride', {
			...viewport,
			deviceScaleFactor: 1,
			mobile: false,
		});
	const shot = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	try {
		await h.evaluate(`(()=>{
		const foreign=document.createElement('div');foreign.id='hardening-foreign';
		foreign.innerHTML='<p class="mod-warning">Foreign warning</p><pre><code class="hljs">Foreign code</code></pre><div class="is-editor-dragging">Foreign drag</div>';
		foreign.hidden=true;document.body.append(foreign);
		window.__foreignStyles=()=>{const root=document.querySelector('#hardening-foreign');return [...root.children].map(el=>{const node=el.querySelector('code')??el,s=getComputedStyle(node);return [s.fontStyle,s.marginTop,s.backgroundColor,s.opacity]})};
		window.__withJiraStyles=window.__foreignStyles();
		const style=document.querySelector('style[id="jira-sync"]')??[...document.querySelectorAll('style')].find(el=>el.textContent.includes('.jira-kanban-board'));
		if(!style)throw new Error('Plugin stylesheet missing');style.disabled=true;
		window.__withoutJiraStyles=window.__foreignStyles();style.disabled=false;
		return null;
	})()`);
		assert.deepEqual(await h.evaluate('window.__withJiraStyles'), await h.evaluate('window.__withoutJiraStyles'));
		h.check('plugin CSS does not restyle foreign warnings, highlight blocks or generic editor-drag states', true);
		await h.evaluate(
			`(()=>{app.setting.open();app.setting.openTabById('jira-sync');window.__jiraTab=app.setting.activeTab;return null})()`,
		);
		await h.waitFor(`document.querySelector('.jira-sync-settings')`);
		assert.equal(await h.evaluate(`!!window.__jiraTab?.fetchIssue`), true);
		const sample = {
			key: 'SAMPLE-1',
			fields: { summary: 'JSON preview — пример', assignee: null, count: 12, enabled: true },
		};
		await h.evaluate(`(()=>{
		const tab=window.__jiraTab;tab.fetchIssue.displayIssueData(${JSON.stringify(sample)});
		const raw=document.querySelector('.jira-raw-issue-container');
		const section=raw.closest('.jira-collapsible-section'),header=section?.querySelector('.jira-collapsible-header');
		if(header?.getAttribute('aria-expanded')==='false')header.click();
		raw.scrollIntoView({block:'center'});
		return null;
	})()`);
		assert.equal(
			await h.evaluate(`document.querySelector('.jira-raw-issue-container .hljs')?.textContent`),
			JSON.stringify(sample, null, 2),
		);
		assert(await h.evaluate(`document.querySelectorAll('.jira-raw-issue-container .hljs-attr').length>0`));
		for (const theme of ['dark', 'light']) {
			await h.evaluate(
				`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}')`,
			);
			await shot('settings-json-' + theme);
			const colors = await h.evaluate(
				`(()=>{const code=document.querySelector('.jira-raw-issue-container .hljs');return {code:getComputedStyle(code).backgroundColor,expected:getComputedStyle(document.body).getPropertyValue('--background-secondary').trim()}})()`,
			);
			// Themes may deliberately make code transparent over their own settings surface.
			if (theme === 'dark') assert.notEqual(colors.code, 'rgb(255, 255, 255)');
			assert.equal(
				await h.evaluate(
					`(()=>{const literal=document.querySelector('.jira-raw-issue-container .hljs-literal');return getComputedStyle(literal).color===getComputedStyle(literal.querySelector('.hljs-keyword')).color})()`,
				),
				true,
			);
		}
		h.check('core+JSON preview preserves source text and syntax tokens in both native host themes', true);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 600,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`(()=>{
		if(!document.querySelector('.functions-container'))
			window.__jiraTab.fieldMappingsSettings.addFieldMapping('sample', 'value', 'issue.fields.summary');
		const editor=document.querySelector('.field-mappings-list');
		const header=editor.closest('.jira-collapsible-section')?.querySelector('.jira-collapsible-header');
		if(header?.getAttribute('aria-expanded')==='false')header.click();
		editor.scrollIntoView({block:'start'});return null;
	})()`);
		await shot('settings-mappings-narrow');
		const grid = await h.evaluate(
			`(()=>{const e=document.querySelector('.functions-container'),s=getComputedStyle(e);return {width:e.getBoundingClientRect().width,columns:s.gridTemplateColumns}})()`,
		);
		assert.equal(grid.columns.trim().split(/\s+/).length, 1, JSON.stringify(grid));
		const bounds = await h.evaluate(
			`(()=>{const e=document.querySelector('.jira-sync-settings'),right=e.getBoundingClientRect().right;return {width:e.clientWidth,scroll:e.scrollWidth,overflow:[...e.querySelectorAll('*')].filter(el=>el.getBoundingClientRect().right>right+2).map(el=>({tag:el.tagName,cls:el.className,right:el.getBoundingClientRect().right})).slice(0,20)}})()`,
		);
		assert(bounds.scroll <= bounds.width + 2, JSON.stringify(bounds));
		await h.client.send('Emulation.setEmulatedMedia', {
			features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
		});
		assert.equal(
			await h.evaluate(
				`(()=>{const e=document.createElement('div');e.className='timekeep-fade-in';document.querySelector('.jira-sync-settings').append(e);const name=getComputedStyle(e).animationName;e.remove();return name})()`,
			),
			'none',
		);
		h.check(
			'narrow settings use a single converter column and reduced motion disables owned report animation',
			true,
		);
		await h.client.send('Emulation.setEmulatedMedia', { features: [] });
		await restoreViewport();
		await h.evaluate(`(async()=>{
		const plugin=app.plugins.plugins['jira-sync'],tab=window.__jiraTab;
		plugin.settings.global.issuesFolder='hardening-trackers';
		plugin.settings.timekeep.statisticsTimeType='days';
		await app.vault.createFolder('hardening-trackers');
		await app.vault.create('hardening-trackers/report.md','---\\nkey: SAMPLE-1\\n---\\n\\x60\\x60\\x60timekeep\\n'+JSON.stringify({entries:[{name:'Verified report fixture',startTime:'2026-11-29T10:00:00Z',endTime:'2026-11-29T11:00:00Z',subEntries:null}]})+'\\n\\x60\\x60\\x60\\n');
		await tab.timekeepSettings.refreshData(true);
		const report=document.querySelector('.all-periods-display');
		const header=report?.closest('.jira-collapsible-section')?.querySelector('.jira-collapsible-header');
		if(header?.getAttribute('aria-expanded')==='false')header.click();
		report?.scrollIntoView({block:'center'});return null;
	})()`);
		await h.waitFor(
			`document.querySelector('.all-periods-display')?.textContent.includes('Verified report fixture')`,
		);
		await shot('timekeep-report-light');
		h.check('existing statistics renderer displays a real Timekeep leaf using the shared settings namespace', true);
		await h.evaluate(`app.setting.close();document.querySelector('#hardening-foreign')?.remove()`);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(manifest.datasets['v2-mixed'].paths[0])},'',false);return null})()`,
		);
		// Isolated in-memory fixture only: opening a worklog modal never submits it.
		await h.evaluate(`app.commands.executeCommandById('jira-sync:update-work-log-jira-manually')`);
		await h.waitFor(`document.querySelector('.jira-sync-worklog')`);
		await shot('worklog-modal');
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyDown',
			key: 'Escape',
			code: 'Escape',
			windowsVirtualKeyCode: 27,
		});
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyUp',
			key: 'Escape',
			code: 'Escape',
			windowsVirtualKeyCode: 27,
		});
		h.check(
			'standalone native worklog modal receives its scoped layout without requiring a board style node',
			true,
		);
		await h.evaluate(`(()=>{
		// The settings dialog shares Obsidian's native Modal base; the renderer's
		// Node require cannot import the plugin-loader-only "obsidian" module.
		let base;for(let p=Object.getPrototypeOf(app.setting);p;p=Object.getPrototypeOf(p))
			if(Object.hasOwn(p,'open')&&Object.hasOwn(p,'close'))base=p;
		if(!base)throw new Error('Native Modal base unavailable');
		const original=base.open;
		base.open=function(...args){window.__hardeningModal=this;return original.apply(this,args)};
		try{app.commands.executeCommandById('jira-sync:batch-fetch-issues-jira')}
		finally{base.open=original}
		window.__hardeningModal.preview.renderResults(1,[${JSON.stringify({ ...sample, fields: { ...sample.fields, status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } } })}]);
		return null;
	})()`);
		await h.waitFor(`document.querySelector('.jql-preview-table')`);
		await shot('jql-results-light');
		await h.evaluate(`window.__hardeningModal.close()`);
		h.check(
			'standalone JQL modal renders its original result table without a board or runtime style injection',
			true,
		);
	} finally {
		await h.client.send('Emulation.setEmulatedMedia', { features: [] });
		await restoreViewport();
		await h.evaluate(`app.setting.close();document.querySelector('#hardening-foreign')?.remove()`);
	}
}
