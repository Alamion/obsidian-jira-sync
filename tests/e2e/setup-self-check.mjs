import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'yaml';
import { assertLoopbackUrl, startFakeJira } from './fake-jira.mjs';
import { generateFixtures } from './fixtures/board/generate.mjs';

test('fake Jira refuses non-loopback configuration before opening a socket', async () => {
	for (const host of ['0.0.0.0', '192.0.2.1', '::', 'example.invalid'])
		await assert.rejects(startFakeJira({ host }), /127\.0\.0\.1/);
	for (const value of [
		'https://example.invalid',
		'http://192.0.2.1',
		'http://user:secret@127.0.0.1',
		'http://127.0.0.1/?token=secret',
	])
		assert.throws(() => assertLoopbackUrl(value));
	assert.equal(assertLoopbackUrl('http://127.0.0.1:19090/jira-a').pathname, '/jira-a');
});

test('seeded fixtures are deterministic, complete and parseable without launching any app or server', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'jira-board-self-check-'));
	try {
		const first = join(directory, 'first');
		const second = join(directory, 'second');
		const manifest = await generateFixtures(first);
		assert.deepEqual(await generateFixtures(second), manifest);
		async function compare(relative = '') {
			for (const entry of await readdir(join(first, relative), { withFileTypes: true })) {
				const path = join(relative, entry.name);
				if (entry.isDirectory()) await compare(path);
				else {
					const content = await readFile(join(first, path), 'utf8');
					assert.equal(await readFile(join(second, path), 'utf8'), content, path);
					if (entry.name.endsWith('.base')) {
						const config = parse(content);
						assert.equal(config.views[0].type, 'jira-kanban');
						assert.equal(JSON.parse(config.views[0].jiraKanban).schemaVersion, 1);
					} else if (entry.name.endsWith('.md')) {
						const frontmatter = /^---\n([\s\S]*?)\n---/.exec(content);
						if (frontmatter) parse(frontmatter[1]);
					}
				}
			}
		}
		await compare();
		assert.equal(manifest.datasets.hierarchy.count, 7);
		assert.equal(manifest.datasets.me.count, 120);
		assert.equal(manifest.datasets['performance-flat'].count, 300);
		assert.equal(manifest.datasets['performance-nested'].count, 300);
		const settings = JSON.parse(await readFile(join(first, '.obsidian/plugins/jira-sync/data.json'), 'utf8'));
		assert.equal(settings.connections.length, 2);
		for (const connection of settings.connections) assertLoopbackUrl(connection.jiraUrl);
		await assert.rejects(generateFixtures(join(directory, 'bad'), { jiraUrl: 'https://example.invalid' }));
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});
