import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { buildProbe } from './mapping-authoring/build.mjs';
import { pathToFileURL } from 'node:url';

export const fixtures = ['v2-mixed'];
export async function run(h, { vaultPath }) {
	const artifactRoot = dirname(process.env.REPORT_PATH);
	const built = await buildProbe(join(artifactRoot, 'probe-build'));
	const bundle = await readFile(join(built.out, 'ui.js'), 'utf8');
	const style = await readFile(new URL('./mapping-authoring/style.css', import.meta.url), 'utf8');
	const helpers = await import(pathToFileURL(join(built.out, 'helpers.mjs')));
	const shots = [];
	const results = [];
	const shot = async (name) => {
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(artifactRoot, `${name}.png`), Buffer.from(data, 'base64'));
		shots.push(`${name}.png`);
	};
	const hashNotes = async (directory = vaultPath) => {
		const output = {};
		for (const item of await readdir(directory, { withFileTypes: true })) {
			if (item.name === '.obsidian') continue;
			const path = join(directory, item.name);
			if (item.isDirectory()) Object.assign(output, await hashNotes(path));
			else if (item.name.endsWith('.md'))
				output[path.slice(vaultPath.length)] = createHash('sha256')
					.update(await readFile(path))
					.digest('hex');
		}
		return output;
	};
	const probe = 'window.__mappingProbe';
	const plugin = `app.plugins.plugins['jira-sync']`;
	// Real current settings, before the prototype: only this throwaway profile is touched.
	await h.evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null})()`);
	await h.waitFor(`document.querySelector('.jira-field-mappings')`);
	await h.evaluate(
		`(()=>{const e=document.querySelector('.jira-field-mappings');const section=e.closest('.jira-collapsible-section');const header=section.querySelector('.jira-collapsible-header');if(header.getAttribute('aria-expanded')==='false')header.click();e.scrollIntoView({block:'start'});return null})()`,
	);
	await shot('mapping-existing-settings');
	await h.evaluate(`(async()=>{app.setting.close();await ${plugin}.settingsSaveChain;return null})()`);
	await h.seedJiraFixture('/jira-a', 'MAP-1');
	await h.seedJiraFixture('/jira-a', 'MAP-2');
	await h.patchJiraFixture('/jira-a', 'MAP-1', {
		summary: 'Plan a safe release',
		customfield_demo: { value: 'Nested example', count: 0, flag: false },
	});
	const beforeSettings = await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	const beforeNotes = await hashNotes();
	const beforeLedger = (await h.ledger()).length;
	// Load through the real plugin loader so obsidian/CM6 use the host's scoped require.
	const probeDirectory = join(vaultPath, '.obsidian/plugins/mapping-authoring-probe');
	await mkdir(probeDirectory, { recursive: true });
	await writeFile(
		join(probeDirectory, 'manifest.json'),
		JSON.stringify({
			id: 'mapping-authoring-probe',
			name: 'Mapping authoring prototype',
			version: '0.0.0',
			minAppVersion: '1.10.1',
			author: 'Local test fixture',
			description: 'Non-product authoring experiment.',
		}),
	);
	await writeFile(join(probeDirectory, 'main.js'), bundle);
	await writeFile(join(probeDirectory, 'styles.css'), style);
	await h.evaluate(
		`(async()=>{await app.plugins.loadManifests();await app.plugins.enablePlugin('mapping-authoring-probe');return null})()`,
	);
	await h.waitFor(`!!window.MappingProbe?.open`);
	const open = async (locale = 'en') => {
		await h.evaluate(
			`(()=>{${probe}?.dispose();${probe}=window.MappingProbe.open(app,${plugin},${JSON.stringify(locale)});return null})()`,
		);
	};
	const setSource = async (text) => h.evaluate(`${probe}.setSource(${JSON.stringify(text)})`);
	const fill = async (selector, text) => {
		await h.click(selector);
		await h.evaluate(`document.querySelector(${JSON.stringify(selector)}).select()`);
		await h.client.send('Input.insertText', { text });
	};
	const key = async (key, code, virtualKey) => {
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyDown',
			key,
			code: code ?? key,
			windowsVirtualKeyCode: virtualKey,
		});
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyUp',
			key,
			code: code ?? key,
			windowsVirtualKeyCode: virtualKey,
		});
	};
	try {
		await open();
		await h.click('[data-probe="fetch"]');
		await h.waitFor(`${probe}.state.loaded === true`, 15000);
		h.check(
			'sample uses existing captured GET mechanism',
			(await h.ledger()).slice(beforeLedger).some((r) => r.method === 'GET' && /\/issue\/MAP-1/.test(r.path)),
		);
		h.check(
			'sample source includes identity and API',
			await h.evaluate(
				`document.querySelector('[data-probe="source"]').textContent.includes('MAP-1') && document.querySelector('[data-probe="source"]').textContent.includes('API 3')`,
			),
		);
		await fill('[data-probe="field-name"]', 'local_summary');
		await fill('[data-probe="jira-field-name"]', 'summary');
		h.check(
			'Obsidian field name and Jira field tag are separate editable draft inputs',
			await h.evaluate(
				`${probe}.snapshot().fieldName==='local_summary' && ${probe}.snapshot().jiraFieldName==='summary'`,
			),
		);
		await h.click('[data-probe="close"]');
		await h.waitFor(`document.querySelector('[data-probe="cancel-close"]')`);
		await h.click('[data-probe="cancel-close"]');
		h.check(
			'metadata-only edits guard close without executing',
			await h.evaluate(`${probe}.state.runs===0 && ${probe}.snapshot().fieldName==='local_summary'`),
		);
		await setSource('(issue) => issue.fields.status.');
		h.check('typing does not evaluate expressions', await h.evaluate(`${probe}.state.runs===0`));
		await h.click('[data-probe="suggest"]');
		await h.waitFor(`document.querySelector('.cm-tooltip-autocomplete li')`);
		h.check(
			'completion popup escapes the editor clipping container',
			await h.evaluate(
				`!document.querySelector('[data-probe="editor"]').contains(document.querySelector('.cm-tooltip-autocomplete'))`,
			),
		);
		await shot('mapping-completion');
		// Native CodeMirror completion with real keyboard acceptance.
		await key('Enter', 'Enter', 13);
		h.check(
			'keyboard accepts a real sample-derived completion',
			await h.evaluate(
				`${probe}.source().startsWith('(issue) => issue.fields.status.') && !${probe}.source().endsWith('.')`,
			),
		);
		await setSource('(issue) => issue.fields.customfield_demo.value');
		await h.click('[data-probe="test"]');
		await h.waitFor(`document.querySelector('[data-probe="result"]').dataset.status==='success'`, 10000);
		h.check(
			'real guest result appears beside the draft',
			await h.evaluate(`document.querySelector('[data-probe="result"]').textContent === '"Nested example"'`),
		);
		const securityCases = [
			[
				'globals',
				'[typeof app,typeof document,typeof require,typeof process,typeof fetch,typeof WebSocket].join(",")',
			],
			['constructor', '({}).constructor.constructor("return typeof process")()'],
			['loop', '(() => {while(true){} })()'],
			['output', '"x".repeat(300000)'],
			['heap', 'Array(100000000).fill("x")'],
			['regex', '/(a+)+$/.test("a".repeat(40)+"!")'],
		];
		for (const [name, source] of securityCases) {
			const result = await h.evaluate(`${probe}.securityRun(${JSON.stringify(source)})`);
			results.push({ name, ...result });
			h.check(
				`native guest confinement/budget: ${name}`,
				name === 'globals'
					? result.status === 'success' &&
							result.output.value === 'undefined,undefined,undefined,undefined,undefined,undefined'
					: name === 'constructor'
						? result.status === 'success' && result.output.value === 'undefined'
						: name === 'heap'
							? ['memory-limit', 'expression-error'].includes(result.status)
							: name === 'output'
								? result.status === 'output-limit'
								: result.status === 'timeout',
			);
		}
		await h.client.send('Network.enable');
		await h.client.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
		try {
			const offline = await h.evaluate(`${probe}.securityRun('(issue) => issue.fields.summary')`);
			results.push({ name: 'offline-initialization', ...offline });
			h.check(
				'cold worker/WASM initializes offline without downloads',
				offline.status === 'success' && offline.output.value === 'Probe',
			);
		} finally {
			await h.client.send('Network.setBlockedURLs', { urls: [] });
		}
		const decode = (tag) =>
			tag.kind === 'undefined'
				? undefined
				: tag.kind === 'null'
					? null
					: tag.kind === 'array'
						? tag.value.map(([, value]) => decode(value))
						: tag.kind === 'object'
							? Object.fromEntries(tag.value.map(([key, value]) => [key, decode(value)]))
							: tag.value;
		for (const [name, value] of [
			['jiraToMarkdown', 'h1. Heading\n*bold*'],
			['markdownToJira', '# Heading\n**bold**'],
			['markdownToAdf', '# Heading\ntext **bold**'],
			[
				'adfToMarkdown',
				{
					type: 'doc',
					version: 1,
					content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }],
				},
			],
		]) {
			const result = await h.evaluate(
				`${probe}.securityRun(${JSON.stringify(`${name}(${JSON.stringify(value)})`)})`,
			);
			results.push({ name: `helper-${name}`, ...result });
			h.check(
				`native helper parity: ${name}`,
				result.status === 'success' &&
					JSON.stringify(decode(result.output)) === JSON.stringify(helpers[name](value)),
			);
		}
		const cancelled = await h.evaluate(
			`(async()=>{const p=${probe}.securityRun('(() => {while(true){} })()');${probe}.cancel();return p})()`,
		);
		h.check('cancellation terminates pending worker', cancelled.status === 'cancelled');
		// A second load invalidates the first response without overwriting the draft.
		await h.evaluate(
			`(async()=>{const first=${probe}.load('MAP-1');const second=${probe}.load('MAP-2');await Promise.all([first,second]);return null})()`,
		);
		h.check(
			'latest sample wins and draft survives',
			await h.evaluate(
				`document.querySelector('[data-probe="source"]').textContent.includes('MAP-2') && ${probe}.source().includes('customfield_demo.value') && ${probe}.snapshot().fieldName==='local_summary' && ${probe}.snapshot().jiraFieldName==='summary'`,
			),
		);
		await h.evaluate(`${probe}.load('MAP-1')`);
		await h.setJiraOffline('/jira-a', true);
		try {
			await h.evaluate(`${probe}.load('MAP-1')`);
			h.check(
				'fetch failure retains draft and invalidates sample',
				await h.evaluate(`!${probe}.state.loaded && ${probe}.source().includes('customfield_demo.value')`),
			);
		} finally {
			await h.setJiraOffline('/jira-a', false);
		}
		await h.evaluate(`${probe}.load('MAP-1')`);
		await h.evaluate(
			`(()=>{const d=document.querySelector('[data-probe="template"]');d.value='example-b';d.dispatchEvent(new Event('change',{bubbles:true}));return null})()`,
		);
		h.check(
			'template switch retains source and marks result stale',
			await h.evaluate(
				`${probe}.source().includes('customfield_demo.value') && document.querySelector('[data-probe="result"]').dataset.status==='stale'`,
			),
		);
		await h.click('[data-probe="close"]');
		await h.waitFor(`document.querySelector('[data-probe="cancel-close"]')`);
		await shot('mapping-close-confirmation');
		await h.click('[data-probe="cancel-close"]');
		h.check(
			'cancel close keeps draft in native Modal',
			await h.evaluate(
				`!!document.querySelector('.jira-mapping-probe') && ${probe}.source().includes('customfield_demo.value')`,
			),
		);
		await key('Escape', 'Escape', 27);
		await h.waitFor(`document.querySelector('[data-probe="cancel-close"]')`);
		h.check('Escape also guards dirty draft close', true);
		await h.click('[data-probe="cancel-close"]');
		await h.click('[data-probe="close"]');
		await h.click('[data-probe="discard"]');
		await h.waitFor(`!document.querySelector('.jira-mapping-probe')`);
		h.check('explicit Discard closes the native workspace', true);
		for (const locale of ['en', 'ru']) {
			await open(locale);
			await h.evaluate(`${probe}.load('MAP-1')`);
			await setSource('(issue) => issue.fields.customfield_demo.value');
			await h.click('[data-probe="test"]');
			await h.waitFor(`document.querySelector('[data-probe="result"]').dataset.status==='success'`);
			for (const theme of ['light', 'dark']) {
				await h.evaluate(
					`(()=>{document.body.classList.toggle('theme-light',${theme === 'light'});document.body.classList.toggle('theme-dark',${theme === 'dark'});return null})()`,
				);
				for (const [name, width, height] of [
					['normal', 1440, 900],
					['narrow', 390, 844],
				]) {
					await h.client.send('Emulation.setDeviceMetricsOverride', {
						width,
						height,
						deviceScaleFactor: 1,
						mobile: false,
					});
					await h.evaluate(
						`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`,
					);
					await h.evaluate(`document.querySelector('.mapping-probe-scroll').scrollTop=0`);
					h.check(
						`visible bounded editor ${locale}/${theme}/${name}`,
						await h.evaluate(`(()=>{
						const modal=document.querySelector('.jira-mapping-probe'),r=modal.getBoundingClientRect();
						return r.left>=0 && r.right<=innerWidth+1 && r.height<=innerHeight && modal.scrollWidth<=modal.clientWidth+1;
					})()`),
					);
					await shot(`mapping-${locale}-${theme}-${name}`);
					if (name === 'narrow') {
						await h.evaluate(
							`document.querySelector('[data-probe="result"]').scrollIntoView({block:'center'})`,
						);
						await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))`);
						h.check(
							`narrow result and Test are reachable ${locale}/${theme}`,
							await h.evaluate(`(()=>{
							const output=document.querySelector('[data-probe="result"]').getBoundingClientRect();
							const list=document.querySelector('.mapping-probe-scroll').getBoundingClientRect();
							return output.top>=list.top && output.bottom<=list.bottom+1;
						})()`),
						);
						await shot(`mapping-${locale}-${theme}-${name}-result`);
						if (locale === 'ru' && theme === 'dark') {
							await setSource('(issue) => issue.fields.status.');
							await h.click('[data-probe="suggest"]');
							await h.waitFor(`document.querySelector('.cm-tooltip-autocomplete li')`);
							h.check(
								'narrow completion stays in viewport',
								await h.evaluate(`(()=>{
								const r=document.querySelector('.cm-tooltip-autocomplete').getBoundingClientRect();
								return r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1;
							})()`),
							);
							await shot('mapping-narrow-completion');
							await h.evaluate(`${probe}.closeSuggestions()`);
						}
					}
					await h.click('[data-probe="issue-data-toggle"]');
					await h.waitFor(`document.querySelector('[data-probe="issue-data"]').open`);
					await h.evaluate(`${probe}.showIssueStart()`);
					await h.evaluate(`document.querySelector('.mapping-probe-json').scrollIntoView({block:'end'})`);
					await h.evaluate(
						`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`,
					);
					h.check(
						`expanded issue data contains the same read-only sample ${locale}/${theme}/${name}`,
						await h.evaluate(`(()=>{
							const text=${probe}.issueText();
							return text.includes('"customfield_demo"') && text.includes('"Nested example"')
								&& document.querySelector('.mapping-probe-json .cm-content').getAttribute('contenteditable')==='false';
						})()`),
					);
					await shot(`mapping-issue-data-${locale}-${theme}-${name}`);
					if (locale === 'ru' && theme === 'dark') {
						await h.click('[data-probe="find-issue"]');
						await h.waitFor(
							`document.querySelector('.mapping-probe-json .cm-search input[name="search"]')`,
						);
						await fill('.mapping-probe-json .cm-search input[name="search"]', 'customfield_demo');
						// CDP insertText emits input, while the host CM6 panel commits its query on keyup.
						await key('ArrowRight', 'ArrowRight', 39);
						await key('Enter', 'Enter', 13);
						await h.waitFor(`document.querySelector('.mapping-probe-json .cm-searchMatch-selected')`);
						h.check(
							`issue-data search finds nested sample key ${name}`,
							await h.evaluate(
								`document.querySelector('.mapping-probe-json .cm-searchMatch-selected').textContent.includes('customfield_demo')`,
							),
						);
						await h.evaluate(
							`document.querySelector('.mapping-probe-json').scrollIntoView({block:'center'})`,
						);
						await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))`);
						await shot(`mapping-issue-data-search-${name}`);
						await h.evaluate(`${probe}.showIssueStart()`);
					}
					await h.click('[data-probe="issue-data-toggle"]');
				}
			}
		}
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1440,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await setSource('(issue) => issue.fields.missing.deep');
		await h.click('[data-probe="test"]');
		await h.waitFor(`document.querySelector('[data-probe="result"]').dataset.status==='expression-error'`);
		await shot('mapping-expression-error');
		h.check(
			'expression error remains local to result panel',
			await h.evaluate(
				`${probe}.source().includes('missing.deep') && document.querySelector('[data-probe="result"]').textContent.includes('Ошибка выражения')`,
			),
		);
		const unavailable = await h.evaluate(
			`(async()=>{const original=window.Worker;try{window.Worker=class{constructor(){throw new Error('Fixture unavailable')}};await ${probe}.run();return document.querySelector('[data-probe="result"]').dataset.status}finally{window.Worker=original}})()`,
		);
		h.check(
			'unavailable engine is explained without losing draft',
			unavailable === 'unavailable' && (await h.evaluate(`${probe}.source().includes('missing.deep')`)),
		);
		await shot('mapping-unavailable');
		h.check(
			'prototype never changes mapping settings',
			(await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8')) === beforeSettings,
		);
		h.check(
			'prototype never changes note bytes',
			JSON.stringify(await hashNotes()) === JSON.stringify(beforeNotes),
		);
		const writes = (await h.ledger())
			.slice(beforeLedger)
			.filter((r) => ['POST', 'PUT', 'DELETE', 'PATCH'].includes(r.method) && !r.path.startsWith('/__'));
		h.check('no Jira mutations or guest network calls', writes.length === 0, writes);
		await mkdir(artifactRoot, { recursive: true });
		await writeFile(
			join(artifactRoot, 'mapping-capability.json'),
			JSON.stringify(
				{
					build: built,
					desktop: results,
					cancellation: cancelled.status,
					minimumHost: 'unverified',
					physicalMobile: 'unverified',
					screenshots: shots,
					limitations: [
						'Non-product canonical arrow/simple-expression subset; legacy body normalization not migrated.',
						'Apply deliberately unavailable.',
						'Physical mobile/minimum host not exercised.',
						'Node tests do not prove native capability; native subset is recorded separately.',
					],
				},
				null,
				2,
			),
		);
	} finally {
		await h.evaluate(`${probe}?.dispose()`);
	}
}
