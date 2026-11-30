import assert from 'node:assert/strict';
import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';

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
