#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const capturePath = resolve(root, 'tmp/kanban-v2/baseline.json');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const protectedPaths = ['main.js', 'styles.css', 'manifest.json', 'data.json', 'tests/test-config.local.json'];

async function hash(path) {
	try {
		return createHash('sha256')
			.update(await readFile(resolve(root, path)))
			.digest('hex');
	} catch (error) {
		if (error.code === 'ENOENT') return null;
		throw error;
	}
}

async function snapshot() {
	const paths = new Set([
		...git('ls-files', '-z').split('\0').filter(Boolean),
		...git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean),
		...protectedPaths,
	]);
	const hashes = Object.fromEntries(await Promise.all([...paths].sort().map(async (p) => [p, await hash(p)])));
	return {
		schemaVersion: 1,
		capturedAt: new Date().toISOString(),
		head: git('rev-parse', 'HEAD').trim(),
		dirty: git('status', '--porcelain=v1'),
		hashes,
	};
}

const [command, ...args] = process.argv.slice(2);
if (args.length || !['capture', 'compare'].includes(command)) throw new Error('Usage: baseline.mjs capture|compare');
if (command === 'capture') {
	await mkdir(dirname(capturePath), { recursive: true });
	// Exclusive creation prevents accidentally replacing the original pre-change evidence.
	await writeFile(capturePath, JSON.stringify(await snapshot(), null, 2) + '\n', { flag: 'wx', mode: 0o600 });
	console.log(`Baseline captured: ${relative(root, capturePath)} (hashes only; no configuration values)`);
} else {
	const before = JSON.parse(await readFile(capturePath, 'utf8'));
	const after = await snapshot();
	const changed = [...new Set([...Object.keys(before.hashes), ...Object.keys(after.hashes)])].filter(
		(path) => before.hashes[path] !== after.hashes[path],
	);
	console.log(JSON.stringify({ headUnchanged: before.head === after.head, changed }, null, 2));
	if (before.head !== after.head || protectedPaths.some((path) => changed.includes(path))) process.exitCode = 1;
}
