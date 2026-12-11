import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH);
	const locale = process.env.E2E_LOCALE ?? 'en';
	const plugin = `app.plugins.plugins['jira-sync']`;
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`typeof app!=='undefined' && app.workspace.layoutReady && !!${plugin}`);
	let deep = { INSPECTOR_NEEDLE_key: 'INSPECTOR_NEEDLE' };
	for (let i = 0; i < 10; i++) deep = { [`level_${i}`]: deep };
	const fixture = {
		rows: Array.from({ length: 1650 }, (_, index) => ({ index, enabled: index % 2 === 0, missing: null, text: 'Fictional JSON sample. '.repeat(24) })),
		deep, tail: 'INSPECTOR_NEEDLE tail',
	};
	await h.seedJiraFixture('/jira-a', 'JSON-1');
	await h.patchJiraFixture('/jira-a', 'JSON-1', { jsonScale: fixture });
	const change = (selector, value) => h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
	const key = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers });
	};
	const shot = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	await h.evaluate(`(()=>{
		app.setting.open();app.setting.openTabById('jira-sync');
		for(const selector of ['.jira-raw-issue-container','.jira-field-mappings']){
			const header=document.querySelector(selector).closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
			if(header.getAttribute('aria-expanded')==='false')header.click();
		}return null;
	})()`);
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null})()`);
	const settingsBefore = await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	const noteSnapshot = async () => {
		const paths = await h.evaluate(`app.vault.getFiles().map(file=>file.path).sort()`);
		const hashes = {};
		for (const path of paths) hashes[path] = createHash('sha256').update(await readFile(join(vaultPath, path))).digest('hex');
		return JSON.stringify(hashes);
	};
	const notesBefore = await noteSnapshot();
	await h.evaluate(`(()=>{
		const container=document.querySelector('.jira-raw-issue-container').closest('.jira-collapsible-section');
		const input=container.querySelector('input[placeholder="PROJ-123"]');
		input.value='JSON-1';input.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
	const raw = '.jira-collapsible-section .jira-raw-issue-container .jira-json-inspector';
	await h.waitFor(`!!document.querySelector('${raw}:not([hidden]) .jira-json-key')`, 30000);
	await h.evaluate(`(()=>{
		window.__jsonClipboard=[];
		window.__jsonClipboardDescriptor=Object.getOwnPropertyDescriptor(navigator.clipboard,'writeText');
		window.__jsonClipboardWrite=navigator.clipboard.writeText.bind(navigator.clipboard);
		Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{
			await window.__jsonClipboardWrite(text);window.__jsonClipboard.push(text);
		}});
		return null;
	})()`);
	try {
		await h.click(`${raw} [data-json="copy"]`);
		await h.waitFor(`window.__jsonClipboard.length===1`);
		const full = await h.evaluate(`window.__jsonClipboard[0]`);
		assert.ok(Buffer.byteLength(full) >= 1024 * 1024, 'actual pretty JSON fixture is at least 1 MiB');
		assert.deepEqual(JSON.parse(full).fields.jsonScale, fixture);
		assert.equal(full, JSON.stringify(JSON.parse(full), null, 2));
		h.check('Fetch inspector copies the complete canonical 1 MiB/depth-10 sample', true);
		h.check('the real isolated Xvfb clipboard contains the full JSON', await h.evaluate(`window.require('electron').clipboard.readText()===window.__jsonClipboard[0]`));
		const ledgerBefore = (await h.ledger()).length;
		const clickGutter = async () => {
			await h.evaluate(`(()=>{
				const scroller=document.querySelector('${raw} .cm-scroller');
				scroller.scrollTop=0;scroller.scrollLeft=0;scroller.scrollIntoView({block:'center',inline:'nearest'});return null;
			})()`);
			await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
			const point = await h.evaluate(`(()=>{
				for(const marker of document.querySelectorAll('${raw} .cm-foldGutter [title]')){
					const box=marker.getBoundingClientRect(),x=box.left+box.width/2,y=box.top+box.height/2;
					if(box.width<=0 || box.height<=0 || getComputedStyle(marker).visibility==='hidden')continue;
					const hit=document.elementFromPoint(x,y);
					if(hit===marker || marker.contains(hit))return {x,y};
				}throw new Error('No visible native fold marker');
			})()`);
			await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
			await h.client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
			await h.client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
		};
		await clickGutter();
		await h.waitFor(`!!document.querySelector('${raw} .cm-foldPlaceholder')`);
		await clickGutter();
		await h.waitFor(`!document.querySelector('${raw} .cm-foldPlaceholder')`);
		h.check('native gutter folds and unfolds an individual JSON branch', true);
		await h.click(`${raw} [data-json="fold"]`);
		await h.waitFor(`!!document.querySelector('${raw} .cm-foldPlaceholder')`);
		await h.click(`${raw} [data-json="copy"]`);
		await h.waitFor(`window.__jsonClipboard.length===2`);
		h.check('folded content is preserved in full copy', await h.evaluate(`window.__jsonClipboard[0]===window.__jsonClipboard[1]`));
		await h.waitFor(`!document.querySelector('.notice')`);
		await shot(`inspector-folded-${locale}-raw`);
		await h.click(`${raw} .cm-content`);
		await key('f', 'KeyF', 70, 2);
		await h.waitFor(`!!document.querySelector('${raw} [data-json="query"]')`);
		await h.evaluate(`(()=>{
			const input=document.querySelector('${raw} [data-json="query"]');
			input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();return null;
		})()`);
		for (const [index, text] of [...'INSPECTOR'].entries()) {
			await h.client.send('Input.insertText', { text });
			assert.deepEqual(await h.evaluate(`(()=>{
				const input=document.querySelector('${raw} [data-json="query"]');
				return {value:input.value,start:input.selectionStart,end:input.selectionEnd,focused:document.activeElement===input};
			})()`), { value: 'INSPECTOR'.slice(0, index + 1), start: index + 1, end: index + 1, focused: true });
		}
		h.check('literal Find preserves the input caret on every typed character', true);
		h.check('readonly JSON content permits native text selection', await h.evaluate(`(()=>{
			const content=document.querySelector('${raw} .cm-content');
			return content.contentEditable==='false' && getComputedStyle(content).userSelect==='text' &&
				getComputedStyle(content.querySelector('.cm-line')).userSelect==='text';
		})()`));
		const timing = await h.evaluate(`(async()=>{
			const start=performance.now(),input=document.querySelector('${raw} [data-json="query"]');
			input.value='INSPECTOR_NEEDLE';input.dispatchEvent(new Event('input',{bubbles:true}));
			const dispatchMilliseconds=performance.now()-start;
			await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
			return {milliseconds:performance.now()-start,dispatchMilliseconds};
		})()`);
		await h.waitFor(`document.querySelector('${raw} [data-json="search-status"]').dataset.state==='matches' &&
			!!document.querySelector('${raw} .cm-searchMatch-selected')`);
		h.check('literal Find reveals a full-document match within 1 second', timing.milliseconds <= 1000, timing);
		h.check('Find reveals the folded depth-10 match while leaving unrelated branches folded', await h.evaluate(`document.querySelector('${raw} .cm-searchMatch-selected').textContent==='INSPECTOR_NEEDLE' &&
			!!document.querySelector('${raw} .cm-foldPlaceholder')`));
		await shot(`inspector-found-${locale}-raw`);
		const selection = () => h.evaluate(`(()=>{
			const el=document.querySelector('${raw} .cm-searchMatch-selected');
			return el.closest('.cm-line').innerHTML;
		})()`);
		const first = await selection();
		await h.click(`${raw} [data-json="next"]`);
		await h.waitFor(`document.querySelector('${raw} .cm-searchMatch-selected')?.closest('.cm-line').innerHTML!==${JSON.stringify(first)} &&
			!!document.querySelector('${raw} .cm-searchMatch-selected')`);
		const next = await selection();
		await h.click(`${raw} [data-json="previous"]`);
		await h.waitFor(`document.querySelector('${raw} .cm-searchMatch-selected')?.closest('.cm-line').innerHTML===${JSON.stringify(first)}`);
		h.check('next and previous traverse distinct matches', next !== first && await selection() === first);
		await change(`${raw} [data-json="query"]`, 'ABSENT_INSPECTOR_QUERY');
		h.check('no-match state is explicit', await h.evaluate(`document.querySelector('${raw} [data-json="search-status"]').dataset.state==='no-match'`));
		await shot(`inspector-no-match-${locale}-raw`);
		await h.click(`${raw} [data-json="clear"]`);
		h.check('cleared search differs from no matches', await h.evaluate(`document.querySelector('${raw} [data-json="search-status"]').dataset.state==='empty'`));
		await shot(`inspector-empty-${locale}-raw`);
		await change(`${raw} [data-json="query"]`, 'INSPECTOR_NEEDLE');
		await h.click(`${raw} [data-json="copy"]`);
		await h.waitFor(`window.__jsonClipboard.length===3`);
		h.check('search never filters or changes copied JSON', await h.evaluate(`window.__jsonClipboard[2]===window.__jsonClipboard[0]`));
		await h.click(`${raw} [data-json="unfold"]`);
		await h.waitFor(`!document.querySelector('${raw} .cm-foldPlaceholder')`);
		h.check('standalone document has its own bounded vertical scroll', await h.evaluate(`(()=>{
			const el=document.querySelector('${raw} .cm-scroller');
			return el.clientHeight>0 && el.clientHeight<=innerHeight*.51 && el.scrollHeight>el.clientHeight;
		})()`));
		await h.click('[data-mapping="open"]');
		await h.waitFor(`!!document.querySelector('.jira-mapping-authoring')`);
		const modal = '.jira-mapping-authoring .jira-json-inspector';
		await h.evaluate(`(()=>{document.querySelector('.jira-mapping-authoring .jira-raw-issue-container').closest('details').open=true;return null})()`);
		await h.click(`${modal} [data-json="copy"]`);
		await h.waitFor(`window.__jsonClipboard.length===4`);
		h.check('authoring uses the same complete shared sample and inspector', await h.evaluate(`window.__jsonClipboard[3]===window.__jsonClipboard[0]`));
		await h.click(`${modal} [data-json="find"]`);
		await change(`${modal} [data-json="query"]`, 'INSPECTOR_NEEDLE');
		await h.waitFor(`!document.querySelector('.notice')`);
		const layouts = [];
		for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
			await h.evaluate(`(()=>{
				document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
				const inspector=document.querySelector('${modal}');
				inspector.querySelector('.cm-scroller').scrollTop=0;
				inspector.scrollIntoView({block:'start'});return null;
			})()`);
			await shot(`inspector-${locale}-${theme}-${width}`);
			layouts.push(await h.evaluate(`(()=>{
				const root=document.querySelector('${modal}');
				const describe=el=>{const style=getComputedStyle(el);return {tag:el.tagName,classes:el.className,text:el.textContent,
					width:style.width,minWidth:style.minWidth,flex:style.flex,display:style.display,flexDirection:style.flexDirection}};
				return {theme:'${theme}',width:${width},controls:[...root.querySelectorAll('.setting-item-control,button')].map(describe)};
			})()`));
			h.check(`inspector controls fit the actual modal ${locale}/${theme}/${width}`, await h.evaluate(`(()=>{
				const modal=document.querySelector('.jira-mapping-authoring'),box=modal.getBoundingClientRect();
				const controls=document.querySelector('${modal}');
				return [...controls.querySelectorAll('button,input')].every(el=>{
					const r=el.getBoundingClientRect();return r.left>=box.left && r.right<=box.right+1;
				}) && !!controls.querySelector('.jira-json-key') && !!controls.querySelector('.jira-json-literal');
			})()`));
		}
		await writeFile(join(root, 'inspector-layout.json'), JSON.stringify(layouts, null, 2));
		await h.click(`${modal} [data-json="next"]`);
		await h.waitFor(`!!document.querySelector('${modal} .cm-searchMatch-selected')`);
		await shot(`inspector-found-${locale}-narrow`);
		h.check('a selected match is visible inside the narrow horizontal scroll region', await h.evaluate(`(()=>{
			const match=document.querySelector('${modal} .cm-searchMatch-selected').getBoundingClientRect();
			const box=document.querySelector('${modal} .cm-scroller').getBoundingClientRect();
			return match.left>=box.left && match.right<=box.right+1 && match.top>=box.top && match.bottom<=box.bottom;
		})()`));
		await h.click(`${modal} [data-json="query"]`);
		await key('Escape', 'Escape', 27);
		h.check('Escape closes local Find without closing the mapping editor', await h.evaluate(`!!document.querySelector('.jira-mapping-authoring') && !document.querySelector('${modal} .jira-json-search')`));
		await h.evaluate(`(()=>{document.querySelector('[data-mapping="field-name"]').focus();return null})()`);
		await key('f', 'KeyF', 70, 2);
		h.check('Find outside the inspector does not open its local search', await h.evaluate(`!document.querySelector('${modal} .jira-json-search')`));
		h.check('inspection performs no additional Jira requests', (await h.ledger()).length === ledgerBefore);
		await h.client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.click(`${modal} [data-json="find"]`);
		await change(`${modal} [data-json="query"]`, 'INSPECTOR_NEEDLE');
		await h.evaluate(`(()=>{
			window.__inlineJson=document.querySelector('${modal}');
			window.__inlineJsonWidth=window.__inlineJson.getBoundingClientRect().width;
			return null;
		})()`);
		await h.click(`${modal} [data-json="expand"]`);
		await h.waitFor(`!!document.querySelector('.jira-json-expanded .cm-editor')`);
		const expanded = '.jira-json-expanded .jira-json-inspector';
		h.check('expanded JSON reuses the same view at more than 1.5 times the inline width', await h.evaluate(
			`document.querySelector('${expanded}')===window.__inlineJson &&
			document.querySelector('${expanded}').getBoundingClientRect().width>window.__inlineJsonWidth*1.5 &&
			document.querySelector('${expanded} [data-json="query"]').value==='INSPECTOR_NEEDLE'`,
		));
		h.check('Find and Copy use labelled native icons without text', await h.evaluate(`['find','copy'].every(action=>{
			const el=document.querySelector('${expanded} [data-json="'+action+'"]');
			return el.querySelector('svg') && el.getAttribute('aria-label') && !el.textContent.trim() && el.tabIndex===0;
		})`));
		for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
			await h.evaluate(`(()=>{
				document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
				return null;
			})()`);
			await shot(`inspector-expanded-${locale}-${theme}-${width}`);
			h.check(`expanded JSON scroll and controls fit ${locale}/${theme}/${width}`, await h.evaluate(`(()=>{
				const root=document.querySelector('.jira-json-expanded'),box=root.getBoundingClientRect();
				const scroll=root.querySelector('.cm-scroller').getBoundingClientRect();
				return scroll.width>200 && scroll.height>350 && box.left>=0 && box.right<=innerWidth+1 &&
					[...root.querySelectorAll('[data-json]')].filter(el=>el.offsetWidth).every(el=>{
						const r=el.getBoundingClientRect();return r.left>=box.left && r.right<=box.right+1;
					});
			})()`));
		}
		await h.click(`${expanded} [data-json="copy"]`);
		await h.waitFor(`window.__jsonClipboard.length===5`);
		h.check('expanded copy still contains the complete 1 MiB sample', await h.evaluate(`window.__jsonClipboard[4]===window.__jsonClipboard[0]`));
		await h.click(`${expanded} [data-json="query"]`);
		await key('Escape', 'Escape', 27);
		h.check('expanded Find consumes Escape without closing either modal', await h.evaluate(
			`!!document.querySelector('.jira-json-expanded') && !!document.querySelector('.jira-mapping-authoring') &&
			!document.querySelector('${expanded} [data-json="query"]')`,
		));
		await key('Escape', 'Escape', 27);
		await h.waitFor(`!document.querySelector('.jira-json-expanded')`);
		h.check('Escape restores the same inline view and keeps the mapping draft open', await h.evaluate(
			`document.querySelector('${modal}')===window.__inlineJson && !!document.querySelector('[data-mapping="save"]')`,
		));
		await h.click(`${modal} [data-json="expand"]`);
		await h.click(`${expanded} [data-json="expand"]`);
		h.check('restore icon returns to the inline JSON view', await h.evaluate(`!document.querySelector('.jira-json-expanded') &&
			document.querySelector('${modal}')===window.__inlineJson`));
		await h.click(`${modal} [data-json="expand"]`);
		await h.click('.jira-json-expanded [data-json="close-expanded"]');
		await h.waitFor(`!document.querySelector('.jira-json-expanded')`);
		h.check('expanded footer returns to the editor without another Jira request', (await h.ledger()).length === ledgerBefore);
		await h.evaluate(`(()=>{delete window.__inlineJson;delete window.__inlineJsonWidth;return null})()`);
		h.check('inspection does not save settings or mappings', await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8') === settingsBefore);
		h.check('inspection does not create/delete/change vault notes or Bases', await noteSnapshot() === notesBefore);
		await writeFile(join(root, 'inspector-timing.json'), JSON.stringify({ bytes: Buffer.byteLength(full), searchMilliseconds: timing.milliseconds, dispatchMilliseconds: timing.dispatchMilliseconds, sha256: createHash('sha256').update(full).digest('hex') }, null, 2));
		h.check('standalone legacy test section is absent', await h.evaluate(`!document.querySelector('.jira-test-mappings-container') &&
			![...document.querySelectorAll('.jira-collapsible-header')].some(el=>/Test field mapping|Тестирование маппинга/i.test(el.textContent))`));
		// In-memory fixture-only API change: exercise the shared v3 GET without touching a working account.
		await h.evaluate(`(()=>{${plugin}.settings.connections[0].apiVersion='3';return null})()`);
		await change('[data-mapping="issue-key"]', 'MISSING-404');
		await h.waitFor(`document.querySelector('[data-mapping="source"]').textContent.includes('HTTP 404')`);
		h.check('v3 authoring displays missing issue OR permission, not an inspector failure', await h.evaluate(
			`document.querySelector('[data-mapping="source"]').textContent.includes(${JSON.stringify(locale === 'ru' ? 'нет прав' : 'no permission')})`,
		));
		for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
			await h.evaluate(`(()=>{
				document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
				document.querySelector('[data-mapping="source"]').closest('details').open=true;
				document.querySelector('[data-mapping="source"]').scrollIntoView({block:'center'});return null;
			})()`);
			await shot(`sample-404-${locale}-${theme}-${width}`);
		}
		await change('[data-mapping="issue-key"]', 'JSON-1');
		await h.waitFor(`document.querySelector('[data-mapping="source"]').textContent.includes('JSON-1') &&
			!!document.querySelector('${modal}:not([hidden]) .jira-json-key')`);
		h.check('v3 sample recovers normally after a missing issue', true);
		await h.click('[data-mapping="close"]');
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
		await h.client.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{
			const container=document.querySelector('.jira-raw-issue-container').closest('.jira-collapsible-section');
			const input=container.querySelector('input[placeholder="PROJ-123"]');
			input.value='MISSING-404';input.dispatchEvent(new Event('input',{bubbles:true}));return null;
		})()`);
		await h.waitFor(`[...document.querySelectorAll('.notice')].some(el=>el.textContent.includes('HTTP 404'))`);
		h.check('raw view displays the same v3 HTTP failure and hides stale JSON', await h.evaluate(
			`document.querySelector('${raw}').hidden && [...document.querySelectorAll('.notice')].some(el=>el.textContent.includes(${JSON.stringify(locale === 'ru' ? 'нет прав' : 'no permission')}))`,
		));
		await shot(`sample-404-${locale}-raw-800`);
		h.check('failed and recovered samples do not save settings or mutate notes',
			await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8') === settingsBefore &&
			await noteSnapshot() === notesBefore);
	} finally {
		await h.evaluate(`(()=>{
			if(window.__jsonClipboardDescriptor)Object.defineProperty(navigator.clipboard,'writeText',window.__jsonClipboardDescriptor);
			else delete navigator.clipboard.writeText;
			delete window.__jsonClipboardDescriptor;delete window.__jsonClipboardWrite;delete window.__jsonClipboard;return null;
		})()`);
	}
}
