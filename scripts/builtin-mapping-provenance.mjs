import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

const marker = "/* @builtin-source-revision */ ''";
const catalogMarker = '/* @builtin-catalog */ []';

/** Extract authored arrows without executing them or leaking minified helper names. */
export function authoredBuiltinCatalog(source) {
	const file = ts.createSourceFile('mappings.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	let mappings;
	for (const statement of file.statements)
		if (ts.isVariableStatement(statement))
			for (const declaration of statement.declarationList.declarations)
				if (declaration.name.getText(file) === 'obsidianJiraFieldMappings') mappings = declaration.initializer;
	if (!mappings || !ts.isObjectLiteralExpression(mappings)) throw new Error('Builtin mapping object missing');
	return mappings.properties.map((property) => {
		if (!ts.isPropertyAssignment(property) || !ts.isObjectLiteralExpression(property.initializer))
			throw new Error('Unsupported builtin mapping entry');
		const record = { fieldName: property.name.getText(file), jiraFieldName: '' };
		for (const member of property.initializer.properties) {
			if (!ts.isPropertyAssignment(member)) throw new Error('Unsupported builtin mapping member');
			const name = member.name.getText(file);
			if (name === 'jiraFieldName' && ts.isStringLiteral(member.initializer))
				record.jiraFieldName = member.initializer.text;
			else if (['fromJira', 'toJira'].includes(name) && ts.isArrowFunction(member.initializer)) {
				const output = ts.transpileModule(`const expression = ${member.initializer.getText(file)};`, {
					compilerOptions: { target: ts.ScriptTarget.ESNext, removeComments: true, alwaysStrict: false },
				}).outputText;
				if (!output.startsWith('const expression = ')) throw new Error('Unexpected builtin transpilation');
				record[name] = output.slice('const expression = '.length).trim().replace(/;$/, '');
			} else throw new Error(`Unsupported builtin member: ${name}`);
		}
		if (!record.fromJira || !record.toJira) throw new Error('Builtin direction missing');
		return record;
	});
}

/** Canonical authored sources, never minified helper names or executable wrappers. */
export function builtinMappingRevision(sources) {
	return createHash('sha256').update(JSON.stringify(sources)).digest('hex');
}

export function builtinMappingProvenance() {
	return {
		name: 'builtin-mapping-provenance',
		setup(build) {
			build.onLoad({ filter: /[/\\]mappings[/\\]builtinCatalog\.ts$/ }, async ({ path }) => {
				const mappingPath = resolve(dirname(path), '../../default/obsidianJiraFieldsMapping.ts');
				const [catalog, mappings] = await Promise.all([path, mappingPath].map((file) => readFile(file, 'utf8')));
				if (!catalog.includes(catalogMarker)) throw new Error('Builtin catalog marker missing');
				return {
					contents: catalog.replace(catalogMarker, JSON.stringify(authoredBuiltinCatalog(mappings))),
					loader: 'ts',
					watchFiles: [path, mappingPath],
				};
			});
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
