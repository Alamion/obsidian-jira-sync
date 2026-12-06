import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	// Disposable-vault presentation fixture, not evidence of a real scheduled pull.
	await h.evaluate(`(async()=>{
		const p=${plugin},now=Date.now();
		await app.vault.createFolder('Details review');
		let r=await p.automation.store.add(now,{folder:'Details review',cron:'0 9 * * *',enabled:true,catchUpOnResume:false},'UTC');
		await p.automation.store.edit(r.id,r.revision,{enabled:false},now,'UTC');
		await p.saveSettings(s=>({jiraAutomation:{...s.jiraAutomation,rules:s.jiraAutomation.rules.map(rule=>({
			...rule,state:{...rule.state,lastAttemptAt:now,lastResult:{
				runId:'details-fixture',revision:rule.revision,trigger:'scheduled',slotUtc:now,
				startedAtUtc:now,finishedAtUtc:now,kind:'partial',
				counts:{discovered:150,local:0,updated:0,current:0,skipped:150,failed:0,unprocessed:0},
				problems:Array.from({length:150},(_,i)=>({path:'Details review/'+(i===42?'Needle-42':'Task-'+i)+' — long issue summary for wrapping.md',reason:'locally-modified'})),
				omittedProblems:3
			}}
		}))}}));
		return null;
	})()`);
	const offset = (await h.ledger()).length;
	const settle = async () =>
		h.evaluate(`(async()=>{
			await Promise.all(document.getAnimations()
				.filter(a=>a.effect?.getTiming().iterations!==Infinity)
				.map(a=>a.finished.catch(()=>{})));
			return null;
		})()`);
	for (const locale of ['en', 'ru'])
		for (const theme of ['dark', 'light'])
			for (const width of [1440, 520]) {
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height: 1000,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await h.evaluate(`(()=>{
					localStorage.setItem('language',${JSON.stringify(locale)});
					document.body.classList.toggle('theme-dark',${theme === 'dark'});
					document.body.classList.toggle('theme-light',${theme === 'light'});
					app.setting.close();app.setting.open();app.setting.openTabById('jira-sync');
					const s=document.querySelector('[data-section="automation"]'),header=s.querySelector('.jira-collapsible-header');
					for(const h of document.querySelectorAll('.jira-sync-settings .jira-collapsible-header[aria-expanded="true"]'))h.click();
					s.scrollIntoView({block:'start'});return null;
				})()`);
				assert.equal(
					await h.evaluate(
						`!!document.querySelector('[data-action="automation-add"]')?.getClientRects().length`,
					),
					false,
				);
				await settle();
				const collapsedImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
				await writeFile(
					join(dirname(vaultPath), `004-details-${locale}-${theme}-${width}-collapsed.png`),
					Buffer.from(collapsedImage.data, 'base64'),
				);
				await h.click('[data-section="automation"] > .jira-collapsible-header');
				await h.waitFor(`!!document.querySelector('.jira-automation-details-list')`);
				await h.evaluate(
					`document.querySelector('[data-section="automation"]').scrollIntoView({block:'start'})`,
				);
				assert.equal(
					await h.evaluate(
						`(()=>{const root=document.querySelector('.jira-automation-settings'),button=root.querySelector('[data-action="automation-add"]');
							return button.getClientRects().length>0&&root.firstElementChild.contains(button)&&root.children[1].classList.contains('jira-automation-rule-list')})()`,
					),
					true,
				);
				await settle();
				const introImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
				await writeFile(
					join(dirname(vaultPath), `004-details-${locale}-${theme}-${width}-intro.png`),
					Buffer.from(introImage.data, 'base64'),
				);
				await h.click('.jira-automation-rule details > summary');
				const metrics = await h.evaluate(`(()=>{
					const v=document.querySelector('.jira-automation-details-list'),s=getComputedStyle(v);
					v.focus();v.scrollTop=100;
					const range=document.createRange();range.selectNodeContents(v.querySelector('li'));
					const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
					return {height:v.clientHeight,overflow:v.scrollHeight>v.clientHeight,scroll:v.scrollTop,
						select:s.userSelect,selection:selection.toString(),focus:document.activeElement===v};
				})()`);
				assert(metrics.height <= 450 && metrics.overflow && metrics.scroll > 0 && metrics.focus);
				assert.equal(metrics.select, 'text');
				assert(metrics.selection.includes('Task-0'));
				await h.evaluate(
					`(()=>{window.getSelection().removeAllRanges();document.querySelector('.jira-automation-details-list').scrollTop=0;return null})()`,
				);
				const shot = async (suffix) => {
					await h.evaluate(
						`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`,
					);
					const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
					await writeFile(
						join(dirname(vaultPath), `004-details-${locale}-${theme}-${width}-${suffix}.png`),
						Buffer.from(image.data, 'base64'),
					);
				};
				await shot('all');
				const search = async (value) =>
					h.evaluate(`(()=>{
					const e=document.querySelector('.jira-automation-details-search input');
					e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));return null;
				})()`);
				await search('NEEDLE-42');
				assert.equal(
					await h.evaluate(
						`document.querySelectorAll('.jira-automation-details-list li:not([hidden])').length`,
					),
					1,
				);
				await shot('filtered');
				await search('missing text');
				assert.equal(
					await h.evaluate(`document.querySelector('.jira-automation-details-list [role="status"]').hidden`),
					false,
				);
				await shot('empty');
				await search('');
				assert.equal(
					await h.evaluate(
						`document.querySelectorAll('.jira-automation-details-list li:not([hidden])').length`,
					),
					150,
				);
				await h.click('.jira-automation-rule details > summary');
				h.check(
					`bounded selectable details, search/reset/empty state and collapsible Add action: ${locale}/${theme}/${width}`,
					true,
				);
			}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	assert.equal((await h.ledger()).length, offset);
	await h.evaluate(`app.setting.close()`);
}
