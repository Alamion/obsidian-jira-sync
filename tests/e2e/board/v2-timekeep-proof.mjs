import assert from 'node:assert/strict';
import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

export async function proveHistoryWarning(h, { path, root, toggle, startLabel = 'Start', stopLabel = 'Stop', initialMilliseconds = 60000 }) {
	const read = async () => {
		const text = await h.readVault(path);
		const blocks = [...text.matchAll(/^```timekeep\n([\s\S]*?)^```/gm)];
		return { text, data: JSON.parse(blocks[0][1]), tail: text.slice(blocks[0].index + blocks[0][0].length) };
	};
	await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.disabled===false`);
	const before = await read(), offset = (await h.ledger()).length;
	await h.bounds(root);
	const durationText = (milliseconds) => {
		const hours = Math.floor(milliseconds / 3600000), minutes = Math.floor(milliseconds % 3600000 / 60000), seconds = Math.floor(milliseconds % 60000 / 1000);
		return [...(hours ? [`${hours}h`] : []), ...(minutes ? [`${minutes}m`] : []), ...(seconds || (!hours && !minutes) ? [`${seconds}s`] : [])].join(' ');
	};
	assert.equal(await h.evaluate(`document.querySelector(${JSON.stringify(root + ' .jira-kanban-timekeep-total')}).textContent`), durationText(initialMilliseconds));
	await h.click(toggle);
	await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-label').startsWith(${JSON.stringify(stopLabel)})`);
	const running = await read();
	assert.deepEqual(running.data.entries.slice(0, before.data.entries.length), before.data.entries);
	assert.equal(running.data.entries.length, before.data.entries.length + 1);
	assert.equal(running.data.entries.at(-1).endTime, null);
	await h.click(toggle);
	await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-label').startsWith(${JSON.stringify(startLabel)})`);
	const stopped = await read();
	assert.deepEqual(stopped.data.entries.slice(0, before.data.entries.length), before.data.entries);
	assert.equal(stopped.data.entries.length, before.data.entries.length + 1);
	assert(stopped.data.entries.at(-1).endTime);
	assert.equal(stopped.tail, before.tail);
	assert.equal(stopped.text.slice(0, stopped.text.indexOf('```timekeep')), before.text.slice(0, before.text.indexOf('```timekeep')));
	const milliseconds = Date.parse(stopped.data.entries.at(-1).endTime) - Date.parse(stopped.data.entries.at(-1).startTime) + initialMilliseconds;
	const duration = durationText(milliseconds);
	await h.waitFor(`document.querySelector(${JSON.stringify(root + ' .jira-kanban-timekeep-total')}).textContent===${JSON.stringify(duration)}`);
	await h.saveLayout();
	await h.reload(`app.workspace.layoutReady && !!document.querySelector(${JSON.stringify(toggle)})`);
	await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.disabled===false`);
	assert.equal(await h.readVault(path), stopped.text);
	assert(await h.evaluate(`!!document.querySelector(${JSON.stringify(root + ' [data-action="timekeep-warning"]')})`));
	assert.equal((await h.ledger()).length, offset);
	h.check('warning → Start → Stop → reopen preserves every old entry, other tracker and surrounding Markdown; total excludes reversed history', true);
}

export async function inspectHistoryWarning(h, { vaultPath, root, locale }) {
	const warning = root + ' [data-action="timekeep-warning"]';
	await h.waitFor(`!!document.querySelector(${JSON.stringify(warning)})`);
	await h.evaluate(`(()=>{
		const active=app.workspace.activeLeaf,close=[];
		app.workspace.iterateAllLeaves(leaf=>{if(leaf!==active&&leaf.view.file)close.push(leaf)});
		for(const leaf of close)leaf.detach();return null;
	})()`);
	const before = (await h.ledger()).length;
	const tooltip = '.tooltip.jira-timekeep-history-tooltip';
	for (const theme of ['light', 'dark']) for (const width of [1440, 520]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{
			document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
			app.workspace.leftSplit?.collapse();app.workspace.rightSplit?.collapse();return null;
		})()`);
		await h.bounds(warning);
		await h.waitFor(`(()=>{
			const r=document.querySelector(${JSON.stringify(warning)}).getBoundingClientRect(),previous=window.__timekeepTooltipBounds;
			const stable=previous && previous.x===r.x && previous.y===r.y && previous.width===r.width;
			window.__timekeepTooltipBounds={x:r.x,y:r.y,width:r.width,count:stable?previous.count+1:0};
			return window.__timekeepTooltipBounds.count>=3;
		})()`);
		const { x, y } = await h.bounds(warning);
		const height = await h.evaluate(`document.querySelector(${JSON.stringify(root)}).getBoundingClientRect().height`);
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
		await h.waitFor(`!!document.querySelector('${tooltip}')`).catch(async error => {
			await writeFile(join(dirname(vaultPath), 'tooltip-failure.json'), JSON.stringify(await h.evaluate(`(()=>{
				const button=document.querySelector(${JSON.stringify(warning)}),r=button.getBoundingClientRect();
				return {point:{x:${x},y:${y}},button:button.outerHTML,row:button.closest('.jira-kanban-timekeep-row').outerHTML,
					hit:document.elementFromPoint(${x},${y})?.outerHTML,
					rect:{x:r.x,y:r.y,width:r.width,height:r.height},
					tooltips:[...document.querySelectorAll('.tooltip')].map(el=>el.outerHTML)};
			})()`), null, 2));
			throw error;
		});
		await h.evaluate(`document.querySelector(${JSON.stringify(warning)}).focus()`);
		await h.waitFor(`document.querySelectorAll('${tooltip}').length===1`);
		const explanation = await h.evaluate(`document.querySelector('${tooltip}').textContent`);
		assert(explanation.includes(locale === 'ru' ? 'сумма неполная' : 'total is incomplete'));
		await h.waitFor(`(()=>{
			const matching=[...document.querySelectorAll('.tooltip')].filter(el=>el.textContent===${JSON.stringify(explanation)}&&el.getBoundingClientRect().width>0);
			return matching.length===1 && matching[0].getAnimations({subtree:true}).every(animation=>animation.playState!=='running');
		})()`);
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), `timekeep-warning-${locale}-${theme}-${width}.png`), Buffer.from(data, 'base64'));
		h.check(`one native tooltip without inline text or layout shift ${locale}/${theme}/${width}`, await h.evaluate(`(()=>{
			const button=document.querySelector(${JSON.stringify(warning)}),message=document.querySelector('${tooltip}');
			const r=message.getBoundingClientRect();
			return button.textContent==='1' && !button.hasAttribute('title') && r.width>0 && r.left>=0 && r.right<=innerWidth+1 &&
				!document.querySelector('.jira-kanban-timekeep-explanation,[data-action="timekeep-warning-close"]') &&
				document.querySelector(${JSON.stringify(root)}).getBoundingClientRect().height===${height};
		})()`));
	}
	await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
	await h.evaluate(`document.querySelector(${JSON.stringify(warning)}).blur()`);
	await h.evaluate(`document.querySelector(${JSON.stringify(warning)}).focus()`);
	for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
		type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
		...(type === 'keyDown' ? { text: '\r' } : {}),
	});
	await h.waitFor(`document.querySelectorAll('${tooltip}').length===1`);
	await h.evaluate(`document.querySelector(${JSON.stringify(warning)}).blur()`);
	await h.client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
	try {
		const { x, y } = await h.bounds(warning);
		await h.client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
		await h.client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await h.waitFor(`document.querySelectorAll('${tooltip}').length===1`);
	} finally {
		await h.client.send('Emulation.setTouchEmulationEnabled', { enabled: false });
	}
	assert.equal(await h.evaluate(`document.querySelectorAll('${tooltip}').length`), 1);
	assert.equal((await h.ledger()).length, before);
	h.check(`single native tooltip supports keyboard and emulated touch without network ${locale}`, true);
	await h.evaluate(`(()=>{delete window.__timekeepTooltipBounds;return null})()`);
	await h.client.send('Emulation.clearDeviceMetricsOverride');
}

