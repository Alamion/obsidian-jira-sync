import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { embeddedMappingPreview } from '../../../../scripts/mapping-preview-build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
export async function buildProbe(out = resolve(root, 'tmp/005-mapping-probe')) {
	await mkdir(out, { recursive: true });
	const helpers = await build({
		entryPoints: [resolve(here, 'helpers.ts')],
		bundle: true,
		write: false,
		format: 'iife',
		globalName: '__helpers',
		platform: 'browser',
		target: 'es2018',
		minify: true,
	});
	const helperSource = helpers.outputFiles[0].text;
	const reference = await build({
		entryPoints: [resolve(here, 'helpers.ts')],
		bundle: true,
		write: false,
		format: 'esm',
		platform: 'browser',
		target: 'es2018',
	});
	await writeFile(resolve(out, 'helpers.mjs'), reference.outputFiles[0].text);
	const guest = await build({
		entryPoints: [resolve(here, 'guest.mjs')],
		bundle: true,
		write: false,
		format: 'esm',
		platform: 'browser',
		target: 'es2020',
		define: { __HELPER_SOURCE__: JSON.stringify(helperSource) },
	});
	await writeFile(resolve(out, 'guest.mjs'), guest.outputFiles[0].text);
	const worker = await build({
		entryPoints: [resolve(here, 'worker.mjs')],
		bundle: true,
		write: false,
		format: 'iife',
		platform: 'browser',
		target: 'es2020',
		define: { __HELPER_SOURCE__: JSON.stringify(helperSource) },
	});
	const workerSource = worker.outputFiles[0].text;
	await writeFile(resolve(out, 'worker.js'), workerSource);
	const uiPath = resolve(here, 'ui.ts');
	let uiBytes = null;
	try {
		await readFile(uiPath);
		const ui = await build({
			entryPoints: [resolve(here, 'probe-entry.ts')],
			bundle: true,
			write: false,
			format: 'cjs',
			platform: 'browser',
			target: 'es2018',
			external: [
				'obsidian',
				'@codemirror/state',
				'@codemirror/view',
				'@codemirror/language',
				'@codemirror/autocomplete',
				'@codemirror/search',
				'http',
				'https',
			],
			define: { __WORKER_SOURCE__: JSON.stringify(workerSource) },
			plugins: [embeddedMappingPreview()],
		});
		uiBytes = ui.outputFiles[0].contents.length;
		await writeFile(resolve(out, 'ui.js'), ui.outputFiles[0].text);
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
	}
	const manifest = {
		guestBytes: guest.outputFiles[0].contents.length,
		workerBytes: worker.outputFiles[0].contents.length,
		helperBytes: Buffer.byteLength(helperSource),
		uiBytes,
	};
	await writeFile(resolve(out, 'build.json'), JSON.stringify(manifest, null, 2));
	return { out, ...manifest };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
	console.log(JSON.stringify(await buildProbe(), null, 2));
