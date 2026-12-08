import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildProbe } from './build.mjs';

const { out } = await buildProbe();
const moduleUrl = pathToFileURL(resolve(out, 'guest.mjs')).href;
const reference = await import(pathToFileURL(resolve(out, 'helpers.mjs')));
const input = { issue: { fields: { summary: 'Example', count: 0, flag: false } }, api_version: '3', data_source: {} };
function run(requests, timeout = 5000) {
	return new Promise((resolveResult, reject) => {
		const results = [];
		const worker = new Worker(new URL('./node-runner.mjs', import.meta.url), {
			workerData: { moduleUrl, requests },
		});
		const timer = setTimeout(() => {
			void worker.terminate();
			resolveResult([...results, { status: 'watchdog' }]);
		}, timeout);
		worker.on('message', (result) => {
			results.push(result);
			if (results.length === requests.length) {
				clearTimeout(timer);
				void worker.terminate();
				resolveResult(results);
			}
		});
		worker.on('error', (error) => {
			clearTimeout(timer);
			void worker.terminate();
			reject(error);
		});
	});
}
const request = (source) => ({ source, input, direction: 'fromJira' });
function decode(tag) {
	if (tag.kind === 'undefined') return undefined;
	if (tag.kind === 'null') return null;
	if (tag.kind === 'array') return tag.value.map(([, value]) => decode(value));
	if (tag.kind === 'object') return Object.fromEntries(tag.value.map(([key, value]) => [key, decode(value)]));
	return tag.value;
}

for (const [source, expected] of [
	['(issue) => issue.fields.summary', 'Example'],
	['issue.fields.count', 0],
	['issue.fields.flag', false],
	['null', null],
	['undefined', undefined],
	['""', ''],
	['({a:[0,false,null]})', { a: [0, false, null] }],
	['Function("return typeof process")()', 'undefined'],
	['({}).constructor.constructor("return typeof require")()', 'undefined'],
	[
		'[typeof fetch,typeof WebSocket,typeof document,typeof app,typeof process,typeof require,typeof XMLHttpRequest].join(",")',
		'undefined,undefined,undefined,undefined,undefined,undefined,undefined',
	],
]) {
	test(`bounded guest evaluates ${source.slice(0, 65)}`, async () => {
		const [result] = await run([request(source)]);
		assert.equal(result.status, 'success', JSON.stringify(result));
		assert.deepEqual(decode(result.output), expected);
	});
}
for (const [name, value] of [
	['jiraToMarkdown', 'h1. Heading\n*bold*'],
	['markdownToJira', '# Heading\n**bold**'],
	['markdownToAdf', '# Heading\ntext **bold**'],
	[
		'adfToMarkdown',
		{ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] },
	],
]) {
	test(`helper parity: ${name}`, async () => {
		const [result] = await run([request(`${name}(${JSON.stringify(value)})`)]);
		assert.equal(result.status, 'success', JSON.stringify(result));
		assert.deepEqual(decode(result.output), reference[name](value));
	});
}
for (const [name, source, statuses] of [
	['syntax', '(issue) => {', ['expression-error']],
	['throw', '(() => { throw new Error("Example failure") })()', ['expression-error']],
	['loop', '(() => {while(true){} })()', ['timeout']],
	['stack', '(() => { function f(){return f()} return f() })()', ['expression-error']],
	['heap', 'Array(100000000).fill("x")', ['memory-limit', 'expression-error']],
	['output', '"x".repeat(300000)', ['output-limit']],
	['nodes', 'Array(11000).fill(0)', ['output-limit']],
	['cycle', '(() => {let x={};x.x=x;return x})()', ['unsupported-output']],
	['accessor', '({get x(){return 1}})', ['unsupported-output']],
	['promise', 'Promise.resolve(1)', ['unsupported-output']],
	['import', 'import("node:fs")', ['unsupported-output']],
	['regex', '/(a+)+$/.test("a".repeat(40)+"!")', ['timeout', 'watchdog']],
]) {
	test(`hostile case: ${name}`, async () => {
		const [result] = await run([request(source)]);
		assert(statuses.includes(result.status), JSON.stringify(result));
	});
}
test('input/source preflight and fresh context per execution', async () => {
	const results = await run([
		request('x'.repeat(65537)),
		{ ...request('1'), input: { value: 'x'.repeat(2 * 1024 * 1024) } },
		request('Object.prototype.probe = 9'),
		request('({}).probe'),
	]);
	assert.equal(results[0].status, 'unsupported-input');
	assert.equal(results[1].status, 'unsupported-input');
	assert.equal(results[2].status, 'success');
	assert.equal(results[3].status, 'success');
	assert.equal(decode(results[3].output), undefined);
});
test('toJira uses explicit selected value and api version', async () => {
	const [result] = await run([
		{
			source: '(value, api_version) => ({value,api_version})',
			direction: 'toJira',
			input: { value: 42, api_version: '2' },
		},
	]);
	assert.equal(result.status, 'success', JSON.stringify(result));
	assert.deepEqual(decode(result.output), { value: 42, api_version: '2' });
});
