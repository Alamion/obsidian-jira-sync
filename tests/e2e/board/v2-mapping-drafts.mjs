import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// Real native UI/serialization/Worker lifecycle; fault injection is confined to this throwaway host.
export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH), plugin = `app.plugins.plugins['jira-sync']`;
	const locale = process.env.E2E_LOCALE ?? 'en';
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`app.workspace.layoutReady && !!${plugin}`);
	const change = (name, value, event = 'input') => h.evaluate(`(()=>{
		const el=document.querySelector('[data-mapping="${name}"]');
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('${event}',{bubbles:true}));return null;
	})()`);
	const key = async (key, code, windowsVirtualKeyCode) => {
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key, code, windowsVirtualKeyCode, ...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {}),
		});
	};
	const shot = async name => {
		await h.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))');
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	const open = async () => {
		await h.evaluate(`(()=>{
			app.setting.open();app.setting.openTabById('jira-sync');
			const button=document.querySelector('[data-mapping="open"]');
			const header=button.closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
			if(header.getAttribute('aria-expanded')==='false')header.click();
			button.click();return null;
		})()`);
		await h.waitFor(`!!document.querySelector('[data-mapping="field-name"]')`);
	};
	const confirm = async accept => {
		await h.waitFor(`!!document.querySelector('.jira-confirm-modal')`);
		await h.evaluate(`(()=>{
			document.querySelector('.jira-confirm-modal').querySelectorAll('button')[${accept ? 0 : 1}].click();return null;
		})()`);
	};
	const discard = async () => {
		await h.click('[data-mapping="close"]');
		await confirm(true);
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	};
	const dataPath = join(vaultPath, '.obsidian/plugins/jira-sync/data.json');
	const notes = async (directory = vaultPath, prefix = '') => {
		const hashes = {};
		for (const item of await readdir(directory, { withFileTypes: true })) {
			if (item.name === '.obsidian') continue;
			const path = join(directory, item.name), relative = prefix + item.name;
			if (item.isDirectory()) Object.assign(hashes, await notes(path, relative + '/'));
			else hashes[relative] = createHash('sha256').update(await readFile(path)).digest('hex');
		}
		return hashes;
	};
	await open();
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null})()`);
	const baseline = await readFile(dataPath, 'utf8'), notesBefore = await notes(), offset = (await h.ledger()).length;
	await h.evaluate(`(()=>{
		window.__lifecycleBase={mapping:${plugin}.settings.fieldMapping,registry:${plugin}.settings.localStageProperties};
		return null;
	})()`);

	// Each ordinary conflict keeps the actual native editor and its dirty metadata.
	await change('field-name', 'lifecycle_draft');
	await change('jira-field-tag', 'customfield_42');
	await h.evaluate(`(async()=>{
		${plugin}.settings.fieldMapping={...${plugin}.settings.fieldMapping,
			fieldMappingsStrings:{...${plugin}.settings.fieldMapping.fieldMappingsStrings,
				external_row:{fromJira:'issue.key',toJira:'value',jiraFieldName:'key'}}};
		await ${plugin}.saveSettings();return null;
	})()`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0 &&
		!document.querySelector('[data-mapping="save"]').disabled`);
	assert((await h.readSettings()).fieldMapping.fieldMappingsStrings.external_row);
	assert(!(await h.readSettings()).fieldMapping.fieldMappingsStrings.lifecycle_draft);
	h.check('external mapping change refuses Save without overwriting external data or the dirty editor', await h.evaluate(
		`document.querySelector('[data-mapping="field-name"]').value==='lifecycle_draft' &&
		document.querySelector('[data-mapping="jira-field-tag"]').value==='customfield_42'`,
	));
	await h.evaluate(`(async()=>{${plugin}.settings.fieldMapping=window.__lifecycleBase.mapping;await ${plugin}.saveSettings();return null})()`);
	const registry = { schemaVersion: 1, properties: { 'note.lifecycle_draft': [{ basePath: 'external.base', viewId: 'external' }] } };
	await h.evaluate(`(async()=>{${plugin}.settings.localStageProperties=${JSON.stringify(registry)};await ${plugin}.saveSettings();return null})()`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0 &&
		!document.querySelector('[data-mapping="save"]').disabled`);
	assert.deepEqual((await h.readSettings()).localStageProperties, registry);
	assert(!(await h.readSettings()).fieldMapping.fieldMappingsStrings.lifecycle_draft);
	h.check('an external ownership reservation blocks mapping Save but retains the draft and registry', true);
	await h.evaluate(`(async()=>{
		${plugin}.settings.localStageProperties=window.__lifecycleBase.registry;await ${plugin}.saveSettings();
		window.__lifecycleOriginalSave=${plugin}.saveSettings;
		${plugin}.saveSettings=function(update){
			return window.__lifecycleOriginalSave.call(this,typeof update==='function'?settings=>{
				settings.localStageProperties=${JSON.stringify(registry)};return update(settings);
			}:update);
		};return null;
	})()`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0 &&
		!document.querySelector('[data-mapping="save"]').disabled`);
	h.check('ownership is revalidated inside the actual serialized settings callback', await h.evaluate(
		`!!${plugin}.settings.localStageProperties.properties['note.lifecycle_draft'] &&
		!${plugin}.settings.fieldMapping.fieldMappingsStrings.lifecycle_draft &&
		document.querySelector('[data-mapping="field-name"]').value==='lifecycle_draft'`,
	));
	await h.evaluate(`(async()=>{
		${plugin}.saveSettings=window.__lifecycleOriginalSave;
		${plugin}.settings.localStageProperties=window.__lifecycleBase.registry;await ${plugin}.saveSettings();
		${plugin}.saveSettings=function(update){
			return window.__lifecycleOriginalSave.call(this,typeof update==='function'?settings=>{
				settings.fieldMapping={...settings.fieldMapping,
					fieldMappingsStrings:{...settings.fieldMapping.fieldMappingsStrings,
						external_inside:{fromJira:'issue.key',toJira:'value',jiraFieldName:'key'}}};
				return update(settings);
			}:update);
		};return null;
	})()`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0 &&
		!document.querySelector('[data-mapping="save"]').disabled`);
	h.check('mapping snapshot is revalidated inside the actual serialized settings callback', await h.evaluate(
		`!!${plugin}.settings.fieldMapping.fieldMappingsStrings.external_inside &&
		!${plugin}.settings.fieldMapping.fieldMappingsStrings.lifecycle_draft &&
		document.querySelector('[data-mapping="jira-field-tag"]').value==='customfield_42'`,
	));
	await h.waitFor(`!document.querySelector('.notice')`, 10000);
	for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');null`);
		await h.evaluate(`document.querySelector('.mapping-authoring-problem').scrollIntoView({block:'center'});null`);
		await shot(`mapping-conflict-${locale}-${theme}-${width}`);
	}
	await h.evaluate(`(async()=>{
		${plugin}.saveSettings=window.__lifecycleOriginalSave;delete window.__lifecycleOriginalSave;
		${plugin}.settings.fieldMapping=window.__lifecycleBase.mapping;
		${plugin}.settings.localStageProperties=window.__lifecycleBase.registry;await ${plugin}.saveSettings();return null;
	})()`);
	await discard();
	assert.equal(await readFile(dataPath, 'utf8'), baseline);

	// Escape, dismissing the confirmation itself, physical backdrop and both decisions.
	for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');null`);
		await open();
		await change('field-name', 'lifecycle_draft');
		await change('jira-field-tag', 'customfield_42');
		await h.evaluate(`document.querySelector('[data-mapping="field-name"]').focus();null`);
		await key('Escape', 'Escape', 27);
		await h.waitFor(`!!document.querySelector('.jira-confirm-modal')`);
		await shot(`mapping-dirty-escape-${locale}-${theme}-${width}`);
		await key('Escape', 'Escape', 27);
		await h.waitFor(`!document.querySelector('.jira-confirm-modal')`);
		assert(await h.evaluate(`!!document.querySelector('.jira-mapping-authoring')`));
		const point = await h.evaluate(`(()=>{
			const modal=document.querySelector('.jira-mapping-authoring'),bg=modal.closest('.modal-container').querySelector('.modal-bg');
			const r=bg.getBoundingClientRect();
			for(const point of [{x:r.left+4,y:r.top+r.height/2},{x:r.right-4,y:r.top+r.height/2}])
				if(bg.contains(document.elementFromPoint(point.x,point.y)))return point;
			throw new Error('Native backdrop has no exposed hit target');
		})()`);
		for (const type of ['mousePressed', 'mouseReleased']) await h.client.send('Input.dispatchMouseEvent', {
			type, ...point, button: 'left', clickCount: 1,
		});
		await confirm(false);
		assert(await h.evaluate(`document.querySelector('[data-mapping="field-name"]').value==='lifecycle_draft' &&
			document.querySelector('[data-mapping="jira-field-tag"]').value==='customfield_42'`));
		await discard();
		assert.equal(await readFile(dataPath, 'utf8'), baseline);
		h.check(`dirty Escape/backdrop Continue/Discard preserve data ${locale}/${theme}/${width}`, true);
	}
	await h.client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
	await h.waitFor(`!document.querySelector('.notice')`);

	// Hold a genuine guest result at delivery, not a mocked successful preview.
	await h.evaluate(`(()=>{
		window.__lifecyclePost=Worker.prototype.postMessage;window.__lifecycleTerminate=Worker.prototype.terminate;
		window.__lifecycleTerminated=0;
		Worker.prototype.terminate=function(){if(this===window.__lifecycleHeld?.worker)window.__lifecycleTerminated++;
			return window.__lifecycleTerminate.call(this)};
		Worker.prototype.postMessage=function(data,...rest){
			if(data?.type==='run' && data.request.direction==='fromJira' &&
				data.request.input.issue?.fields?.summary==='LATE_PREVIEW_SENTINEL'){
				const handler=this.onmessage,worker=this;
				this.onmessage=event=>{
					if(event.data?.type==='result')window.__lifecycleHeld={worker,handler,event};
					else handler(event);
				};
			}
			return window.__lifecyclePost.call(this,data,...rest);
		};return null;
	})()`);
	await open();
	await change('field-name', 'unsaved_late_preview');
	await change('issue-mode', 'json', 'change');
	await change('issue-json', '{"key":"LOCAL-1","fields":{"summary":"LATE_PREVIEW_SENTINEL"}}');
	await h.waitFor(`!!window.__lifecycleHeld`);
	assert(await h.evaluate(`window.__lifecycleHeld.event.data.status==='success'`));
	await h.evaluate(`(async()=>{
		window.__lifecycleOldPlugin=${plugin};
		window.__lifecycleOldResult=document.querySelector('[data-mapping="result"]');
		if(window.__lifecycleTerminated!==0)throw new Error('Held worker was not live at unload');
		await app.plugins.disablePluginAndSave('jira-sync');
		if(window.__lifecycleTerminated===0)throw new Error('Unload did not terminate the held worker');
		window.__lifecycleObserver=new MutationObserver(records=>window.__lifecycleMutations+=records.length);
		window.__lifecycleMutations=0;window.__lifecycleObserver.observe(document.body,{childList:true,subtree:true});
		window.__lifecycleObserver.observe(window.__lifecycleOldResult,{childList:true,subtree:true,characterData:true});
		window.__lifecycleHeld.handler(window.__lifecycleHeld.event);
		await Promise.resolve();window.__lifecycleObserver.disconnect();return null;
	})()`);
	h.check('forced unload terminates a real guest and ignores its late delivered result without reopening UI', await h.evaluate(
		`window.__lifecycleTerminated>0 && window.__lifecycleMutations===0 &&
		!document.querySelector('.jira-mapping-authoring,.jira-confirm-modal')`,
	));
	assert.equal(await readFile(dataPath, 'utf8'), baseline);
	await h.evaluate(`(async()=>{
		Worker.prototype.postMessage=window.__lifecyclePost;Worker.prototype.terminate=window.__lifecycleTerminate;
		await app.plugins.enablePluginAndSave('jira-sync');return null;
	})()`);

	// Real save queue is blocked before its callback/physical saveData dispatch.
	await open();
	await change('field-name', 'unsaved_queued');
	await h.evaluate(`(()=>{
		const p=${plugin};window.__lifecycleQueuedPlugin=p;
		window.__lifecycleSaveData=p.saveData;window.__lifecycleDataWrites=0;
		p.saveData=function(...args){window.__lifecycleDataWrites++;return window.__lifecycleSaveData.apply(this,args)};
		const gate=new Promise(resolve=>window.__lifecycleReleaseSave=resolve);
		p.settingsSaveChain=p.settingsSaveChain.then(()=>gate);
		window.__lifecycleQueued=false;const original=p.saveSettings;
		p.saveSettings=function(update){if(update)window.__lifecycleQueued=true;return original.call(this,update)};
		return null;
	})()`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`window.__lifecycleQueued`);
	await h.evaluate(`(async()=>{
		await app.plugins.disablePluginAndSave('jira-sync');
		window.__lifecycleReleaseSave();await window.__lifecycleQueuedPlugin.settingsSaveChain;return null;
	})()`);
	h.check('unload cancels queued Save before physical write and suppresses late success UI', await h.evaluate(
		`window.__lifecycleDataWrites===0 && !document.querySelector('.jira-mapping-authoring,.jira-confirm-modal,.notice')`,
	));
	assert.equal(await readFile(dataPath, 'utf8'), baseline);
	await h.evaluate(`app.plugins.enablePluginAndSave('jira-sync').then(()=>null)`);

	// A dispatched real HTTP response may arrive after unload; publication is forbidden.
	await h.seedJiraFixture('/jira-a', 'LATE-1');
	await open();
	await change('field-name', 'unsaved_late_sample');
	await h.evaluate(`(()=>{
		const tab=Object.values(app.setting.pluginTabs).find(tab=>tab.id==='jira-sync');
		const controller=tab.sampleController,original=controller.readSample;
		window.__lifecycleSamples=controller;
		controller.readSample=function(...args){const result=original.apply(this,args);window.__lifecycleSampleDone=result;return result};
		return null;
	})()`);
	await change('issue-key', 'LATE-1');
	await h.waitFor(`!!window.__lifecycleSampleDone && window.__lifecycleSamples.state.status==='loading'`);
	assert((await h.ledger()).some(entry => entry.issueKey === 'LATE-1' && entry.method === 'GET'),
		'The sample GET must actually be dispatched before unloading');
	await h.evaluate(`(async()=>{
		if(window.__lifecycleSamples.state.status!=='loading')throw new Error('Sample GET settled before unload');
		await app.plugins.disablePluginAndSave('jira-sync');
		await window.__lifecycleSampleDone;return null;
	})()`);
	h.check('a late real sample response after plugin unload cannot publish a ready sample or reopen the editor', await h.evaluate(
		`window.__lifecycleSamples.currentIssue===null && window.__lifecycleSamples.state.status==='empty' &&
		!document.querySelector('.jira-mapping-authoring,.jira-confirm-modal')`,
	));
	assert.equal(await readFile(dataPath, 'utf8'), baseline);
	assert.deepEqual(await notes(), notesBefore);
	const ledger = (await h.ledger()).slice(offset);
	assert(ledger.some(entry => entry.issueKey === 'LATE-1' && entry.method === 'GET'));
	assert(ledger.every(entry => ['GET', 'HEAD'].includes(entry.method)));
	await h.evaluate(`app.plugins.enablePluginAndSave('jira-sync').then(()=>null)`);
	await h.evaluate(`(()=>{for(const key of Object.keys(window))if(key.startsWith('__lifecycle'))delete window[key];return null})()`);
	h.check('lifecycle matrix leaves plugin data and all notes/Bases unchanged, with read-only fixture network only', true);
	await writeFile(join(root, 'mapping-lifecycle-limitations.json'), JSON.stringify({
		mobileBack: 'unverified: no physical mobile target',
		saveBoundary: 'queued callback cancelled before saveData dispatch; already-dispatched filesystem writes are not rollbackable',
	}, null, 2));
}
