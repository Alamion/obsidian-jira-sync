import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Native UI stress fixture; service responses are controlled, not live Jira acceptance. */
export async function run(h, { vaultPath }) {
	const plugin = "app.plugins.plugins['jira-sync']";
	const basePath = 'Refresh result filters.base';
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'result-filter-review',
		mode: 'jira',
		columnsByProperty: {},
		unlistedPolicy: 'column',
		presentation: {},
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	await h.evaluate(`(async()=>{
		await app.vault.create('Refresh results sample.md','---\\nsummary: Refresh results review\\nstatus: To Do\\n---\\n');
		await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(
			stringify({
				filters: { and: ['file.path == "Refresh results sample.md"'] },
				views: [
					{
						type: 'jira-kanban',
						name: 'Results review',
						groupBy: { property: 'status', direction: 'ASC' },
						order: ['summary', 'status'],
						jiraKanban: JSON.stringify(config),
					},
				],
			}),
		)});
		return null;
	})()`);
	const root = '.jira-kanban-status-refresh';
	const resultRows = root + ' [data-status-refresh-result]:not([hidden])';
	const filter = root + ' [data-refresh-result-filter]';
	const search = root + ' [data-refresh-result-search]';
	const setFilter = async (value) =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(filter)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('change',{bubbles:true}));return null;
	})()`);
	const setSearch = async (value) =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(search)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
	const count = async () => h.evaluate(`document.querySelectorAll(${JSON.stringify(resultRows)}).length`);
	const capture = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const offset = (await h.ledger()).length;
	for (const [locale, theme, width, height] of [
		['en', 'dark', 1440, 950],
		['ru', 'light', 420, 650],
	]) {
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.reload(`${plugin}?.kanbanAvailability.available&&app.workspace.layoutReady`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`(async()=>{
			await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);
			document.body.classList.remove('theme-light','theme-dark');
			document.body.classList.add('theme-${theme}');
			return null;
		})()`);
		await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.v2?.snapshot.cards.size===1`, 30000);
		await h.evaluate(`(()=>{
			const surface=app.workspace.activeLeaf.view.controller.view.v2;
			surface.refreshStatuses([{path:'Constructor probe.md',fileCtime:1,ref:null}],'all');
			globalThis.__resultFilterModalClass=surface.statusModal.constructor;
			surface.statusModal.close();
			globalThis.__resultFilterCalls=0;
			const refresh=async(target)=>{
				const index=globalThis.__resultFilterCalls++;
				if(index===50)await new Promise(resolve=>{globalThis.__resultFilterGate=resolve;});
				return {path:target.path,kind:[4,207,498].includes(index)?'failed':index%3===0?'skipped':index%2?'current':'updated',
					reason:[4,207,498].includes(index)?'mapping-failed':index%3===0?'note-not-jira-bound':undefined};
			};
			const targets=Array.from({length:500},(_,i)=>({path:'Release notes/DEMO-'+i+'.md',fileCtime:i+1,ref:null}));
			globalThis.__resultFilterModal=new globalThis.__resultFilterModalClass(app,targets,refresh,()=>{},'all');
			globalThis.__resultFilterModal.open();
			return null;
		})()`);
		try {
			await capture(`refresh-confirmation-${locale}-${width}`);
			await h.click(root + ' [data-action="confirm-status-refresh"]');
			await h.waitFor(`globalThis.__resultFilterCalls===51`);
			await setFilter('failed');
			assert.equal(await count(), 1);
			await h.evaluate(`globalThis.__resultFilterGate();void 0`);
			await h.waitFor(`document.querySelector(${JSON.stringify(root)})?.dataset.complete==='true'`, 30000);
			assert.equal(await count(), 3);
			await setSearch('  demo-207 ');
			assert.equal(await count(), 1);
			await setSearch('mapping-failed');
			assert.equal(await count(), 3);
			await setSearch('no match');
			assert.equal(await count(), 0);
			assert.equal(await h.evaluate(`document.querySelector('[data-refresh-result-empty]').hidden`), false);
			await setSearch('');
			await h.evaluate(`document.querySelector(${JSON.stringify(filter)}).focus()`);
			for (const type of ['keyDown', 'keyUp'])
				await h.client.send('Input.dispatchKeyEvent', {
					type,
					key: 'Tab',
					code: 'Tab',
					windowsVirtualKeyCode: 9,
				});
			assert.equal(
				await h.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(search)})`),
				true,
			);
			await h.client.send('Input.insertText', { text: 'DEMO-207' });
			assert.equal(await count(), 1);
			await setSearch('');
			await h.waitFor(`(()=>{
				const first=document.querySelector(${JSON.stringify(resultRows)});
				return first&&parseFloat(getComputedStyle(first).borderTopWidth)===0;
			})()`);
			await capture(`refresh-failed-${locale}-${width}`);
			assert.equal(await h.evaluate(`globalThis.__resultFilterCalls`), 500);
			const layout = await h.evaluate(`(()=>{
				const modal=document.querySelector(${JSON.stringify(root)});
				const list=modal.querySelector('.jira-kanban-inspector-list').getBoundingClientRect();
				const footer=modal.querySelector('.jira-kanban-inspector-footer').getBoundingClientRect();
				const controls=modal.querySelector('.jira-kanban-inspector-controls').getBoundingClientRect();
				const first=modal.querySelector('[data-status-refresh-result]:not([hidden])');
				return {listHeight:list.height,controlsBottom:controls.bottom,listTop:list.top,listBottom:list.bottom,footerTop:footer.top,footerBottom:footer.bottom,
					firstTop:first.getBoundingClientRect().top,firstBorder:parseFloat(getComputedStyle(first).borderTopWidth)};
			})()`);
			assert(layout.listHeight > 80, JSON.stringify(layout));
			assert(layout.controlsBottom <= layout.listTop + 1, JSON.stringify(layout));
			assert(layout.listBottom <= layout.footerTop + 1, JSON.stringify(layout));
			assert(layout.footerBottom <= height, JSON.stringify(layout));
			assert(layout.firstTop - layout.listTop >= 8, JSON.stringify(layout));
			assert.equal(layout.firstBorder, 0, JSON.stringify(layout));
			await setFilter('');
			assert.equal(await count(), 500);
			await setFilter('skipped');
			assert((await count()) > 0);
			await h.click(root + ' [data-action="close-status-refresh"]');
			// Shared diagnostics/status-only path and changed-only omission use the same real modal.
			await h.evaluate(`(()=>{
				globalThis.__resultFilterModal=new globalThis.__resultFilterModalClass(app,
					[{path:'Status repair/DEMO-4.md',fileCtime:1,ref:null}],
					async target=>({path:target.path,kind:'failed',reason:'mapping-failed'}),()=>{},'status');
				globalThis.__resultFilterModal.open();
				return null;
			})()`);
			await h.click(root + ' [data-action="confirm-status-refresh"]');
			await h.waitFor(`document.querySelector(${JSON.stringify(root)})?.dataset.complete==='true'`);
			await setFilter('failed');
			assert.equal(await count(), 1);
			await h.click(root + ' [data-action="close-status-refresh"]');
			await h.evaluate(`(()=>{
				globalThis.__planningChecks=0;globalThis.__plannedFetches=0;
				globalThis.__resultFilterModal=new globalThis.__resultFilterModalClass(app,
					Array.from({length:500},(_,i)=>({path:'Plan/DEMO-'+i+'.md',fileCtime:i+1,ref:null})),
					async(target,active,onlyChanged,prepareOnly)=>{
						if(prepareOnly) {
							globalThis.__planningChecks++;
							if(target.path==='Plan/DEMO-0.md')await new Promise(resolve=>{globalThis.__prepareGate=resolve});
							return {path:target.path,kind:'current',...(['Plan/DEMO-4.md','Plan/DEMO-207.md'].includes(target.path)?{requiresRefresh:true}:{unchangedInJira:true})};
						}
						globalThis.__plannedFetches++;
						if(globalThis.__plannedFetches===1)await new Promise(resolve=>{globalThis.__executeGate=resolve});
						return {path:target.path,kind:'updated'};
					},()=>{},'all');
				globalThis.__resultFilterModal.open();return null;
			})()`);
			await h.click(root + ' [data-action="only-changed-refresh"]');
			await h.click(root + ' [data-action="confirm-status-refresh"]');
			await h.waitFor(`globalThis.__planningChecks===1`);
			await capture(`refresh-preparing-${locale}-${width}`);
			await h.evaluate(`globalThis.__prepareGate();void 0`);
			await h.waitFor(`globalThis.__plannedFetches===1`);
			assert.equal(await h.evaluate(`globalThis.__planningChecks`), 500);
			assert.equal(await count(), 0);
			assert(
				await h.evaluate(
					`document.querySelector(${JSON.stringify(root)}).querySelector('.jira-kanban-inspector-controls > p').textContent.includes('2')`,
				),
			);
			await capture(`refresh-two-required-${locale}-${width}`);
			await h.evaluate(`globalThis.__executeGate();void 0`);
			await h.waitFor(`document.querySelector(${JSON.stringify(root)})?.dataset.complete==='true'`);
			assert.equal(await h.evaluate(`globalThis.__plannedFetches`), 2);
			assert.equal(await count(), 2);
			await h.click(root + ' [data-action="close-status-refresh"]');
			await h.evaluate(`(()=>{
				globalThis.__resultFilterModal=new globalThis.__resultFilterModalClass(app,
					Array.from({length:432},(_,i)=>({path:'Unchanged/'+i+'.md',fileCtime:i+1,ref:null})),
					async(target,active,onlyChanged,prepareOnly)=>{
						const index=Number(target.path.match(/(\\d+)\\.md$/)[1]);
						return index<106
							?{path:target.path,kind:'current',...(prepareOnly?{requiresRefresh:true}:{})}
							:{path:target.path,kind:'skipped',reason:'note-not-jira-bound'};
					},()=>{},'all');
				globalThis.__resultFilterModal.open();
				return null;
			})()`);
			await h.click(root + ' [data-action="only-changed-refresh"]');
			await h.click(root + ' [data-action="confirm-status-refresh"]');
			await h.waitFor(`document.querySelector(${JSON.stringify(root)})?.dataset.complete==='true'`);
			assert.equal(await count(), 0);
			assert.equal(
				await h.evaluate(
					`document.querySelector(${JSON.stringify(filter)}).options[0].textContent.endsWith('(0)')`,
				),
				true,
			);
			await capture(`refresh-unchanged-${locale}-${width}`);
			await h.click(root + ' [data-action="close-status-refresh"]');
			h.check(
				`${locale} native 500-result search/outcome intersection, streaming failures, status repair and unchanged-only omission`,
				true,
			);
		} finally {
			await h.evaluate(`(()=>{
				globalThis.__resultFilterModal?.close();
				delete globalThis.__resultFilterModal;
				delete globalThis.__resultFilterModalClass;
				delete globalThis.__resultFilterGate;
				delete globalThis.__prepareGate;delete globalThis.__executeGate;
				return null;
			})()`);
		}
	}
	assert.equal((await h.ledger()).length, offset);
	h.check(
		'filtering controlled UI responses sends no Jira requests; production service acceptance uses v2-status-refresh separately',
		true,
	);
}
