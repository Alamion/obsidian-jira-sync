#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { connect } from './cdp-client.mjs';

// Explicitly selected disposable phone vault; no settings, notes or Jira writes.
const options = {};
for (let index = 2; index < process.argv.length; index += 2) {
	const key = process.argv[index];
	assert(
		[
			'--port',
			'--serial',
			'--vault-name',
			'--report',
			'--shot',
			'--expect-preview',
			'--runtime',
			'--obsidian-version',
		].includes(key),
	);
	assert(process.argv[index + 1] && !options[key]);
	options[key] = process.argv[index + 1];
}
for (const key of ['--port', '--vault-name', '--report', '--shot']) assert(options[key], key);
const expected = options['--expect-preview'] ?? 'available';
assert(['available', 'unavailable'].includes(expected));
const runtime = resolve(options['--runtime'] ?? '.');
const client = await connect(options['--port'], { targetUrl: 'http://localhost/', timeoutMs: 10000 });
const scope = `app.vault.getName()===${JSON.stringify(options['--vault-name'])} && app.isMobile===true`;
const evaluate = (source) =>
	client.evaluate(`(async()=>{if(!(${scope}))throw Error('Wrong Android test vault');return (${source})})()`);
const wait = (source) => client.waitFor(`(${scope}) && (${source})`, 12000);
const report = { passed: false, physicalFingerTouch: false, checks: [] };
const check = (name, value) => {
	assert.equal(value, true, name);
	report.checks.push(name);
	console.log(`PASS ${name}`);
};
const hash = (value) => createHash('sha256').update(value).digest('hex');
const snapshot = () =>
	evaluate(`(async()=>{
	const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
	const settings=await digest(await app.vault.adapter.readBinary('.obsidian/plugins/jira-sync/data.json'));
	const files=await Promise.all(app.vault.getFiles().map(async f=>[f.path,await digest(await app.vault.readBinary(f))]));
	return digest(new TextEncoder().encode(JSON.stringify({settings,files:files.sort((a,b)=>a[0].localeCompare(b[0]))})));
})()`);
const change = (name, value) =>
	evaluate(`(()=>{
	const e=document.querySelector('[data-mapping="${name}"]');
	e.value=${JSON.stringify(value)};
	e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return null;
})()`);
const expression = async (value, direction = 'expression') => {
	await evaluate(
		`(()=>{const e=document.querySelector('[data-mapping="${direction}"] .cm-content');e.focus();return null})()`,
	);
	for (const type of ['keyDown', 'keyUp'])
		await client.send('Input.dispatchKeyEvent', {
			type,
			key: 'a',
			code: 'KeyA',
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
	await client.send('Input.insertText', { text: value });
};
const result = async (status, direction = 'result') => {
	await wait(`document.querySelector('[data-mapping="${direction}"]')?.dataset.status===${JSON.stringify(status)}`);
	return evaluate(`document.querySelector('[data-mapping="${direction}"]').textContent`);
};
const touch = async (matching, block = 'nearest') => {
	await wait(`!!(${matching})`);
	await evaluate(
		`(()=>{delete window.__mappingTouchBounds;(${matching}).scrollIntoView({block:'${block}',behavior:'instant'});return null})()`,
	);
	await wait(`(()=>{
		const e=${matching};if(!e)return false;
		const r=e.getBoundingClientRect(),signature=[r.x,r.y,r.width,r.height,visualViewport?.height].join(',');
		const old=window.__mappingTouchBounds;
		window.__mappingTouchBounds={signature,count:old?.signature===signature?old.count+1:0};
		return window.__mappingTouchBounds.count>=3;
	})()`);
	const point = await evaluate(`(()=>{
		const e=${matching},r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
		if(!e.contains(document.elementFromPoint(x,y)))throw Error('Control is not touchable');
		return {x,y};
	})()`);
	await client.send('Input.dispatchTouchEvent', {
		type: 'touchStart',
		touchPoints: [{ ...point, radiusX: 1, radiusY: 1 }],
	});
	await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const touchOption = async (label) => {
	await touch(
		`[...document.querySelectorAll('.cm-tooltip-autocomplete [role="option"]')].find(e=>e.querySelector('.cm-completionLabel')?.textContent.split(' · ')[0]===${JSON.stringify(label)})`,
	);
	await wait(
		`[...document.querySelectorAll('.mapping-authoring-editor .cm-content')].some(e=>e.textContent===${JSON.stringify(label)})`,
	);
};
const captureControl = async (name, path) => {
	await evaluate(`(()=>{document.activeElement?.blur();delete window.__mappingTouchBounds;return null})()`);
	await wait(`(()=>{
		const el=document.querySelector('[data-mapping="${name}"]');
		el.scrollIntoView({block:'center',behavior:'instant'});
		const r=el.getBoundingClientRect(),signature=[r.x,r.y,r.width,r.height,visualViewport.height].join(',');
		const old=window.__mappingTouchBounds;
		window.__mappingTouchBounds={signature,count:old?.signature===signature?old.count+1:0};
		return window.__mappingTouchBounds.count>=3 && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
	})()`);
	await capture(path);
};
const capture = async (path) => {
	if (options['--serial']) {
		const adb = (...args) =>
			execFileSync('adb', ['-s', options['--serial'], ...args], { maxBuffer: 8 * 1024 * 1024 });
		const socket = `localabstract:webview_devtools_remote_${adb('shell', 'pidof', 'md.obsidian').toString().trim()}`;
		assert(
			adb('forward', '--list')
				.toString()
				.split('\n')
				.includes(`${options['--serial']} tcp:${options['--port']} ${socket}`),
		);
		assert.match(adb('shell', 'dumpsys window | grep mCurrentFocus').toString(), /md\.obsidian\//);
		assert(await evaluate(`document.visibilityState==='visible' && document.hasFocus()`));
		await writeFile(path, adb('exec-out', 'screencap', '-p'));
		return;
	}
	const { data } = await client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(path, Buffer.from(data, 'base64'));
};
const relatedCase = async () => {
	await evaluate(`(()=>{document.activeElement?.blur();
		document.querySelector('[data-mapping="related-details"]').open=true;return null})()`);
	await touch(`document.querySelector('[data-mapping="related-enabled"]')`, 'center');
	await wait(`!!document.querySelector('[data-mapping="related-kind"]')`);
	check(
		'manual source controls disable Jira reads',
		await evaluate(`document.querySelector('[data-mapping="related-fetch"]').disabled &&
		!document.querySelector('[data-mapping="related-alias"]')`),
	);
	const snapshot = {
		schemaVersion: 1,
		policyRevision: 'related-read-v1',
		sources: {
			source: {
				state: 'ready',
				issues: [{ key: 'MOB-6', fields: { summary: 'Related sample' } }],
				relationsByKey: {},
			},
		},
	};
	await change('related-json', JSON.stringify(snapshot));
	await expression('related.one()?.fields.summary ?? "empty"');
	if (expected === 'available') {
		await wait(`document.querySelector('[data-mapping="result"]').textContent.includes('Related sample')`);
		const trace = report.environment.language.startsWith('ru') ? 'Рассмотренные задачи' : 'Considered issues';
		assert.equal(await result('success'), `"Related sample"\n${trace}: MOB-6`);
		await captureControl('result', options['--shot'].replace(/\.png$/, '-success.png'));
		snapshot.sources.source.issues = [];
		await change('related-json', JSON.stringify(snapshot));
		await wait(`document.querySelector('[data-mapping="result"]').textContent.includes('"empty"')`);
		assert.equal(await result('success'), `"empty"\n${trace}: `);
		snapshot.sources.source = { state: 'failed', reason: 'http-failed' };
		await change('related-json', JSON.stringify(snapshot));
		assert.doesNotMatch(await result('related-error'), /"empty"|MOB-6|Related sample/);
		check('manual source distinguishes data, confirmed absence and failure', true);
	} else {
		await result('unavailable');
		check(
			'unsupported host retains editable related expression',
			await evaluate(`document.querySelector('[data-mapping="expression"] .cm-content').textContent.includes('related.one()') &&
			!document.querySelector('[data-mapping="save"]').disabled`),
		);
	}
	await captureControl('related-kind', options['--shot'].replace(/\.png$/, '-related.png'));
};
let opened = false;
let before;
try {
	report.environment = await evaluate(`({ua:navigator.userAgent,obsidian:app.version,
		version:app.plugins.plugins['jira-sync']?.manifest.version,width:innerWidth,height:innerHeight,
		theme:document.body.classList.contains('theme-dark')?'dark':'light',language:document.documentElement.lang||localStorage.getItem('language')})`);
	assert.match(report.environment.ua, /Android .*; wv\)/);
	if (!report.environment.obsidian) {
		report.environment.obsidian = options['--obsidian-version'];
		report.environment.versionSource = 'operator-verified Android package';
	} else if (options['--obsidian-version']) assert.equal(report.environment.obsidian, options['--obsidian-version']);
	assert.match(report.environment.obsidian, /^\d+\.\d+\.\d+$/);
	report.environment.android = /Android ([\d.]+)/.exec(report.environment.ua)?.[1];
	report.environment.webview = /Chrome\/([\d.]+)/.exec(report.environment.ua)?.[1];
	assert.ok(report.environment.android && report.environment.webview);
	report.preview = expected;
	report.hashes = {};
	assert.equal(
		await evaluate(`!!document.querySelector('[data-mapping="field-name"]')`),
		false,
		'Do not replace an existing draft',
	);
	for (const name of ['main.js', 'styles.css', 'manifest.json']) {
		report.hashes[name] = hash(await readFile(resolve(runtime, name)));
		assert.equal(
			hash(await evaluate(`app.vault.adapter.read('.obsidian/plugins/jira-sync/${name}')`)),
			report.hashes[name],
			`Exact runtime ${name}`,
		);
	}
	before = await snapshot();
	await evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null})()`);
	await wait(`!!document.querySelector('[data-mapping="open"]')`);
	await evaluate(`document.querySelector('[data-mapping="open"]').click()`);
	opened = true;
	await wait(`!!document.querySelector('[data-mapping="issue-mode"]')`);
	await change(
		'connection',
		await evaluate(
			`app.plugins.plugins['jira-sync'].settings.connections[app.plugins.plugins['jira-sync'].settings.currentConnectionIndex].connectionId`,
		),
	);
	await change('issue-mode', 'json');
	await change('issue-json', JSON.stringify({ key: 'MOB-005', fields: { summary: 'Android sample' } }));
	await change('value', '{"label":"phone"}');
	await change('data-source', '{"version":"android"}');
	if (expected === 'available') {
		assert.equal(await result('success'), '"Android sample"');
		await expression('value.label', 'to-expression');
		assert.equal(await result('success', 'to-result'), '"phone"');
		check('production automatic From/To previews use manual shared inputs', true);
		check(
			'mobile direction editors share one column rather than placing To Jira under a floating side keyboard',
			await evaluate(`(()=>{
		const panels=[...document.querySelectorAll('.mapping-authoring-grid > .mapping-authoring-direction')];
		const a=panels[0].getBoundingClientRect(),b=panels[1].getBoundingClientRect();
		return panels.length===2 && Math.abs(a.left-b.left)<1 && b.top>=a.bottom;
	})()`),
		);
		if (await evaluate(`innerHeight<=500`)) {
			await wait(`(()=>{
			const list=document.querySelector('.jira-mapping-authoring .jira-kanban-inspector-list').getBoundingClientRect();
			const heading=document.querySelector('[data-mapping="to-expression"]').closest('.mapping-authoring-direction').querySelector('h3').getBoundingClientRect();
			return heading.top>=list.top-1 && heading.bottom<=list.bottom;
		})()`);
			check('focused To Jira direction is revealed at the top of the short mobile scroll region', true);
		}
		await expression('iss');
		await touchOption('issue');
		await wait(
			`[...document.querySelectorAll('.cm-completionLabel')].some(e=>e.textContent.startsWith('issue.fields'))`,
		);
		await mkdir(dirname(options['--shot']), { recursive: true });
		await capture(options['--shot'].replace(/\.png$/, '-chain.png'));
		await touchOption('issue.fields');
		await touchOption('issue.fields.summary');
		await wait(`!document.querySelector('.cm-tooltip-autocomplete')`);
		assert.equal(await result('success'), '"Android sample"');
		check('touch completion chains issue → fields → summary and closes at a leaf', true);
		await change('value', '{"nested":{"label":"phone"}}');
		await expression('val', 'to-expression');
		await touchOption('value');
		await touchOption('value.nested');
		await touchOption('value.nested.label');
		await wait(`!document.querySelector('.cm-tooltip-autocomplete')`);
		assert.equal(await result('success', 'to-result'), '"phone"');
		check('touch completion chains nested To Jira paths without inserting extra punctuation', true);
		await expression('data_source.version');
		assert.equal(await result('success'), '"android"');
		check('shared data_source is available in preview', true);
		await expression(
			'[typeof fetch,typeof XMLHttpRequest,typeof WebSocket,typeof app,typeof require,typeof process,typeof document].join(",")',
		);
		assert.equal(
			await result('success'),
			'"undefined,undefined,undefined,undefined,undefined,undefined,undefined"',
		);
		check('guest exposes no network, DOM, Obsidian or Node bindings', true);
		await expression('throw new Error("android-review"); return null;');
		await result('expression-error');
		check('automatic preview reports expression errors', true);
		await expression('while(true){}');
		await result('timeout');
		check('infinite loop is bounded without freezing the host', true);
		await expression('function f(){return f()} return f();');
		await result('expression-error');
		await expression('issue.fields.summary');
		assert.equal(await result('success'), '"Android sample"');
		check('recursion failure tears down cleanly and the next preview succeeds', true);
	} else {
		await result('unavailable');
		await result('unavailable', 'to-result');
		check('both previews unavailable on an explicitly selected unsupported host', true);
	}
	await mkdir(dirname(options['--shot']), { recursive: true });
	await relatedCase();
	await captureControl(expected === 'unavailable' ? 'result-source' : 'result', options['--shot']);
	assert.deepEqual(await snapshot(), before);
	check('preview performs no settings, note or Base writes', true);
	report.passed = true;
} catch (error) {
	report.error = error.name;
	report.failureState = await evaluate(`({
		focus:document.activeElement?.tagName,
		regions:[...document.querySelectorAll('.jira-mapping-authoring .jira-kanban-inspector-list,.jira-mapping-authoring .mapping-authoring-direction h3,.jira-mapping-authoring .mapping-authoring-direction .cm-editor')].map(e=>({class:e.className,text:e.tagName==='H3'?e.textContent:undefined,rect:e.getBoundingClientRect().toJSON()})),
		editors:document.querySelectorAll('.mapping-authoring-editor .cm-content').length,
		options:document.querySelectorAll('.cm-completionLabel').length
	})`);
	throw error;
} finally {
	try {
		if (opened) {
			await evaluate(`delete window.__mappingTouchBounds`);
			await evaluate(`(()=>{document.querySelector('[data-mapping="close"]')?.click();return null})()`);
			if (await evaluate(`!!document.querySelector('.jira-confirm-modal')`)) {
				await evaluate(
					`(()=>{document.querySelector('.jira-confirm-modal button.mod-cta')?.click();return null})()`,
				);
			}
			await wait(`!document.querySelector('[data-mapping="field-name"]')`);
		}
	} finally {
		await mkdir(dirname(options['--report']), { recursive: true });
		await writeFile(options['--report'], JSON.stringify(report, null, 2));
		client.close();
	}
}
