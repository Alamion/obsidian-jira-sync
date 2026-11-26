import { readdir } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Match Obsidian's hidden-directory watch walk: real directories only, not symlink targets. */
export async function inspectVaultLayout(vaultPath, { maximumDirectories = 250, configDir = '.obsidian' } = {}) {
	const root = resolve(vaultPath, configDir);
	const counts = new Map();
	let directoryCount = 0;
	const visit = async (directory) => {
		directoryCount++;
		const parts = relative(root, directory).split('/');
		const owner = parts[0] === 'plugins' && parts[1] ? parts.slice(0, 2).join('/') : parts[0] || '.';
		counts.set(owner, (counts.get(owner) ?? 0) + 1);
		for (const entry of await readdir(directory, { withFileTypes: true }))
			if (entry.isDirectory() && !entry.isSymbolicLink()) await visit(join(directory, entry.name));
	};
	await visit(root);
	return {
		root,
		directoryCount,
		maximumDirectories,
		overBudget: directoryCount > maximumDirectories,
		largestTrees: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10),
	};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	if (process.argv.length !== 3) throw new Error('Usage: node scripts/check-vault-layout.mjs <vault-path>');
	const result = await inspectVaultLayout(process.argv[2]);
	console.log(JSON.stringify(result, null, 2));
	if (result.overBudget) {
		console.error(
			'Large real directory trees under the vault config slow Obsidian startup. Move source checkouts outside the vault; use plugin artifact directories or explicitly approved symlinks.',
		);
		process.exitCode = 1;
	}
}
