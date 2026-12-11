import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('Android fixture reuses a new vault, copies runtime allowlists only and refuses overwrite', async () => {
	await mkdir(resolve('tmp'), { recursive: true });
	const scratch = await mkdtemp(resolve('tmp/android-fixture-contract-'));
	for (const id of ['jira-sync', 'timekeep']) {
		const dir = join(scratch, id);
		await mkdir(dir);
		await writeFile(join(dir, 'manifest.json'), JSON.stringify({ id, version: 'test', minAppVersion: '1.10.1', isDesktopOnly: false }));
		await writeFile(join(dir, 'main.js'), `// ${id} fixture runtime`);
		await writeFile(join(dir, 'styles.css'), `/* ${id} fixture styles */`);
		await writeFile(join(dir, 'data.json'), '{"apiToken":"must-not-transfer"}');
		await writeFile(join(dir, 'private.txt'), 'must-not-transfer');
	}
	const output = join(scratch, 'vault');
	const args = ['tests/e2e/prepare-android-acceptance.mjs', '--plugin-dir', join(scratch, 'jira-sync'), '--timekeep-dir', join(scratch, 'timekeep'), '--output', output];
	const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
	assert.equal(result.status, 0, result.stderr);
	const manifest = JSON.parse(await readFile(join(output, 'device-smoke-manifest.json'), 'utf8'));
	assert.equal(manifest.kind, 'offline-android-acceptance');
	assert.deepEqual(manifest.scale, { mappings: 100, fields: 24, rows: 8, stoppedEntries: 260 });
	assert(!manifest.files.some(file => /private\.txt|timekeep\/data\.json/.test(file.path)));
	const text = await readFile(join(output, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	assert(!text.includes('must-not-transfer'));
	const settings = JSON.parse(text);
	assert.equal(Object.keys(settings.fieldMapping.fieldMappingsStrings).length, 100);
	assert(settings.connections.every(connection => !connection.apiToken && !connection.password && !connection.sessionCookie));
	assert.equal(settings.kanbanDefaults.presentation.cardLayout.rows.length, 8);
	assert.equal(spawnSync(process.execPath, args, { encoding: 'utf8' }).status, 1);
	assert.equal(await readFile(join(output, '.obsidian/plugins/jira-sync/data.json'), 'utf8'), text);
});
