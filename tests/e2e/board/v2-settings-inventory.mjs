import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH), locale = process.env.E2E_LOCALE ?? 'en';
	const plugin = `app.plugins.plugins['jira-sync']`;
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`app.workspace.layoutReady && !!${plugin}`);
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await app.vault.createFolder('Inventory review');
		for(let i=0;i<100;i++){
			const folder='Inventory review/Rule '+String(i).padStart(3,'0')+' — representative folder name';
			await app.vault.createFolder(folder);
			await p.automation.store.add(Date.now(),{
				folder,cron:'0 9 * * *',enabled:false,catchUpOnResume:false
			},'UTC');
		}
		for(const key of Object.keys(p.settings.collapsedSections))p.settings.collapsedSections[key]=key==='automation';
		p.settings.collapsedSections.automation=true;
		await p.saveSettings();app.setting.open();app.setting.openTabById('jira-sync');return null;
	})()`);
	await h.waitFor(`document.querySelectorAll('.jira-automation-rule').length===100`);
	const offset = (await h.ledger()).length;
	const dataPath = join(vaultPath, '.obsidian/plugins/jira-sync/data.json');
	const before = await readFile(dataPath, 'utf8');
	const settle = () => h.waitFor(`document.querySelector('.jira-sync-settings').getAnimations({subtree:true})
		.every(animation=>animation.playState!=='running')`);
	const shot = async name => {
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
		await h.waitFor(`!document.querySelector('.tooltip')`);
		await settle();
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	const metrics = [];
	for (const theme of ['light', 'dark']) for (const width of [1440, 800]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{
			document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
			const list=document.querySelector('.jira-automation-rule-list');list.scrollTop=0;
			document.querySelector('[data-section="automation"]').scrollIntoView({block:'start'});return null;
		})()`);
		await shot(`folder-inventory-${locale}-${theme}-${width}-start`);
		const measure = await h.evaluate(`(()=>{
			const list=document.querySelector('.jira-automation-rule-list'),r=list.getBoundingClientRect();
			const add=document.querySelector('[data-action="automation-add"]'),a=add.getBoundingClientRect();
			return {height:r.height,clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,
				clientWidth:list.clientWidth,scrollWidth:list.scrollWidth,overflow:getComputedStyle(list).overflowY,
				addOutside:!list.contains(add),addVisible:a.top>=0 && a.bottom<=innerHeight,
				cards:list.querySelectorAll('.jira-automation-rule').length};
		})()`);
		metrics.push({ theme, width, ...measure });
		await writeFile(join(root, 'folder-inventory-metrics.json'), JSON.stringify(metrics, null, 2));
		assert(measure.height <= 451 && measure.height >= 200 && measure.scrollHeight > measure.clientHeight,
			'100-rule inventory must have bounded vertical scrolling');
		assert(measure.overflow === 'auto' && measure.scrollWidth <= measure.clientWidth + 1,
			'list scrolls vertically without horizontal clipping');
		assert(measure.addOutside && measure.addVisible && measure.cards === 100,
			'Add stays outside the list and every rule remains present');
		await h.evaluate(`document.querySelector('.jira-automation-rule-list').focus();null`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
		});
		await h.waitFor(`document.querySelector('.jira-automation-rule-list').scrollTop>0`);
		await h.evaluate(`document.querySelector('.jira-automation-rule:last-child [data-action="automation-edit"]').focus();null`);
		assert(await h.evaluate(`(()=>{
			const list=document.querySelector('.jira-automation-rule-list'),r=list.getBoundingClientRect();
			const focused=document.activeElement,e=focused.getBoundingClientRect();
			return focused.closest('.jira-automation-rule')===list.lastElementChild && e.top>=r.top && e.bottom<=r.bottom;
		})()`), 'last rule edit remains reachable');
		await shot(`folder-inventory-${locale}-${theme}-${width}-end`);
		// Native edit and Add dialogs are rendered above the bounded list, never clipped.
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
			...(type === 'keyDown' ? { text: '\r' } : {}),
		});
		await h.waitFor(`!!document.querySelector('.jira-automation-modal')`);
		assert(await h.evaluate(`document.querySelector('.jira-automation-modal input').value.includes('Rule 099')`),
			'last rule opens the correct editor');
		await shot(`folder-inventory-${locale}-${theme}-${width}-edit`);
		await h.click('.jira-automation-modal [data-action="automation-cancel"]');
		await h.waitFor(`!document.querySelector('.jira-automation-modal')`);
		await h.click('[data-action="automation-add"]');
		await h.waitFor(`!!document.querySelector('.jira-automation-modal')`);
		await h.click('.jira-automation-modal [data-action="automation-cancel"]');
		await h.waitFor(`!document.querySelector('.jira-automation-modal')`);
		h.check(`100-rule list scrolls, last Edit/Add are reachable without writes ${locale}/${theme}/${width}`, true);
	}
	// Shared collapse arrows must not inherit state from an ancestor report group/section.
	for (const section of ['automation', 'kanban-defaults']) {
		const state = await h.evaluate(`(()=>{
			const header=document.querySelector('[data-section="${section}"] > .jira-collapsible-header');
			return {open:header.getAttribute('aria-expanded')==='true'};
		})()`);
		const observed = [];
		for (let i=0;i<2;i++) {
			await h.click(`[data-section="${section}"] > .jira-collapsible-header`);
			assert(await h.evaluate(`document.querySelector('[data-section="${section}"] > .jira-collapsible-header > .jira-collapse-icon')
				.getAnimations().some(animation=>animation.transitionProperty==='transform')`),
				'section state change must start a real transform transition');
			await settle();
			await shot(`section-chevron-${locale}-${section}-${i}`);
			observed.push(await h.evaluate(`(()=>{
				const header=document.querySelector('[data-section="${section}"] > .jira-collapsible-header'),
					icon=header.querySelector('.jira-collapse-icon'),style=getComputedStyle(icon);
				return {open:header.getAttribute('aria-expanded')==='true',transform:style.transform,
					duration:style.transitionDuration};
			})()`));
		}
		for (const result of observed) {
			assert(result.duration.includes('0.2s'), 'normal-motion chevron retains its transition');
			assert.equal(result.transform, result.open ? 'none' : 'matrix(0, -1, 1, 0, 0, 0)', 'chevron matches its own open state');
		}
		assert.equal(observed[1].open, state.open);
		h.check(`${section} chevron rotates on collapse and returns on expansion`, true);
	}
	await h.client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
	assert(await h.evaluate(`getComputedStyle(document.querySelector('.jira-collapsible-header .jira-collapse-icon')).transitionDuration==='0s'`),
		'reduced-motion disables section-chevron animation');
	await h.client.send('Emulation.setEmulatedMedia', { features: [] });
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null})()`);
	assert.equal(await readFile(dataPath, 'utf8'), before);
	assert.equal((await h.ledger()).length, offset);
	h.check('rule browsing, Add/Edit cancellation and round-trip section toggles preserve settings and make no Jira requests', true);
}
