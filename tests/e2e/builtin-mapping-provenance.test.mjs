import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { authoredBuiltinCatalog } from '../../scripts/builtin-mapping-provenance.mjs';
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

test('catalog retains authored helper names and both valid directions across production minification', async () => {
	const source = await readFile('src/default/obsidianJiraFieldsMapping.ts', 'utf8');
	const authored = authoredBuiltinCatalog(source);
	assert.equal(authored.length, 19);
	assert.equal(authored.find((entry) => entry.fieldName === 'parent_key').jiraFieldName, 'parent');
	assert.match(authored.find((entry) => entry.fieldName === 'description').toJira, /markdownToAdf/);
	assert.doesNotMatch(authored.find((entry) => entry.fieldName === 'comments').fromJira, /: any|: string/);
	assert.match(authored.find((entry) => entry.fieldName === 'comments').fromJira, /author\?\.displayName \?\?/);
	assert.doesNotMatch(authored.find((entry) => entry.fieldName === 'comments').fromJira, /var _a|void 0/);
	for (const minify of [false, true]) {
		const result = await build({
			stdin: {
				contents: `export {builtinCatalog as catalog} from './src/settings/mappings/builtinCatalog';
					export {validateMappingSyntax as valid, normalizeMappingSource as normalize} from './src/tools/mappingSource';
					export {obsidianJiraFieldMappings as reference} from './src/default/obsidianJiraFieldsMapping';
					export {defaultIssue} from './src/default/defaultIssue';
					export * as helpers from './src/settings/mappings/preview/helpers';`,
				resolveDir: process.cwd(), loader: 'ts',
			},
			bundle: true, write: false, format: 'esm', minify,
			plugins: [builtinMappingProvenance()],
		});
		const module = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
		assert.deepEqual(module.catalog, authored);
		assert.ok(Object.isFrozen(module.catalog));
		for (const entry of module.catalog) {
			assert.ok(Object.isFrozen(entry));
			for (const direction of ['fromJira', 'toJira']) {
				assert.equal(module.valid(entry[direction], direction).isValid, true, `${entry.fieldName}/${direction}`);
				const normalized = module.normalize(entry[direction], direction);
				// Only the fixed authored builtin corpus enters this host reference test.
				const compiled = new Function(...normalized.parameters, 'context', `with(context){${normalized.body}}`);
				for (const api of ['2', '3']) {
					const issue = structuredClone(module.defaultIssue);
					const body = api === '2' ? 'Catalog *example*' : {
						version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Catalog example' }] }],
					};
					issue.fields.description = body;
					issue.fields.comment = { comments: [{ author: { displayName: 'Fixture' }, created: '2026-01-01T10:00:00', body }] };
					const input = direction === 'fromJira' ? issue : 'Catalog **example**';
					assert.deepEqual(compiled(input, api, {}, module.helpers), module.reference[entry.fieldName][direction](input, api, {}), `${entry.fieldName}/${direction}/API${api}`);
				}
			}
		}
	}
	assert.throws(() => authoredBuiltinCatalog('export const obsidianJiraFieldMappings = { ...other };'));
});