export async function enableTimekeep(h, { vaultPath }) {
	const runtime = process.env.E2E_TIMEKEEP_DIR ?? join(homedir(), 'apps/obsidian/dev/.obsidian/plugins/timekeep');
	const target = join(vaultPath, '.obsidian/plugins/timekeep');
	const version = JSON.parse(await readFile(join(runtime, 'manifest.json'), 'utf8')).version;
	await mkdir(target, { recursive: true });
	for (const name of ['main.js', 'manifest.json', 'styles.css'])
		await copyFile(join(runtime, name), join(target, name));
	await h.evaluate(`(()=>{
		globalThis.__jiraTimekeepEnable={status:'loading'};
		void (async()=>{
			await app.plugins.loadManifests();
			await app.plugins.enablePluginAndSave('timekeep');
			globalThis.__jiraTimekeepEnable={status:'ready'};
		})().catch(error=>{globalThis.__jiraTimekeepEnable={status:'failed',error:String(error)};});
		return null;
	})()`);
	await h.waitFor(`['ready','failed'].includes(globalThis.__jiraTimekeepEnable?.status)`, 60000);
	const enabled = await h.evaluate(`globalThis.__jiraTimekeepEnable`);
	assert.equal(enabled.status, 'ready', enabled.error);
	await h.waitFor(`app.plugins.plugins.timekeep?.manifest.version===${JSON.stringify(version)}`, 30000);
	return version;
}
export async function run(h, context) {
	const { vaultPath } = context;
	const version = await enableTimekeep(h, context);
	const file = 'Timekeep interoperability.md';
	const initial = {
		entries: [
			{
				name: 'Existing period',
				startTime: '2026-11-25T10:00:00.000Z',
				endTime: '2026-11-25T10:01:00.000Z',
				subEntries: null,
			},
		],
	};
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(file)},${JSON.stringify('Before tracker.\n\n```timekeep\n' + JSON.stringify(initial) + '\n```\n\nAfter tracker.\n')});
		await app.workspace.openLinkText(${JSON.stringify(file)},'',false);
		await app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:${JSON.stringify(file)},mode:'preview'}});
		return null;
	})()`);
	await h.waitFor(`!!document.querySelector('.timekeep-start-area input.timekeep-name')`, 30000);
	const offset = (await h.ledger()).length;
	await h.evaluate(`(async()=>{
		const file=app.vault.getFileByPath(${JSON.stringify(file)});
		await app.vault.process(file,content=>content.replace(/\\x60\\x60\\x60timekeep\\n([\\s\\S]*?)\\n\\x60\\x60\\x60/,(_,json)=>{
			const value=JSON.parse(json);
			value.entries.push({name:'External card period',startTime:new Date().toISOString(),endTime:null,subEntries:null});
			return '\\x60\\x60\\x60timekeep\\n'+JSON.stringify(value)+'\\n\\x60\\x60\\x60';
		}));
		return null;
	})()`);
	await h.waitFor(
		`document.querySelector('.active-entry,.timekeep-active-entry')?.textContent.includes('External card period')&&!!document.querySelector('button.timekeep-start--stop')`,
		15000,
	);
	await h.click('button.timekeep-start--stop');
	await h.waitFor(`!document.querySelector('button.timekeep-start--stop')`, 15000);
	const read = async () => JSON.parse((await h.readVault(file)).match(/```timekeep\n([\s\S]*?)\n```/)[1]);
	const stopped = await read();
	assert.equal(stopped.entries.length, 2);
	assert.equal(stopped.entries[0].name, 'Existing period');
	assert.equal(stopped.entries[1].name, 'External card period');
	assert(stopped.entries[1].endTime);
	await h.waitFor(`(()=>{
		const button=[...document.querySelectorAll('button.timekeep-start[title="Start"]')].find(el=>el.getBoundingClientRect().width>0);
		const previous=window.__timekeepButton;
		window.__timekeepButton={element:button,count:previous?.element===button?previous.count+1:0};
		if(!button||window.__timekeepButton.count<3)return false;
		button.dataset.nativeProofStart='';return true;
	})()`);
	await h.click('[data-native-proof-start]');
	await h.waitFor(`!!document.querySelector('button.timekeep-start--stop')`, 15000);
	const native = await read();
	assert.equal(native.entries.length, 3);
	assert.equal(typeof native.entries[2].name, 'string');
	assert.equal(native.entries[0].name, 'Existing period');
	assert.equal(native.entries[1].name, 'External card period');
	assert.equal(native.entries[2].endTime, null);
	assert((await h.readVault(file)).startsWith('Before tracker.'));
	assert((await h.readVault(file)).endsWith('After tracker.\n'));
	assert.equal((await h.ledger()).length, offset);
	const screenshot = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(
		join(dirname(vaultPath), 'timekeep-open-native-interop.png'),
		Buffer.from(screenshot.data, 'base64'),
	);
	h.check(
		`Timekeep ${version} already-open native store sees transactional external start, native Stop preserves it, and native Start preserves prior periods`,
		true,
	);
}
