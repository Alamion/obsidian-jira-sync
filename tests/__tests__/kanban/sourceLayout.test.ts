// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { buildMappingPreviewWorker } from '../../../scripts/mapping-preview-build.mjs';

function files(root: string): string[] {
	return readdirSync(root, { withFileTypes: true }).flatMap((item) =>
		item.isDirectory() ? files(join(root, item.name)) : [join(root, item.name)],
	);
}

describe('source ownership and retired paths', () => {
	it('keeps persisted JQL validation independent of its execution adapter', () => {
		const result = buildSync({
			entryPoints: ['src/sync/jqlAdditionConfig.ts'],
			bundle: true,
			write: false,
			metafile: true,
			packages: 'external',
			platform: 'node',
			format: 'cjs',
		});
		expect(Object.keys(result.metafile!.inputs)).toEqual(['src/sync/jqlAdditionConfig.ts']);
		for (const path of ['src/automation/automationStore.ts', 'src/kanban/refreshPreferences.ts']) {
			const source = readFileSync(path, 'utf8');
			expect(source).toContain("from '../sync/jqlAdditionConfig'");
			expect(source).not.toContain("from '../sync/jqlAddition'");
		}
	});
	it('keeps mapping contracts out of the projector/receipt publisher dependency cycle', () => {
		const mapper = readFileSync('src/tools/mapObsidianJiraFields.ts', 'utf8');
		const contract = readFileSync('src/tools/mappingContract.ts', 'utf8');
		const publisher = readFileSync('src/sync/pullEvidence.ts', 'utf8');
		expect(mapper).not.toContain("from '../sync/pullEvidence'");
		expect(contract).not.toMatch(/from ['"].*(?:mapObsidianJiraFields|pullEvidence)['"]/);
		expect(publisher).not.toMatch(/import\s*\{[^}]*\}\s*from ['"].*mapObsidianJiraFields['"]/);
		expect(publisher).toContain('import type { PullCommitReceipt }');
	});
	it('does not let ignored TypeScript emits mask removed or changed modules', () => {
		expect(
			files('src')
				.filter((path) => path.endsWith('.js'))
				.sort(),
		).toEqual(['src/localization/compiler.js', 'src/localization/validator.js']);
		const config = JSON.parse(readFileSync('tsconfig.json', 'utf8'));
		expect(config.compilerOptions.noEmit).toBe(true);
	});
	it('has no unreachable product TS modules except explicitly type-only contracts', async () => {
		const result = buildSync({
			entryPoints: ['src/main.ts'],
			bundle: true,
			write: false,
			metafile: true,
			packages: 'external',
			platform: 'node',
			format: 'cjs',
			target: 'es2018',
		});
		const preview = await buildMappingPreviewWorker();
		const inputs = new Set([...Object.keys(result.metafile!.inputs), ...Object.keys(preview.inputs)]);
		expect(
			Object.keys(preview.inputs)
				.filter((path) => path.startsWith('src/'))
				.sort(),
		).toEqual([
			'src/settings/mappings/preview/guest.ts',
			'src/settings/mappings/preview/helpers.ts',
			'src/settings/mappings/preview/policy.ts',
			'src/settings/mappings/preview/worker.ts',
			'src/tools/markdownHtml.ts',
			'src/tools/markdownToAdf.ts',
			'src/tools/relatedMappingContext.ts',
		]);
		expect(preview.source).toContain('Copyright');
		expect(readFileSync('esbuild.config.mjs', 'utf8')).toContain('embeddedMappingPreview()');
		expect(
			files('src')
				.filter((path) => path.endsWith('.ts') && !inputs.has(path))
				.sort(),
		).toEqual([
			'src/interfaces/index.ts',
			'src/interfaces/kanban.ts',
			'src/interfaces/relatedIssueMapping.ts',
			'src/interfaces/settingsTypes.ts',
		]);
	});
	it('retires spike/cancelled writers and phantom runner entries while retaining current fixtures', () => {
		for (const path of [
			'src/spike/kanbanSpike.ts',
			'src/kanban/config/migrateBoard.ts',
			'src/kanban/creation/JiraCardModal.ts',
			'tests/e2e/run-spike.sh',
			'tests/e2e/cdp-spike.mjs',
			'tests/e2e/fixtures/spike-kanban.base',
			'tests/e2e/experiments/native-view.mjs',
			'tests/e2e/run-design-probes.sh',
			'src/styles/legacy.css',
			'src/styles/kanban/presentation.css',
			'src/styles/accessibility.css',
			'src/settings/components/TestFieldMappingsComponent.ts',
			'src/localization/source/en/settings/tfm.yaml',
			'src/localization/source/ru/settings/tfm.yaml',
		])
			expect(existsSync(path), path).toBe(false);
		const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
		expect(pkg.scripts).not.toHaveProperty('test:e2e:spike');
		const runner = readFileSync('tests/e2e/cdp-board.mjs', 'utf8');
		const suites = /const stories = \[([^\]]+)\]/.exec(runner)![1].matchAll(/'([^']+)'/g);
		for (const [, name] of suites) expect(existsSync(`tests/e2e/board/${name}.mjs`), name).toBe(true);
		expect(runner).not.toMatch(/\.\.\/experiments\//);
		expect(runner).toContain("'mapping-authoring': '../prototype/mapping-authoring.mjs'");
		expect(existsSync('tests/e2e/prototype/mapping-authoring.mjs')).toBe(true);
		expect(readFileSync('src/main.ts', 'utf8')).not.toContain('mapping-authoring');
		expect(files('tests/e2e/fixtures/board/hierarchy')).toHaveLength(7);
	});
});
