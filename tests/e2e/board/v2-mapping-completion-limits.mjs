import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH), locale = process.env.E2E_LOCALE ?? 'en';
	const plugin = `app.plugins.plugins['jira-sync']`;
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`app.workspace.layoutReady && !!${plugin}`);
	const key = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key, code, windowsVirtualKeyCode, modifiers,
			...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {}),
		});
	};
	const change = (name, value, event = 'input') => h.evaluate(`(()=>{
		const el=document.querySelector('[data-mapping="${name}"]');
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('${event}',{bubbles:true}));return null;
	})()`);
	const source = async (text, direction = 'expression') => {
		if (await h.evaluate(`!!document.querySelector('.cm-tooltip-autocomplete')`)) await key('Escape', 'Escape', 27);
		await h.click(`[data-mapping="${direction}"] .cm-content`);
		await key('a', 'KeyA', 65, 2);
		await h.client.send('Input.insertText', { text });
	};
	const hint = direction => `[data-mapping="completion-limits"][data-direction="${direction}"]`;
	const ready = direction => h.waitFor(`document.querySelector('[data-mapping="${direction}"]').dataset.status==='success'`, 12000);
	const request = async (direction = 'expression') => {
		await h.click(`[data-mapping="${direction}"] .cm-content`);
		await key('End', 'End', 35);
		await key(' ', 'Space', 32, 2);
	};
	const captureHint = async (direction, name) => {
		await h.evaluate(`document.querySelector('${hint(direction)}').scrollIntoView({block:'center'});null`);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		assert(await h.evaluate(`(()=>{
			const el=document.querySelector('${hint(direction)}'),r=el.getBoundingClientRect();
			return !el.hidden && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
				el.scrollWidth<=el.clientWidth+1;
		})()`), 'source-specific hint remains visible and wrapped');
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `completion-limits-${locale}-${name}.png`), Buffer.from(data, 'base64'));
	};
	const notes = async () => {
		const paths = await h.evaluate(`app.vault.getFiles().map(file=>file.path).sort()`);
		return Object.fromEntries(await Promise.all(paths.map(async path => [
			path, createHash('sha256').update(await readFile(join(vaultPath, path))).digest('hex'),
		])));
	};
	await h.evaluate(`(()=>{
		app.setting.open();app.setting.openTabById('jira-sync');
		const section=document.querySelector('.jira-field-mappings').closest('.jira-collapsible-section');
		const header=section.querySelector('.jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();return null;
	})()`);
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null})()`);
	const before = await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	const notesBefore = await notes(), offset = (await h.ledger()).length;
	await h.evaluate(`(()=>{
		window.__completionPost=Worker.prototype.postMessage;window.__completionRuns=0;
		Worker.prototype.postMessage=function(data,...rest){
			if(data?.type==='run')window.__completionRuns++;return window.__completionPost.call(this,data,...rest);
		};return null;
	})()`);
	try {
		await h.click('[data-mapping="open"]');
		await h.waitFor(`!!document.querySelector('[data-mapping="to-expression"] .cm-content')`);
		await change('issue-mode', 'json', 'change');
		let deep = { leaf: 'MANUAL_T062_VALUE' };
		for (let i=0;i<38;i++) deep = { child: deep };
		const issue = { key: 'LOCAL-1', fields: { summary: 'T062 sample', deep } };
		const deepIssuePath = 'issue.fields.deep' + '.child'.repeat(38) + '.leaf';
		await change('issue-json', JSON.stringify(issue));
		await source('issue.fields.summary');
		await ready('result');
		await request();
		await h.waitFor(`!document.querySelector('${hint('fromJira')}').hidden`);
		assert((await h.evaluate(`document.querySelector('${hint('fromJira')}').textContent`)).includes('issue'));
		assert(await h.evaluate(`(()=>{
			const editor=document.querySelector('[data-mapping="expression"] .cm-content');
			return editor.getAttribute('aria-describedby')===document.querySelector('${hint('fromJira')}').id;
		})()`), 'advisory is linked to the editor');
		const runs = await h.evaluate('window.__completionRuns');
		await request();
		await h.evaluate(`new Promise(resolve=>{let frames=0;const step=()=>++frames>=35?resolve(null):requestAnimationFrame(step);step()})`);
		assert.equal(await h.evaluate('window.__completionRuns'), runs, 'requesting suggestions/hint does not schedule guest execution');
		assert.equal((await h.ledger()).length, offset, 'requesting suggestions/hint does not fetch');
		h.check('depth advisory names issue, is accessible and completion requests do not execute or fetch', true);
		await source(deepIssuePath);
		await ready('result');
		assert((await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent`)).includes('MANUAL_T062_VALUE'));
		h.check('a manually entered path beyond completion depth still runs in the isolated preview', true);
		for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
			await h.evaluate(`(()=>{
				document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
				document.querySelector('${hint('fromJira')}').scrollIntoView({block:'center'});return null;
			})()`);
			await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
			await h.waitFor(`!document.querySelector('.tooltip')`);
			await h.waitFor(`document.querySelector('.jira-mapping-authoring').getAnimations({subtree:true})
				.every(animation=>animation.playState!=='running')`);
			assert(await h.evaluate(`(()=>{
				const hint=document.querySelector('${hint('fromJira')}'),r=hint.getBoundingClientRect();
				return !hint.hidden && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
					hint.scrollWidth<=hint.clientWidth+1;
			})()`), 'advisory wraps without clipping');
			const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(root, `completion-limits-${locale}-${theme}-${width}.png`), Buffer.from(data, 'base64'));
			h.check(`source-aware advisory fits the actual editor ${locale}/${theme}/${width}`, true);
		}
		await change('data-source', JSON.stringify(Object.fromEntries(Array.from({ length: 50001 }, (_, i) => [`k${i}`, i]))));
		await ready('result');
		await request();
		await h.waitFor(`document.querySelector('${hint('fromJira')}').textContent.includes('issue, data_source')`);
		await captureHint('fromJira', 'issue-and-data-source');
		await source('value', 'to-expression');
		await ready('to-result');
		await request('to-expression');
		await h.waitFor(`!document.querySelector('${hint('toJira')}').hidden`);
		assert((await h.evaluate(`document.querySelector('${hint('toJira')}').textContent`)).includes('data_source'));
		assert(!(await h.evaluate(`document.querySelector('${hint('toJira')}').textContent`)).includes('issue'));
		await captureHint('toJira', 'to-data-source');
		h.check('wide input names data_source in both directions without attributing issue to To Jira', true);
		await change('data-source', '{}');
		assert(await h.evaluate(`document.querySelector('${hint('toJira')}').hidden &&
			document.querySelector('${hint('toJira')}').textContent===''`), 'input changes clear obsolete advisory immediately');
		await change('value', JSON.stringify(deep));
		const valuePath = 'value' + '.child'.repeat(38) + '.leaf';
		await source(valuePath, 'to-expression');
		await ready('to-result');
		await request('to-expression');
		await h.waitFor(`!document.querySelector('${hint('toJira')}').hidden`);
		assert((await h.evaluate(`document.querySelector('${hint('toJira')}').textContent`)).includes('value'));
		assert((await h.evaluate(`document.querySelector('[data-mapping="to-result"]').textContent`)).includes('MANUAL_T062_VALUE'));
		await captureHint('toJira', 'to-value');
		await change('value', '"small"');
		await source('value', 'to-expression');
		await ready('to-result');
		await request('to-expression');
		assert(await h.evaluate(`document.querySelector('${hint('toJira')}').hidden`));
		await change('issue-json', '{"key":"LOCAL-1","fields":{"summary":"small"}}');
		await source('issue.fields.summary');
		await ready('result');
		await request();
		assert(await h.evaluate(`document.querySelector('${hint('fromJira')}').hidden`));
		h.check('To Jira manual deep path remains usable and complete replacement inputs remove both advisories', true);
		await source('1');
		if (await h.evaluate(`!!document.querySelector('.cm-tooltip-autocomplete')`)) await key('Escape', 'Escape', 27);
		await h.click('[data-mapping="close"]');
		await h.waitFor(`!!document.querySelector('.jira-confirm-modal')`);
		await h.click('.jira-confirm-modal button');
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
		assert.equal(await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8'), before);
		assert.deepEqual(await notes(), notesBefore);
		assert.equal((await h.ledger()).length, offset);
		h.check('partial-index disclosure remains ephemeral and preserves notes/settings/network', true);
	} finally {
		await h.evaluate(`(()=>{
			Worker.prototype.postMessage=window.__completionPost;
			delete window.__completionPost;delete window.__completionRuns;return null;
		})()`);
	}
}
