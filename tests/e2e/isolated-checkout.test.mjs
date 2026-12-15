import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, copyFile, rm, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';

const root = resolve(import.meta.dirname, '../..');

async function fixture(t) {
	await mkdir(join(root, 'tmp'), { recursive: true });
	const source = await mkdtemp(join(root, 'tmp/isolated-contract-'));
	t.after(() => rm(source, { recursive: true, force: true }));
	await mkdir(join(source, 'tests/e2e'), { recursive: true });
	await mkdir(join(source, 'node_modules'));
	await copyFile(join(root, 'tests/e2e/run-isolated.sh'), join(source, 'tests/e2e/run-isolated.sh'));
	for (const path of ['.env', '.npmrc', 'tests/test-config.local.json', 'tests/e2e/.env.private'])
		await writeFile(join(source, path), 'fictional-secret-sentinel');
	await writeFile(join(source, 'tests/e2e/run-board.sh'), '#!/bin/bash\nexec node tests/e2e/probe.mjs "$@"\n');
	await writeFile(
		join(source, 'tests/e2e/probe.mjs'),
		`import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
let input = '';
for await (const chunk of process.stdin) input += chunk;
console.log(JSON.stringify({
 cwd: process.cwd(), args: process.argv.slice(2), input,
 gitRoot: process.argv[2] === 'space value' ? execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim() : null,
 privateFiles: ['.env','.npmrc','tests/test-config.local.json','tests/e2e/.env.private'].filter(p=>fs.existsSync(p)),
 leakedEnv: ['JIRA_API_TOKEN','E2E_PRIVATE_SECRET','NODE_OPTIONS'].filter(k=>k in process.env),
 integration: process.env.RUN_INTEGRATION_TESTS,
 locale: process.env.E2E_LOCALE
}));
process.exitCode = Number(process.env.E2E_SEED || 0);
`,
	);
	return source;
}

async function run(source, args, extra = {}) {
	return new Promise((resolveResult, reject) => {
		const child = spawn('bash', ['tests/e2e/run-isolated.sh', ...args], {
			cwd: source,
			env: {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				RUN_INTEGRATION_TESTS: 'true',
				JIRA_API_TOKEN: 'fictional-env-sentinel',
				E2E_PRIVATE_SECRET: 'fictional-private-option',
				NODE_OPTIONS: '--trace-warnings',
				E2E_LOCALE: 'ru',
				...extra,
			},
		});
		let stdout = '',
			stderr = '';
		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk) => {
			stderr += chunk;
		});
		child.on('error', reject);
		child.on('close', (code) => resolveResult({ code, stdout, stderr }));
		child.stdin.end('fixture stdin');
	});
}

for (const mode of ['native', 'check']) {
	test(`${mode}: excludes synthetic secrets, sanitizes environment, preserves arguments/stdin and cleans copy`, async (t) => {
		const source = await fixture(t);
		const args =
			mode === 'check' ? ['--check', 'node', 'tests/e2e/probe.mjs', 'space value'] : ['--suite', 'space value'];
		const result = await run(source, args);
		assert.equal(result.code, 0, result.stderr);
		const report = JSON.parse(result.stdout);
		if (mode === 'check') assert.equal(report.gitRoot, report.cwd);
		assert.deepEqual(report.privateFiles, []);
		assert.deepEqual(report.leakedEnv, []);
		assert.equal(report.integration, 'false');
		assert.equal(report.locale, 'ru');
		assert.equal(report.input, 'fixture stdin');
		assert.deepEqual(report.args, mode === 'check' ? ['space value'] : ['--suite', 'space value']);
		await assert.rejects(access(report.cwd));
		assert.equal(await readFile(join(source, 'tests/test-config.local.json'), 'utf8'), 'fictional-secret-sentinel');
	});
}

test('check command failure is propagated and its isolated copy is removed', async (t) => {
	const source = await fixture(t);
	const result = await run(source, ['--check', 'node', 'tests/e2e/probe.mjs'], { E2E_SEED: '7' });
	assert.equal(result.code, 7, result.stderr);
	await assert.rejects(access(JSON.parse(result.stdout).cwd));
});
