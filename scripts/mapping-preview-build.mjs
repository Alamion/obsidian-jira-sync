import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export async function buildMappingPreviewWorker() {
	const helpers = await build({
		absWorkingDir: root,
		entryPoints: ['src/settings/mappings/preview/helpers.ts'],
		bundle: true,
		write: false,
		metafile: true,
		format: 'iife',
		globalName: '__helpers',
		platform: 'browser',
		target: 'es2018',
		minify: true,
	});
	const helperSource = helpers.outputFiles[0].text;
	const helperRevision = createHash('sha256').update(helperSource).digest('hex');
	const notices = await Promise.all(
		['quickjs-emscripten-core', '@jitl/quickjs-singlefile-browser-release-sync'].map(
			async (name) => `${name} 0.32.0\n${await readFile(resolve(root, 'node_modules', name, 'LICENSE'), 'utf8')}`,
		),
	);
	const worker = await build({
		absWorkingDir: root,
		entryPoints: ['src/settings/mappings/preview/worker.ts'],
		bundle: true,
		write: false,
		metafile: true,
		format: 'iife',
		platform: 'browser',
		target: 'es2018',
		minify: true,
		define: {
			__HELPER_SOURCE__: JSON.stringify(helperSource),
			__MAPPING_HELPER_REVISION__: JSON.stringify(helperRevision),
		},
		banner: {
			js: `/*!\nEmbedded mapping preview dependencies:\n${notices.join('\n\n').replaceAll('*/', '* /')}\n*/`,
		},
	});
	return {
		source: worker.outputFiles[0].text,
		helperSource,
		helperRevision,
		inputs: { ...helpers.metafile.inputs, ...worker.metafile.inputs },
	};
}

export function embeddedMappingPreview() {
	return {
		name: 'embedded-mapping-preview',
		setup(context) {
			context.onLoad({ filter: /[/\\]preview[/\\]embedded\.ts$/ }, async () => {
				const preview = await buildMappingPreviewWorker();
				return {
					contents: `export const previewWorkerSource=${JSON.stringify(preview.source)};\nexport const previewHelperRevision=${JSON.stringify(preview.helperRevision)};`,
					loader: 'js',
					watchFiles: Object.keys(preview.inputs).map((path) => resolve(root, path)),
				};
			});
		},
	};
}
