import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { buildProbe } from '../prototype/mapping-authoring/build.mjs';
import { buildMappingPreviewWorker } from '../../../scripts/mapping-preview-build.mjs';
import { createHash } from 'node:crypto';

// The fixed reference corpus drives the real production preview client and embedded worker.
export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH);
	const built = await buildProbe(join(root, 'adoption-probe-build'));
	const production = await buildMappingPreviewWorker();
	await writeFile(
		join(root, 'mapping-production-worker.json'),
		JSON.stringify(
			{
				bytes: Buffer.byteLength(production.source),
				sha256: createHash('sha256').update(production.source).digest('hex'),
				helperRevision: production.helperRevision,
			},
			null,
			2,
		),
	);
	const directory = join(vaultPath, '.obsidian/plugins/mapping-authoring-probe');
	await mkdir(directory, { recursive: true });
	await writeFile(
		join(directory, 'manifest.json'),
		JSON.stringify({
			id: 'mapping-authoring-probe',
			name: 'Mapping preview experiment',
			version: '0.0.0',
			minAppVersion: '1.10.1',
			author: 'Local test fixture',
			description: 'Pre-adoption experiment only.',
		}),
	);
	await writeFile(join(directory, 'main.js'), await readFile(join(built.out, 'ui.js')));
	await writeFile(
		join(directory, 'styles.css'),
		await readFile(new URL('../prototype/mapping-authoring/style.css', import.meta.url)),
	);
	await h.evaluate(
		`(async()=>{await app.plugins.loadManifests();await app.plugins.enablePlugin('mapping-authoring-probe');window.__adoption=window.MappingProbe.createAdoptionRunner();return null})()`,
	);
	const names = await h.evaluate('window.__adoption.fixtureNames()');
	await writeFile(
		join(root, 'mapping-target.json'),
		JSON.stringify(await h.evaluate('window.__adoption.target()'), null, 2),
	);
	const rows = [];
	for (let index = 0; index < names.length; index++) {
		console.log(`production parity ${index + 1}/${names.length}: ${names[index]}`);
		rows.push(...(await h.evaluate(`window.__adoption.parity(${index})`)));
	}
	h.check(
		'all authored builtin/API/direction and legacy corpus fixtures retain reference semantics',
		rows.length > 50 && rows.every((row) => row.pass),
	);
	await writeFile(join(root, 'mapping-preview-parity.json'), JSON.stringify(rows, null, 2));
	for (const source of ['NaN', 'Infinity', '-Infinity', '({value:NaN})']) {
		const result = await h.evaluate(`window.__adoption.run(${JSON.stringify(source)})`);
		h.check(`non-finite output is explicitly unsupported: ${source}`, result.status === 'unsupported-output');
	}
	const confinement = [];
	for (const [name, source, statuses, expected] of [
		['constructor', 'return ({}).constructor.constructor("return typeof process")();', ['success'], 'undefined'],
		[
			'host-globals',
			'[typeof fetch,typeof WebSocket,typeof document,typeof app,typeof process,typeof require,typeof XMLHttpRequest].join(",")',
			['success'],
			'undefined,undefined,undefined,undefined,undefined,undefined,undefined',
		],
		['loop', 'while(true){}', ['timeout']],
		['stack', 'function f(){return f()} return f();', ['expression-error']],
		['mutual-stack', 'function f(){return g()} function g(){return f()} return f();', ['expression-error']],
		['depth-32', 'let x=0; for(let i=0;i<32;i++) x={child:x}; return x;', ['success']],
		['depth-exceeded', 'let x=0; for(let i=0;i<34;i++) x={child:x}; return x;', ['output-limit']],
		['heap', 'Array(100000000).fill("x")', ['memory-limit', 'expression-error']],
		['utf8-output', '"😀".repeat(65537)', ['output-limit']],
		['nodes', 'Array(11000).fill(0)', ['output-limit']],
		['cycle', 'let x={};x.x=x;return x;', ['unsupported-output']],
		['accessor', 'return {get x(){return 1}};', ['unsupported-output']],
		['getter-not-invoked', 'return {get x(){while(true){}}};', ['unsupported-output']],
		['proxy-budget', 'return new Proxy({}, {getPrototypeOf(){while(true){}}});', ['timeout']],
		['toJSON-not-invoked', 'return {toJSON(){while(true){}}};', ['unsupported-output']],
		['helper-budget', 'return markdownToAdf("x".repeat(40*1024*1024));', ['memory-limit', 'expression-error']],
		['promise', 'Promise.resolve(1)', ['unsupported-output']],
		['import', 'import("node:fs")', ['unsupported-output']],
		['regex', '/(a+)+$/.test("a".repeat(40)+"!")', ['timeout']],
		['sparse', '[,,1]', ['unsupported-output']],
		['source-budget', 'x'.repeat(65537), ['unsupported-input']],
	]) {
		await h.evaluate('window.__adoption.recheck()');
		const result = await h.evaluate(`window.__adoption.run(${JSON.stringify(source)})`);
		confinement.push({
			name,
			status: result.status,
			diagnostic: result.diagnostic,
			outputKind: result.output?.kind,
			engineErrors: await h.evaluate('window.__adoption.engineErrors()'),
		});
		h.check(
			`production confinement: ${name}`,
			statuses.includes(result.status) && (expected === undefined || result.output?.value === expected),
		);
		if (name === 'stack' || name === 'mutual-stack') {
			const next = await h.evaluate('window.__adoption.run("42")');
			h.check(
				`clean recursion teardown and next Test: ${name}`,
				result.diagnostic === 'stack overflow' && next.status === 'success' && next.output?.value === 42,
			);
		}
	}
	await writeFile(join(root, 'mapping-production-confinement.json'), JSON.stringify(confinement, null, 2));
	await h.evaluate('window.__adoption.recheck()');
	const capability = await h.evaluate(`(()=>{
		try{return {pid:process.pid, platform:process.platform};}catch{return {memoryUnavailable:true};}})()`);
	await writeFile(join(root, 'mapping-preview-memory-capability.json'), JSON.stringify(capability, null, 2));
	if (!Number.isInteger(capability.pid)) throw new Error('Memory measurement unavailable');
	const rss = async () => {
		const status = await readFile(`/proc/${capability.pid}/status`, 'utf8');
		const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(status);
		if (!match) throw new Error('Renderer RSS metric unavailable');
		return Number(match[1]) * 1024;
	};
	h.check('native renderer memory measurement capability is available', Number.isFinite(await rss()));
	const settled = async (label) => {
		await h.client.send('HeapProfiler.collectGarbage');
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		const { usedSize } = await h.client.send('Runtime.getHeapUsage');
		return { label, rss: await rss(), heap: usedSize };
	};
	let peakRss = await rss(),
		samplingError;
	let pendingSample = Promise.resolve();
	const sampler = setInterval(() => {
		pendingSample = pendingSample
			.then(async () => {
				peakRss = Math.max(peakRss, await rss());
			})
			.catch((error) => {
				samplingError = String(error);
			});
	}, 100);
	const checkpoints = [],
		outcomes = [];
	await h.seedJiraFixture('/jira-a', 'MAP-1');
	await h.evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null})()`);
	await h.waitFor(`document.querySelector('[data-mapping="open"]')`);
	const modalCycle = async () => {
		await h.evaluate(`(()=>{document.querySelector('[data-mapping="open"]').click();return null})()`);
		await h.waitFor(`document.querySelector('[data-mapping="issue-key"]')`);
		await h.evaluate(`(()=>{
			const input=document.querySelector('[data-mapping="issue-key"]');
			input.value='MAP-1';input.dispatchEvent(new Event('input',{bubbles:true}));
			document.querySelector('[data-mapping="fetch"]').click();return null;
		})()`);
		await h.waitFor(`document.querySelector('[data-mapping="result"]')?.dataset.status==='success'`, 12000);
		await h.waitFor(`document.querySelector('[data-mapping="to-result"]')?.dataset.status==='success'`, 12000);
		await h.evaluate(`(()=>{document.querySelector('[data-mapping="close"]').click();return null})()`);
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	};
	const runCase = async (i) => {
		const kind = i % 4;
		console.log(`production disposal run ${i} kind ${kind}`);
		const source = [
			'if(({}).adoptionMutation!==undefined) throw new Error("state leak"); Object.prototype.adoptionMutation=1; return 0;',
			'throw new Error("fixture-error"); return null;',
			'while(true){}',
			'while(true){}',
		][kind];
		const result = await h.evaluate(`(async()=>{
			const pending=window.__adoption.run(${JSON.stringify(source)});
			${kind === 3 ? 'window.__adoption.cancel();' : ''}
			const result=await pending;
			return {status:result.status,active:window.__adoption.isRunning()};
		})()`);
		outcomes.push({ kind, ...result });
	};
	try {
		// Warm the same host/settings/editor/sample caches included in the post-close measurement.
		await modalCycle();
		for (let i = 0; i < 10; i++) await runCase(i);
		checkpoints.push(await settled('warmup'));
		for (let i = 0; i < 100; i++) {
			await runCase(i);
			if ([20, 60, 100].includes(i + 1)) checkpoints.push(await settled(`run-${i + 1}`));
		}
		for (let i = 0; i < 20; i++) {
			await modalCycle();
		}
		checkpoints.push(await settled('closed'));
	} finally {
		clearInterval(sampler);
		await pendingSample;
		await h.evaluate(`(()=>{window.__adoption.cancel();return null})()`);
	}
	const series = checkpoints.filter((row) => row.label.startsWith('run-'));
	const drift = (key) => Math.max(...series.map((row) => row[key])) - Math.min(...series.map((row) => row[key]));
	const baseline = checkpoints[0],
		closed = checkpoints.at(-1);
	h.check(
		'100 repeated success/error/timeout/cancel runs dispose their worker',
		outcomes.every(
			(row) =>
				row.status === ['success', 'expression-error', 'timeout', 'cancelled'][row.kind] &&
				row.active === false,
		),
	);
	h.check('memory measurement sampling is complete', !samplingError);
	h.check(
		'settled renderer RSS and host heap stay within planned drift limits',
		drift('rss') <= 32 * 1024 * 1024 &&
			drift('heap') <= 8 * 1024 * 1024 &&
			closed.rss - baseline.rss <= 32 * 1024 * 1024 &&
			closed.heap - baseline.heap <= 8 * 1024 * 1024,
	);
	await writeFile(
		join(root, 'mapping-preview-memory.json'),
		JSON.stringify(
			{
				pid: capability.pid,
				samplingMs: 100,
				peakRss,
				samplingError,
				checkpoints,
				outcomes,
				note: 'Measured envelope, not an absolute host/WASM memory-security guarantee.',
			},
			null,
			2,
		),
	);
	await h.evaluate(`(()=>{window.__adoption.cancel();delete window.__adoption;return null})()`);
}
