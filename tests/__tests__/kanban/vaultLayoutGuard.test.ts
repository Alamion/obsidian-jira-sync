import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inspectVaultLayout } from '../../../scripts/check-vault-layout.mjs';

const owned: string[] = [];
afterEach(async () => {
	for (const path of owned.splice(0)) await rm(path, { recursive: true, force: true });
});
async function fixture() {
	await mkdir('tmp', { recursive: true });
	const root = await mkdtemp(join(process.cwd(), 'tmp/vault-layout-'));
	owned.push(root);
	const vault = join(root, 'vault');
	await mkdir(join(vault, '.obsidian/plugins/jira-sync'), { recursive: true });
	return { root, vault };
}
describe('development vault startup layout', () => {
	it('rejects a source/dependency tree inside plugin storage, and passes after moving it outside', async () => {
		const { root, vault } = await fixture();
		const source = join(vault, '.obsidian/plugins/source-checkout');
		for (let index = 0; index < 12; index++)
			await mkdir(join(source, `node_modules/package-${index}/src`), { recursive: true });
		await writeFile(join(source, 'uncommitted.ts'), 'preserve me');
		const before = await inspectVaultLayout(vault, { maximumDirectories: 10 });
		expect(before.overBudget).toBe(true);
		expect(before.largestTrees[0][0]).toBe('plugins/source-checkout');
		const destination = join(root, 'public-project');
		await rename(source, destination);
		const after = await inspectVaultLayout(vault, { maximumDirectories: 10 });
		expect(after.overBudget).toBe(false);
	});
	it('does not traverse a plugin symlink, preserving native loading paths without scanning its dependencies', async () => {
		const { root, vault } = await fixture();
		const source = join(root, 'public-project');
		for (let index = 0; index < 12; index++)
			await mkdir(join(source, `node_modules/package-${index}/src`), { recursive: true });
		await symlink(source, join(vault, '.obsidian/plugins/linked-plugin'), 'dir');
		const result = await inspectVaultLayout(vault, { maximumDirectories: 10 });
		expect(result.overBudget).toBe(false);
		expect(result.directoryCount).toBe(3);
	});
});
