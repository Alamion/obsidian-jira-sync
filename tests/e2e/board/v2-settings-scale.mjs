import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// First T061 scenario: real report reader/rendering, not injected report DOM.
export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH), locale = process.env.E2E_LOCALE ?? 'en';
	const plugin = `app.plugins.plugins['jira-sync']`;
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`app.workspace.layoutReady && !!${plugin}`);
	const paths = [];
	for (let group = 0; group < 4; group++) {
		const entries = Array.from({ length: 20 }, (_, day) =>
			Array.from({ length: group === 0 ? 80 : 2 }, (_, index) => {
				const start = Date.UTC(2026, 10, day + 1, 8, index);
				return {
					name: `Task ${day}-${index} ${'Long but complete report entry '.repeat(3)}`,
					startTime: new Date(start).toISOString(),
					endTime: new Date(start + 60000).toISOString(),
				};
			}),
		).flat();
		const path = `scale-report/Group ${group} — representative report.md`;
		paths.push(path);
		await h.evaluate(`(async()=>{
			if(!app.vault.getAbstractFileByPath('scale-report'))await app.vault.createFolder('scale-report');
			await app.vault.create(${JSON.stringify(path)},${JSON.stringify('```timekeep\n' + JSON.stringify({ entries }) + '\n```')});
			return null;
		})()`);
	}
	await h.evaluate(`(async()=>{
		const p=${plugin};
		p.settings.global.issuesFolder='scale-report';
		p.settings.timekeep.statisticsTimeType='days';p.settings.timekeep.maxItemsToShow=20;
		for(const key of Object.keys(p.settings.collapsedSections))p.settings.collapsedSections[key]=key==='statistics';
		await p.saveSettings();app.setting.open();app.setting.openTabById('jira-sync');return null;
	})()`);
	await h.waitFor(`document.querySelectorAll('.all-periods-display .timekeep-entry').length===1720`);
	const dataPath = join(vaultPath, '.obsidian/plugins/jira-sync/data.json');
	const before = await readFile(dataPath, 'utf8');
	const notes = await Promise.all(paths.map(path => h.readVault(path)));
	const ledger = (await h.ledger()).length;
	const measures = [];
	// Narrow desktop settings include the host navigation; this is not mobile acceptance.
	for (const theme of ['light', 'dark']) for (const width of [1440, 800]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{
			document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
			const report=document.querySelector('.all-periods-display');
			report.scrollTop=0;report.scrollIntoView({block:'center'});
			const group=[...report.querySelectorAll('.period-section:first-of-type .timekeep-group-card')]
				.find(el=>el.querySelector('.timekeep-group-title').textContent.startsWith('Group 0'));
			group.open=false;
			group.querySelector('.timekeep-group-header').focus();return null;
		})()`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
			...(type === 'keyDown' ? { text: '\r' } : {}),
		});
		await h.waitFor(`document.activeElement.closest('.timekeep-group-card')?.open===true`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32,
			...(type === 'keyDown' ? { text: ' ' } : {}),
		});
		await h.waitFor(`document.activeElement.closest('.timekeep-group-card')?.open===false`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
			...(type === 'keyDown' ? { text: '\r' } : {}),
		});
		await h.waitFor(`document.activeElement.closest('.timekeep-group-card')?.open===true`);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		await h.waitFor(`document.querySelector('.all-periods-display').getAnimations({subtree:true})
			.every(animation=>animation.playState!=='running')`);
		const measure = await h.evaluate(`(()=>{
			const report=document.querySelector('.all-periods-display'),r=report.getBoundingClientRect();
			const entry=report.querySelector('.timekeep-entry');
			return {height:r.height,scrollHeight:report.scrollHeight,clientHeight:report.clientHeight,
				clientWidth:report.clientWidth,scrollWidth:report.scrollWidth,overflow:getComputedStyle(report).overflowY,
				entryText:entry.textContent,periods:report.querySelectorAll('.period-section').length,
				groups:report.querySelectorAll('.timekeep-group-card').length,entries:report.querySelectorAll('.timekeep-entry').length,
				headerBackground:getComputedStyle(report.querySelector('.timekeep-group-header')).backgroundColor,
				headerColor:getComputedStyle(report.querySelector('.timekeep-group-header')).color};
		})()`);
		measures.push({ theme, width, ...measure });
		assert(measure.height <= 451 && measure.height >= 200, 'bounded report height');
		assert(measure.scrollHeight > measure.clientHeight && measure.overflow === 'auto', 'report owns scrolling');
		assert(measure.scrollWidth <= measure.clientWidth + 1, 'no horizontal report overflow');
		assert.equal(measure.periods, 20);assert.equal(measure.groups, 80);assert.equal(measure.entries, 1720);
		const shot = async suffix => {
			await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
			await h.waitFor(`!document.querySelector('.tooltip')`);
			const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(root, `settings-scale-${locale}-${theme}-${width}-${suffix}.png`), Buffer.from(data, 'base64'));
		};
		await shot('start');
		{
			await h.evaluate(`(()=>{
				const report=document.querySelector('.all-periods-display');
				report.focus();report.scrollTop=0;return null;
			})()`);
			for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
				type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
			});
			await h.waitFor(`document.querySelector('.all-periods-display').scrollTop>0`);
			await h.evaluate(`(()=>{
				const report=document.querySelector('.all-periods-display');
				const last=report.querySelector('.period-section:last-child .timekeep-group-card:last-child');
				last.open=true;last.querySelector('.timekeep-entry:last-child').scrollIntoView({block:'center'});
				return null;
			})()`);
			assert(await h.evaluate(`(()=>{
				const report=document.querySelector('.all-periods-display'),r=report.getBoundingClientRect();
				const last=report.querySelector('.period-section:last-child .timekeep-group-card:last-child .timekeep-entry:last-child'),e=last.getBoundingClientRect();
				return report.scrollTop>0 && e.top>=r.top && e.bottom<=r.bottom;
			})()`), 'last entry must be visible inside the bounded report');
			await shot('end');
			await h.evaluate(`document.querySelector('[data-section="kanban-defaults"] .jira-collapsible-header').focus();null`);
			assert(await h.evaluate(`(()=>{
				const el=document.activeElement,r=el.getBoundingClientRect();
				return el.closest('[data-section="kanban-defaults"]')!==null && r.top>=0 && r.bottom<=innerHeight;
			})()`), 'following Kanban settings must remain reachable by focus');
		}
		h.check(`report retains every period/group/entry with reachable tail and following settings ${locale}/${theme}/${width}`, true);
	}
	assert.equal(await readFile(dataPath, 'utf8'), before);
	assert.deepEqual(await Promise.all(paths.map(path => h.readVault(path))), notes);
	assert.equal((await h.ledger()).length, ledger);
	h.check('report browsing and expansion do not change notes/settings or dispatch Jira requests', true);
	await writeFile(join(root, 'settings-scale-measurements.json'), JSON.stringify({ measures }, null, 2));
}
