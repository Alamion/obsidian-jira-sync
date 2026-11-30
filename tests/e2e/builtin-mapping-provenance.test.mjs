import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { builtinMappingProvenance, builtinMappingRevision } from '../../scripts/builtin-mapping-provenance.mjs';

test('builtin provenance survives minifier renaming but tracks authored mapping/helper changes', async () => {
	const outputs = [];
	for (const minify of [false, true]) {
		const result = await build({
			stdin: {
				contents: `import {obsidianJiraFieldMappings as maps,builtinMappingIdentity as id} from './src/default/obsidianJiraFieldsMapping';
					export const signatures=Object.fromEntries(Object.entries(maps).map(([name,m])=>[name,[id(m.fromJira),id(m.toJira)]]));
					export const descriptionSource=maps.description.fromJira.toString();
					export const unknown=id(()=>null);`,
				resolveDir: process.cwd(),
				loader: 'ts',
			},
			bundle: true,
			write: false,
			format: 'esm',
			minify,
			plugins: [builtinMappingProvenance()],
		});
		outputs.push(
			await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64')),
		);
	}
	assert.deepEqual(outputs[0].signatures, outputs[1].signatures);
	assert.notEqual(outputs[0].descriptionSource, outputs[1].descriptionSource);
	assert.match(outputs[0].signatures.description[0], /builtin-mapping-v1/);
	assert.equal(outputs[0].unknown, undefined);
	assert.equal(builtinMappingRevision(['mapping', 'helper']), builtinMappingRevision(['mapping', 'helper']));
	assert.notEqual(
		builtinMappingRevision(['mapping', 'helper']),
		builtinMappingRevision(['changed mapping', 'helper']),
	);
	assert.notEqual(
		builtinMappingRevision(['mapping', 'helper']),
		builtinMappingRevision(['mapping', 'changed helper']),
	);
});
