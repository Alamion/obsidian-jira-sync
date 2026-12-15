import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildMappingPreviewWorker } from '../../scripts/mapping-preview-build.mjs';

const root = resolve(import.meta.dirname, '../..');
await mkdir(join(root, 'tmp'), { recursive: true });
const scratch = await mkdtemp(join(root, 'tmp/related-parity-'));
after(() => rm(scratch, { recursive: true, force: true }));
const production = await buildMappingPreviewWorker();
await build({
	entryPoints: [join(root, 'src/settings/mappings/preview/guest.ts')],
	outfile: join(scratch, 'guest.mjs'),
	bundle: true,
	platform: 'node',
	format: 'esm',
	external: ['quickjs-emscripten-core', '@jitl/quickjs-singlefile-browser-release-sync'],
	define: { __HELPER_SOURCE__: JSON.stringify(production.helperSource) },
});
const guest = await import(pathToFileURL(join(scratch, 'guest.mjs')).href);
const reference = await build({
	entryPoints: [join(root, 'src/tools/relatedMappingContext.ts')],
	bundle: true,
	write: false,
	format: 'esm',
	platform: 'node',
});
const { createRelatedEvaluation } = await import(
	`data:text/javascript;base64,${Buffer.from(reference.outputFiles[0].text).toString('base64')}`
);
const issue = (key, value) => ({ key, fields: { value } });
const ready = (...issues) => ({ state: 'ready', issues, relationsByKey: {} });
const snapshot = (sources) => ({ schemaVersion: 1, policyRevision: 'related-read-v1', sources });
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

// Host reference execution is restricted to these fixed authored functions, never source strings or user input.
const fixtures = [
	[
		'unnamed singleton',
		{ source: ready(issue('SRC-1', 0)) },
		'return related.one()?.fields.value;',
		(ctx) => ctx.one()?.fields.value,
	],
	['empty', { source: ready() }, 'return related.one()?.key ?? "fallback";', (ctx) => ctx.one()?.key ?? 'fallback'],
	[
		'predicate',
		{ source: ready(issue('SRC-1', 1), issue('SRC-2', 2)) },
		'return related.one(i => i.key === "SRC-2").fields.value;',
		(ctx) => ctx.one((i) => i.key === 'SRC-2').fields.value,
	],
	[
		'aggregate',
		{ a: ready(issue('SRC-1', 0)), b: ready(issue('SRC-2', false)) },
		'return [related.all("a")[0].fields.value, related.one("b").fields.value];',
		(ctx) => [ctx.all('a')[0].fields.value, ctx.one('b').fields.value],
	],
	[
		'issue ambiguity',
		{ source: ready(issue('SRC-1', 1), issue('SRC-2', 2)) },
		'return related.one();',
		(ctx) => ctx.one(),
	],
	[
		'source ambiguity caught',
		{ a: ready(), b: ready() },
		'try { related.all(); } catch {} return "no";',
		(ctx) => {
			try {
				ctx.all();
			} catch {}
			return 'no';
		},
	],
	[
		'failed source caught',
		{ a: { state: 'failed', reason: 'http-failed' } },
		'try { related.one(); } catch {} return "no";',
		(ctx) => {
			try {
				ctx.one();
			} catch {}
			return 'no';
		},
	],
	[
		'unused failure',
		{ a: ready(issue('SRC-1', null)), b: { state: 'failed', reason: 'deadline' } },
		'return related.one("a").fields.value;',
		(ctx) => ctx.one('a').fields.value,
	],
	['unknown name', { a: ready() }, 'return related.one("missing");', (ctx) => ctx.one('missing')],
];
for (const [name, sources, body, runReference] of fixtures)
	test(`production guest/runtime parity: ${name}`, async () => {
		const input = snapshot(sources);
		const evaluation = createRelatedEvaluation(input);
		let value, failure;
		try {
			value = runReference(evaluation.context);
			evaluation.assertComplete();
		} catch (error) {
			failure = error.code;
			assert.ok(failure);
		}
		const actual = await guest.runGuest({
			normalizedSource: body,
			direction: 'fromJira',
			input: { related: input, issue: {} },
		});
		assert.equal(actual.status, failure ? 'related-error' : 'success');
		if (failure) assert.equal(actual.relatedFailure, failure);
		else assert.deepEqual(decode(actual.output), value);
		assert.deepEqual(actual.trace, evaluation.trace());
	});
test('production guest retains combined input and source limits', async () => {
	assert.equal((await guest.runGuest({ normalizedSource: 'x'.repeat(65570) })).status, 'unsupported-input');
	assert.equal(
		(await guest.runGuest({ normalizedSource: 'return 1;', input: { related: 'x'.repeat(2 * 1024 * 1024) } }))
			.status,
		'unsupported-input',
	);
});
