// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';

function files(root: string): string[] {
	return readdirSync(root, { withFileTypes: true }).flatMap((item) =>
		item.isDirectory() ? files(join(root, item.name)) : [join(root, item.name)],
	);
}

describe('source ownership and retired paths', () => {
	it('does not let ignored TypeScript emits mask removed or changed modules', () => {
		expect(
			files('src')
				.filter((path) => path.endsWith('.js'))
				.sort(),
		).toEqual(['src/localization/compiler.js', 'src/localization/validator.js']);
		const config = JSON.parse(readFileSync('tsconfig.json', 'utf8'));
		expect(config.compilerOptions.noEmit).toBe(true);
	});
	it('has no unreachable product TS modules except explicitly type-only contracts', () => {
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
		const inputs = new Set(Object.keys(result.metafile!.inputs));
		expect(
			files('src')
				.filter((path) => path.endsWith('.ts') && !inputs.has(path))
				.sort(),
		).toEqual(['src/interfaces/index.ts', 'src/interfaces/kanban.ts', 'src/interfaces/settingsTypes.ts']);
	});
	it('retires spike/cancelled writers and phantom runner entries while retaining current fixtures', () => {
		for (const path of [
			'src/spike/kanbanSpike.ts',
			'src/kanban/config/migrateBoard.ts',
			'tests/e2e/run-spike.sh',
			'tests/e2e/cdp-spike.mjs',
			'tests/e2e/fixtures/spike-kanban.base',
			'tests/e2e/experiments/native-view.mjs',
			'tests/e2e/run-design-probes.sh',
			'src/styles/legacy.css',
			'src/styles/kanban/presentation.css',
			'src/styles/accessibility.css',
		])
			expect(existsSync(path), path).toBe(false);
		const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
		expect(pkg.scripts).not.toHaveProperty('test:e2e:spike');
		const runner = readFileSync('tests/e2e/cdp-board.mjs', 'utf8');
		const suites = /const stories = \[([^\]]+)\]/.exec(runner)![1].matchAll(/'([^']+)'/g);
		for (const [, name] of suites) expect(existsSync(`tests/e2e/board/${name}.mjs`), name).toBe(true);
		expect(runner).not.toMatch(/\.\.\/experiments\//);
		expect(files('tests/e2e/fixtures/board/hierarchy')).toHaveLength(7);
	});
});
