#!/usr/bin/env node
// Read-only smoke of the prepared vault. Never dispatches issue mutations.
import { spawn, execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { open, readFile, writeFile, access } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, delay } from '../cdp-client.mjs';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const live = join(root, 'tmp/kanban-v2/live');
const binary = process.env.OBSIDIAN_BIN;
if (!binary) throw new Error('Set OBSIDIAN_BIN to the isolated tested executable');
const port = '9240',
	display = '119';
if (execFileSync('ss', ['-H', '-ltn', `sport = :${port}`], { encoding: 'utf8' }).trim())
	throw new Error('Private CDP port is busy');
for (const path of [`/tmp/.X11-unix/X${display}`, `/tmp/.X${display}-lock`, join(live, 'userdata/SingletonLock')]) {
	try {
		await access(path);
		throw new Error('Private display/profile is already in use');
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
	}
}
const provisioning = JSON.parse(await readFile(join(live, 'provisioning.json'), 'utf8'));
if (provisioning.issues.length !== 2 || provisioning.issues.some((i) => i.phase !== 'created'))
	throw new Error('Incomplete provisioning');
const noteHashes = async () =>
	Promise.all(
		provisioning.issues.map(async ({ key }) =>
			createHash('sha256')
				.update(await readFile(join(live, 'vault/Live', `${key}.md`)))
				.digest('hex'),
		),
	);
const before = await noteHashes();
const children = [];
const log = await open(join(live, 'readonly-host.log'), 'a', 0o600);
const start = (command, args, env = process.env) => {
	const child = spawn(command, args, { env, detached: true, stdio: ['ignore', log.fd, log.fd] });
	child.on('error', () => {});
	children.push(child);
	return child;
};
let client;
try {
	const xvfb = start('Xvfb', [`:${display}`, '-screen', '0', '1920x1080x24', '-nolisten', 'tcp']);
	for (let i = 0; i < 40; i++) {
		try {
			await access(`/tmp/.X11-unix/X${display}`);
			break;
		} catch {
			await delay(100);
		}
	}
	if ((await readFile(`/tmp/.X${display}-lock`, 'utf8')).trim() !== String(xvfb.pid))
		throw new Error('Private display is not owned by this probe');
	const app = start(
		binary,
		[
			'--no-sandbox',
			'--disable-gpu',
			'--disable-dev-shm-usage',
			'--remote-debugging-address=127.0.0.1',
			`--remote-debugging-port=${port}`,
			`--user-data-dir=${join(live, 'userdata')}`,
		],
		{ ...process.env, DISPLAY: `:${display}`, XDG_CONFIG_HOME: join(live, 'config') },
	);
	client = await connect(port, { timeoutMs: 30000 });
	const socket = execFileSync('ss', ['-H', '-ltnp', `sport = :${port}`], { encoding: 'utf8' });
	const owners = [...socket.matchAll(/pid=(\d+)/g)].map((match) => match[1]);
	if (
		!owners.length ||
		owners.some(
			(pid) => execFileSync('ps', ['-o', 'pgid=', '-p', pid], { encoding: 'utf8' }).trim() !== String(app.pid),
		)
	)
		throw new Error('CDP listener is not owned by this app');
	await promisify(execFile)(process.execPath, [join(root, 'tests/e2e/enable-plugins.mjs')], {
		env: { ...process.env, CDP_PORT: port },
		timeout: 40000,
	});
	await client.waitFor(`app.workspace.layoutReady && !!app.plugins.plugins['jira-sync']`, 30000);
	const vault = await client.evaluate('app.vault.adapter.getBasePath()');
	if (vault !== join(live, 'vault')) throw new Error('Wrong app vault');
	await client.evaluate(`app.workspace.openLinkText('Live Jira.base', '', false)`);
	await client.waitFor(
		`document.querySelectorAll('.workspace-leaf.mod-active .jira-kanban-card').length === 2`,
		30000,
	);
	const keys = await client.evaluate(
		`[...document.querySelectorAll('.workspace-leaf.mod-active .jira-kanban-card')].map(e => e.dataset.path).sort()`,
	);
	const expected = provisioning.issues.map(({ key }) => `Live/${key}.md`).sort();
	if (JSON.stringify(keys) !== JSON.stringify(expected)) throw new Error('Unexpected board membership');
	if (JSON.stringify(before) !== JSON.stringify(await noteHashes()))
		throw new Error('Read-only host opening changed a note');
	const screenshot = await client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(live, 'readonly-host.png'), Buffer.from(screenshot.data, 'base64'));
	const report = {
		passed: true,
		kind: 'actual-host-readonly',
		vault: 'tmp/kanban-v2/live/vault',
		exactTwoNotes: true,
		noteBytesUnchanged: true,
		issueMutationsDispatchedByProbe: 0,
		bidirectionalChanges: 'not exercised',
		verifiedAt: new Date().toISOString(),
	};
	await writeFile(join(live, 'readonly-host.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
	console.log(JSON.stringify(report));
} finally {
	client?.close();
	for (const child of children.reverse()) {
		try {
			process.kill(-child.pid, 'SIGTERM');
		} catch {}
		await Promise.race([new Promise((resolve) => child.once('exit', resolve)), delay(1500)]);
		try {
			process.kill(-child.pid, 'SIGKILL');
		} catch {}
	}
	await log.close();
}
