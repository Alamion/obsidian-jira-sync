#!/usr/bin/env node
// Physical-device adapter for the already-open renderer proof in board/v2-timekeep-proof.mjs.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { connect } from './cdp-client.mjs';

const options = {};
for (let i=2;i<process.argv.length;i+=2) {
	assert(['--port','--vault-name','--serial','--output'].includes(process.argv[i]));
	options[process.argv[i]]=process.argv[i+1];
}
for(const key of ['--port','--vault-name','--serial','--output']) assert(options[key],key);
await mkdir(options['--output'],{recursive:true});
const c=await connect(options['--port'],{targetUrl:'http://localhost/'});
const guard=`app.isMobile && app.vault.getName()===${JSON.stringify(options['--vault-name'])}`;
const evaluate=source=>c.evaluate(`(async()=>{if(!(${guard}))throw Error('Wrong phone vault');return (${source})})()`);
const wait=source=>c.waitFor(`(${guard}) && (${source})`,20000);
const report={passed:false,checks:[]};
const check=name=>{report.checks.push(name);console.log('PASS '+name)};
const path='Phone native Timekeep.md';
const read=()=>evaluate(`app.vault.adapter.read(${JSON.stringify(path)})`);
const tracker=text=>JSON.parse(text.match(/```timekeep\n([\s\S]*?)\n```/)[1]);
const tap=async selector=>{
	await evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'});return null})()`);
	await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),s=[r.x,r.y,r.width,r.height].join(',');window.__nativeBounds={s,n:window.__nativeBounds?.s===s?window.__nativeBounds.n+1:0};return window.__nativeBounds.n>=3})()`);
	const p=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Native control obscured');return{x,y}})()`);
	await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,radiusX:1,radiusY:1}]});
	await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
};
try {
	assert.equal(await evaluate(`app.plugins.plugins.timekeep?.manifest.version`),'1.16.0');
	assert.equal(JSON.parse(await evaluate(`app.vault.adapter.read('device-smoke-manifest.json')`)).kind,'offline-android-acceptance');
	assert.equal(await evaluate(`!!document.querySelector('[data-mapping="field-name"],.jira-kanban-settings-modal')`),false);
	const seed='Before native tracker.\n\n```timekeep\n'+JSON.stringify({entries:[{name:'Existing phone period',startTime:'2026-11-25T10:00:00.000Z',endTime:'2026-11-25T10:01:00.000Z',subEntries:null}]})+'\n```\n\nAfter native tracker.\n';
	await evaluate(`(async()=>{app.setting.close();if(!app.vault.getFileByPath(${JSON.stringify(path)}))await app.vault.create(${JSON.stringify(path)},${JSON.stringify(seed)});
		await app.workspace.openLinkText(${JSON.stringify(path)},'',false);
		await app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:${JSON.stringify(path)},mode:'preview'}});return null})()`);
	await wait(`!!document.querySelector('.workspace-leaf.mod-active .timekeep-start-area input.timekeep-name')`);
	const before=await read(),initial=tracker(before);
	assert(initial.entries.every(e=>e.endTime),'Do not reset running history');
	const settings=await evaluate(`app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json')`);
	const files=await evaluate(`Promise.all(app.vault.getFiles().filter(f=>f.path!==${JSON.stringify(path)}).map(async f=>[f.path,await app.vault.read(f)]))`);
	await writeFile(join(options['--output'],'before.json'),JSON.stringify({text:before,settings,files}),{mode:0o600});
	await evaluate(`(async()=>{await app.vault.process(app.vault.getFileByPath(${JSON.stringify(path)}),text=>text.replace(/\\x60\\x60\\x60timekeep\\n([\\s\\S]*?)\\n\\x60\\x60\\x60/,(_,json)=>{
		const value=JSON.parse(json);value.entries.push({name:'External phone period',startTime:new Date().toISOString(),endTime:null,subEntries:null});
		return '\\x60\\x60\\x60timekeep\\n'+JSON.stringify(value)+'\\n\\x60\\x60\\x60';
	}));return null})()`);
	const stop='.workspace-leaf.mod-active button.timekeep-start--stop';
	await wait(`document.querySelector('.workspace-leaf.mod-active .active-entry,.workspace-leaf.mod-active .timekeep-active-entry')?.textContent.includes('External phone period')&&!!document.querySelector(${JSON.stringify(stop)})`);
	check('already-open Timekeep renderer observes external transactional start without reload');
	await tap(stop);
	await wait(`!document.querySelector(${JSON.stringify(stop)})`);
	const stopped=tracker(await read());
	assert.deepEqual(stopped.entries.slice(0,initial.entries.length),initial.entries);
	assert.equal(stopped.entries.length,initial.entries.length+1);
	assert(stopped.entries.at(-1).endTime);
	check('native Stop persists external interval and preserves prior history');
	const start='[data-phone-native-start]';
	await wait(`(()=>{const b=[...document.querySelectorAll('.workspace-leaf.mod-active button.timekeep-start[title="Start"]')].find(e=>e.getBoundingClientRect().width>0);const old=window.__nativeStart;window.__nativeStart={b,n:old?.b===b?old.n+1:0};if(!b||window.__nativeStart.n<3)return false;b.dataset.phoneNativeStart='';return true})()`);
	await tap(start);
	await wait(`!!document.querySelector(${JSON.stringify(stop)})`);
	assert.equal(tracker(await read()).entries.at(-1).endTime,null);
	await tap(stop);
	await wait(`!document.querySelector(${JSON.stringify(stop)})`);
	const text=await read(),final=tracker(text);
	assert.equal(final.entries.length,initial.entries.length+2);
	assert.deepEqual(final.entries.slice(0,stopped.entries.length),stopped.entries);
	assert(final.entries.at(-1).endTime);
	assert(text.startsWith('Before native tracker.\n')&&text.endsWith('After native tracker.\n'));
	assert.equal(await evaluate(`app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json')`),settings);
	for(const [name,value]of files)assert.equal(await evaluate(`app.vault.adapter.read(${JSON.stringify(name)})`),value,name);
	check('native Start/Stop preserves both previous intervals, surrounding Markdown and unrelated files/settings');
	await writeFile(join(options['--output'],'stopped.png'),execFileSync('adb',['-s',options['--serial'],'exec-out','screencap','-p']));
	report.passed=true;
} catch(error){report.error=String(error);throw error}
finally {
	try{await evaluate(`(()=>{delete window.__nativeBounds;delete window.__nativeStart;return null})()`)}
	finally{await writeFile(join(options['--output'],'report.json'),JSON.stringify(report,null,2));c.close()}
}
