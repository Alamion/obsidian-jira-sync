import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const marker = "/* @builtin-source-revision */ ''";

/** Canonical authored sources, never minified helper names or executable wrappers. */
export function builtinMappingRevision(sources) {
	return createHash('sha256').update(JSON.stringify(sources)).digest('hex');
}

export function builtinMappingProvenance() {
	return {
		name: 'builtin-mapping-provenance',
		setup(build) {
			build.onLoad({ filter: /[/\\]obsidianJiraFieldsMapping\.ts$/ }, async ({ path }) => {
				const files = [
					path,
					resolve(dirname(path), '../tools/markdownHtml.ts'),
					resolve(dirname(path), '../tools/markdownToAdf.ts'),
				];
				const sources = await Promise.all(files.map((file) => readFile(file, 'utf8')));
				if (!sources[0].includes(marker)) throw new Error('Builtin mapping provenance marker missing');
				return {
					contents: sources[0].replace(marker, JSON.stringify(builtinMappingRevision(sources))),
					loader: 'ts',
					watchFiles: files,
				};
			});
		},
	};
}
