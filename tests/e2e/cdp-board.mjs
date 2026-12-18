#!/usr/bin/env node
import { readFile, writeFile, mkdir, access, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import { connect } from './cdp-client.mjs';
import { createBoardHelpers } from './board/helpers.mjs';
import { assertLoopbackUrl } from './fake-jira.mjs';

// Existing V1 compatibility/fault scenarios plus every discovered production V2 suite.
const stories = [
	'us1',
	'us2',
	'us3',
	'us3-pending',
	'us3-source',
	'us3-transport',
	'us3-restart',
	'ordinary-import',
	'ordinary-review',
];
const suiteDirectory = join(dirname(fileURLToPath(import.meta.url)), 'board');
export async function boardSuites() {
	const dynamic = (await readdir(suiteDirectory))
		.filter((name) => /^v2-[a-z0-9-]+\.mjs$/.test(name))
		.map((name) => name.slice(0, -4))
		.sort();
	return [...stories, ...dynamic];
}
const exists = async (path) => {
	try {
		await access(path);
		return true;
	} catch (error) {
		if (error.code === 'ENOENT') return false;
		throw error;
	}
};

async function captureScreenshot(client, shotPath) {
	const shot = await client.send('Page.captureScreenshot', { format: 'png' });
	if (!shot?.data) throw new Error('Empty screenshot');
	await mkdir(dirname(shotPath), { recursive: true });
	await writeFile(shotPath, Buffer.from(shot.data, 'base64'));
}
async function captureLedger(jiraOrigin, reportPath) {
	const response = await fetch(`${jiraOrigin}/__ledger`, { redirect: 'error' });
	if (!response.ok) throw new Error('Ledger unavailable');
	await mkdir(dirname(reportPath), { recursive: true });
	await writeFile(join(dirname(reportPath), 'request-ledger.json'), JSON.stringify(await response.json(), null, 2));
}

async function setup(helpers, { vaultPath, jiraOrigin }) {
	await helpers.waitFor(`Boolean(app.plugins?.plugins['jira-sync'])`, 30000);
	helpers.check(
		'plugin is loaded',
		await helpers.evaluate(`app.plugins.plugins['jira-sync'].manifest.id === 'jira-sync'`),
	);
	helpers.check(
		"app uses this run's vault",
		(await helpers.evaluate('app.vault.adapter.getBasePath()')) === vaultPath,
	);
	const ledger = await helpers.ledger();
	helpers.check('fake Jira ledger is reachable', Array.isArray(ledger));
	const manifest = JSON.parse(await readFile(join(vaultPath, 'fixture-manifest.json'), 'utf8'));
	helpers.check('fixtures target this fake Jira', manifest.jiraOrigin === jiraOrigin);
	const expectedCounts = { hierarchy: 7, me: 120, 'performance-flat': 300, 'performance-nested': 300 };
	for (const [name, count] of Object.entries(expectedCounts))
		helpers.check(`${name} fixture count`, manifest.datasets[name]?.count === count);
	for (const dataset of Object.values(manifest.datasets)) {
		for (const path of [dataset.base, ...dataset.paths]) await access(join(vaultPath, path));
	}
	helpers.check('all fixture notes and bases exist', Object.keys(manifest.datasets).length >= 6);
	const settings = await helpers.readSettings();
	helpers.check(
		'two fixture contexts are configured',
		settings.connections.length === 2 &&
			settings.connections.every((connection) => assertLoopbackUrl(connection.jiraUrl).origin === jiraOrigin),
	);
}

/** Default/all executes compatibility scenarios and all current V2 suites. */
export async function runBoard(args = process.argv.slice(2)) {
	const probes = {
		prototype: '../prototype/kanban-v2.mjs',
		'docs-kanban': '../docs/kanban-showcase.mjs',
		'docs-mapping': '../docs/mapping-showcase.mjs',
		'mapping-authoring': '../prototype/mapping-authoring.mjs',
	};
	const probe = process.env.E2E_DESIGN_PROBE;
	if (probe && !Object.hasOwn(probes, probe)) throw new Error('Unknown design probe');
	const required = probe ? [probe] : await boardSuites();
	const vaultPath = resolve(process.env.E2E_VAULT ?? '/tmp/missing-board-vault');
	const reportPath = process.env.REPORT_PATH ?? '/tmp/obsidian-board-e2e-report.json';
	const shotPath = process.env.SHOT_PATH ?? '/tmp/obsidian-board-e2e-final.png';
	const jiraOrigin = assertLoopbackUrl(process.env.E2E_JIRA_URL ?? 'http://127.0.0.1:19090').origin;
	const port = process.env.CDP_PORT ?? '9223';
	const checks = [];
	const timings = [];
	const report = {
		checks,
		timings,
		selected: [],
		available: [],
		setupOnly: false,
		artifacts: { screenshot: shotPath, ledger: 'request-ledger.json' },
		environment: {
			expectedObsidianVersion: process.env.OBSIDIAN_EXPECTED_VERSION ?? null,
			node: process.version,
			os: `${os.type()} ${os.release()} ${os.arch()}`,
			cpu: os.cpus()[0]?.model,
			cores: os.cpus().length,
			memoryBytes: os.totalmem(),
			viewport: { width: 1440, height: 900, deviceScaleFactor: 1 },
			targetFrameCadenceHz: 60,
		},
	};
	let helpers;
	let client;
	let activeSuite = 'runner';
	const check = (name, ok, details) => {
		checks.push({ suite: activeSuite, name, ok: ok === true, ...(details === undefined ? {} : { details }) });
		console.log(`${ok === true ? 'ok' : 'FAIL'} [${activeSuite}] ${name}`);
	};
	try {
		let selection;
		for (let index = 0; index < args.length; index++) {
			if (args[index] === '--self-test') selection = ['setup'];
			else if (args[index] === '--suite' && args[index + 1]) selection = args[++index].toLowerCase().split(',');
			else if (args[index].startsWith('--suite=')) selection = args[index].slice(8).toLowerCase().split(',');
			else if (stories.includes(args[index])) selection = [args[index]];
			else throw new Error(`Unknown runner argument: ${args[index]}`);
		}
		for (const story of required)
			if (await exists(join(suiteDirectory, probe ? probes[story] : `${story}.mjs`)))
				report.available.push(story);
		selection ??= required;
		if (selection.includes('all')) selection = required;
		if (!selection.length || selection.some((name) => !['setup', ...required].includes(name)))
			throw new Error('Unknown or empty suite selection');
		selection = [...new Set(selection)];
		report.selected = selection;
		report.setupOnly = selection.every((name) => name === 'setup');
		for (const name of selection)
			if (name !== 'setup' && !report.available.includes(name))
				throw new Error(`Missing required story suite: ${name}`);
		const manifest = JSON.parse(await readFile(join(vaultPath, 'fixture-manifest.json'), 'utf8'));
		report.fixture = { seed: manifest.seed, fieldsPerCard: manifest.fieldsPerCard, nesting: manifest.nesting };
		const health = await fetch(`${jiraOrigin}/__health`, { redirect: 'error' });
		if (!health.ok) throw new Error('Fake Jira health check failed');
		report.environment.latencyMs = (await health.json()).latencyMs;
		client = await connect(port, { timeoutMs: 30000 });
		await client.send('Emulation.setDeviceMetricsOverride', {
			width: Number(process.env.E2E_VIEWPORT_WIDTH ?? 1920),
			height: Number(process.env.E2E_VIEWPORT_HEIGHT ?? 1080),
			deviceScaleFactor: 1,
			mobile: false,
		});
		report.environment.viewport = await client.evaluate(
			'({ width: innerWidth, height: innerHeight, deviceScaleFactor: devicePixelRatio })',
		);
		helpers = await createBoardHelpers(client, {
			jiraUrl: jiraOrigin,
			vaultPath,
			restartDirectory: process.env.E2E_RESTART_DIR,
			port,
			check,
			expectedHostVersion: process.env.OBSIDIAN_EXPECTED_VERSION,
		});
		// The generated vault is fresh. Query/ctime assertions require its actual
		// metadata index, not partially indexed groups observed during startup.
		await helpers.waitFor(
			`app.vault.getMarkdownFiles().every(file=>app.metadataCache.getFileCache(file)!=null)`,
			120000,
		);
		report.environment.app = await helpers.evaluate(
			`({ obsidian: require('electron').ipcRenderer.sendSync('version'), installer: /obsidian\\/([\\d.]+)/i.exec(navigator.userAgent)?.[1] ?? null, electron: /electron\\/([\\d.]+)/i.exec(navigator.userAgent)?.[1] ?? null, chrome: /chrome\\/([\\d.]+)/i.exec(navigator.userAgent)?.[1] ?? null, plugin: app.plugins.plugins['jira-sync']?.manifest.version ?? null })`,
		);
		for (const name of selection) {
			activeSuite = name;
			const startedAt = Date.now();
			const before = checks.length;
			try {
				if (name === 'setup') await setup(helpers, { vaultPath, jiraOrigin });
				else {
					const suite = await import(
						pathToFileURL(join(suiteDirectory, probe ? probes[name] : `${name}.mjs`)).href
					);
					if (typeof suite.run !== 'function') throw new Error(`${name} must export run(helpers, context)`);
					for (const fixture of suite.fixtures ?? []) {
						if (!Object.hasOwn(manifest.datasets, fixture))
							throw new Error(`Missing declared fixture: ${fixture}`);
					}
					await suite.run(helpers, { vaultPath, jiraOrigin, manifest });
				}
				if (checks.length === before) check('suite recorded assertions', false);
			} catch (error) {
				check('suite completed', false, String(error.message).slice(0, 1000));
			}
			timings.push({
				suite: name,
				startedAt,
				elapsedMs: Date.now() - startedAt,
				assertions: checks.length - before,
			});
		}
	} catch (error) {
		check('runner completed', false, String(error.message).slice(0, 1000));
	} finally {
		const current = helpers?.client ?? client;
		if (current) {
			try {
				await captureScreenshot(current, shotPath);
			} catch (error) {
				check('screenshot captured', false, String(error.message).slice(0, 1000));
			}
			current.close();
		}
		try {
			await captureLedger(jiraOrigin, reportPath);
		} catch (error) {
			check('ledger captured', false, String(error.message).slice(0, 1000));
		}
		report.passed = checks.length > 0 && checks.every((entry) => entry.ok);
		await mkdir(dirname(reportPath), { recursive: true });
		await writeFile(reportPath, JSON.stringify(report, null, 2));
		console.log(
			`${checks.filter((entry) => entry.ok).length}/${checks.length} assertions passed; report: ${reportPath}`,
		);
	}
	return report.passed;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	runBoard()
		.then((passed) => {
			if (!passed) process.exitCode = 1;
		})
		.catch((error) => {
			console.error(error.message);
			process.exitCode = 1;
		});
}
