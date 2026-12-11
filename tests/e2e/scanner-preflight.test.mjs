import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { evaluateScannerReport, listScannableFiles } from '../../scripts/scanner-preflight.mjs';

const repoPath = (file) => `${process.cwd()}/${file}`;
const eslintResult = (file, messages) => ({ filePath: repoPath(file), messages });
const stylelintResult = (file, warnings = [], parseErrors = []) => ({ source: repoPath(file), warnings, parseErrors });

test('passes with warnings and preserves their original severity', () => {
	const result = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [{ ruleId: 'obsidianmd/no-sample-code', severity: 1, message: 'warn' }])],
		stylelint: [stylelintResult('src/a.css', [{ rule: 'color-named', severity: 'warning', text: 'warn' }])],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
	});
	assert.equal(result.ok, true);
	assert.equal(result.warnings.length, 2);
	assert.deepEqual(
		result.warnings.map((warning) => warning.severity),
		['warning', 'warning'],
	);
	assert.equal(result.counts.errors, 0);
});

test('blocks scanner Errors without downgrading them to warnings', () => {
	const result = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [{ ruleId: 'obsidianmd/regex-lookbehind', severity: 2, message: 'error' }])],
		stylelint: [stylelintResult('src/a.css')],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
	});
	assert.equal(result.ok, false);
	assert.equal(result.blocking.length, 1);
	assert.equal(result.blocking[0].severity, 'error');
	assert.equal(result.blocking[0].ruleId, 'obsidianmd/regex-lookbehind');
});

test('blocks inconclusive/fatal ESLint output even without an Error severity', () => {
	const result = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [{ ruleId: null, severity: 2, message: 'Parsing error', fatal: true }])],
		stylelint: [stylelintResult('src/a.css')],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
	});
	assert.equal(result.ok, false);
	assert.equal(result.blocking[0].status, 'inconclusive');
	assert.equal(result.counts.inconclusive, 1);
});

test('blocks malformed file records and inconsistent scanner error metadata', () => {
	const valid = {
		eslint: [eslintResult('src/a.ts', [])],
		stylelint: [stylelintResult('src/a.css')],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
		eslintExitCode: 0,
		stylelintExitCode: 0,
	};
	for (const item of [
		null,
		{ filePath: repoPath('src/a.ts') },
		{ filePath: repoPath('src/a.ts'), messages: 'broken', errorCount: 3 },
		{ ...eslintResult('src/a.ts', []), errorCount: 1 },
		{ ...eslintResult('src/a.ts', []), fatalErrorCount: 1 },
		{ ...eslintResult('src/a.ts', []), warningCount: '0' },
		eslintResult('src/a.ts', [null]),
		eslintResult('src/a.ts', [{ ruleId: 'rule', severity: 7, message: 'unknown severity' }]),
		eslintResult('src/a.ts', [{ ruleId: 'rule', severity: 2 }]),
	]) {
		const result = evaluateScannerReport({ ...valid, eslint: [item] });
		assert.equal(result.ok, false, JSON.stringify(item));
		assert.equal(result.counts.inconclusive, 1);
	}
	for (const item of [
		null,
		{ source: repoPath('src/a.css') },
		{ ...stylelintResult('src/a.css'), warnings: {} },
		{ ...stylelintResult('src/a.css'), parseErrors: null },
		{ ...stylelintResult('src/a.css'), errored: true },
		{ ...stylelintResult('src/a.css'), invalidOptionWarnings: [{ text: 'invalid config' }] },
		{ ...stylelintResult('src/a.css'), ignored: true },
		stylelintResult('src/a.css', [{ rule: 'rule', text: 'unknown severity', severity: 'fatal' }]),
		stylelintResult('src/a.css', [null]),
	]) {
		const result = evaluateScannerReport({ ...valid, stylelint: [item] });
		assert.equal(result.ok, false, JSON.stringify(item));
		assert.equal(result.counts.inconclusive, 1);
	}
});

test('required scanner CJS files are present and eligible for the Git candidate', () => {
	const files = [
		'tools/obsidian-review/.yarn/releases/yarn-4.10.0.cjs',
		'tools/obsidian-review/stylelint.config.scanner.cjs',
	];
	const candidate = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
		encoding: 'utf8',
	}).split('\0');
	for (const file of files) {
		assert.ok(existsSync(file), `${file} exists`);
		assert.ok(candidate.includes(file), `${file} must survive a normal Git export`);
	}
	assert.ok(!candidate.includes('tools/obsidian-review/.yarn/releases/yarn-stable-temp.cjs'));
	assert.ok(!candidate.includes('tools/obsidian-review/.yarn/install-state.gz'));
});

test('blocks malformed, missing or empty scanner output', () => {
	for (const eslint of [undefined, 'not an array', {}, []]) {
		const result = evaluateScannerReport({
			eslint,
			stylelint: [stylelintResult('src/a.css')],
			eslintCandidates: ['src/a.ts'],
			stylelintCandidates: ['src/a.css'],
		});
		assert.equal(result.ok, false, `expected block for ${JSON.stringify(eslint)}`);
	}
});

test('blocks when a candidate source was not reported (partial coverage)', () => {
	const result = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [])],
		stylelint: [stylelintResult('src/a.css')],
		eslintCandidates: ['src/a.ts', 'src/missing.ts'],
		stylelintCandidates: ['src/a.css'],
	});
	assert.equal(result.ok, false);
	assert.equal(result.blocking[0].ruleId, 'scanner-eslint-coverage');
});

test('blocks Stylelint errors and parse errors, and a non-zero exit without findings', () => {
	const error = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [])],
		stylelint: [stylelintResult('src/a.css', [{ rule: 'unit-no-unknown', severity: 'error', text: 'bad' }])],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
	});
	assert.equal(error.ok, false);
	assert.equal(error.blocking[0].severity, 'error');

	const parse = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [])],
		stylelint: [stylelintResult('src/a.css', [], ['unexpected token'])],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
	});
	assert.equal(parse.ok, false);
	assert.equal(parse.blocking[0].ruleId, 'css-parse-error');

	const exit = evaluateScannerReport({
		eslint: [eslintResult('src/a.ts', [])],
		stylelint: [stylelintResult('src/a.css')],
		eslintCandidates: ['src/a.ts'],
		stylelintCandidates: ['src/a.css'],
		eslintExitCode: 2,
	});
	assert.equal(exit.ok, false);
	assert.equal(exit.blocking[0].ruleId, 'scanner-eslint-exit');
});

test('candidate enumeration matches the scanner config scope', () => {
	const sources = listScannableFiles(new Set(['.ts', '.js']));
	assert.ok(sources.includes('src/main.ts'));
	assert.ok(sources.includes('eslint.config.js'));
	assert.ok(!sources.some((file) => file.startsWith('tests/') || file.startsWith('scripts/')));
	assert.ok(!sources.some((file) => file.endsWith('.mjs')));
});

test('repository contract keeps the pinned scanner wired into both workflows', () => {
	const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
	assert.equal(pkg.scripts['scanner:preflight'], 'node scripts/scanner-preflight.mjs');
	assert.ok(pkg.scripts['scanner:tools']?.includes('tools/obsidian-review'));

	const tools = JSON.parse(readFileSync('tools/obsidian-review/package.json', 'utf8'));
	assert.deepEqual(tools.dependencies, {
		eslint: '9.37.0',
		'eslint-plugin-obsidianmd': '0.4.1',
		stylelint: '17.6.0',
		'stylelint-no-unsupported-browser-features': '8.1.1',
		typescript: '6.0.3',
		'typescript-eslint': '8.61.1',
	});
	assert.ok(existsSync('tools/obsidian-review/yarn.lock'));
	assert.ok(existsSync('tools/obsidian-review/UPSTREAM.md'));
	assert.ok(
		readFileSync('tools/obsidian-review/UPSTREAM.md', 'utf8').includes('8167caed39664214d82c86fdfa32e06d8d55f61d'),
	);

	for (const workflow of ['.github/workflows/check.yml', '.github/workflows/release.yml']) {
		const text = readFileSync(workflow, 'utf8');
		assert.ok(text.includes('scanner:tools'), `${workflow} installs the pinned scanner`);
		assert.ok(text.includes('scanner:preflight'), `${workflow} runs the mandatory scanner gate`);
	}
});

test('the plugin bundle never imports the scanner toolchain', () => {
	for (const file of listScannableFiles(new Set(['.ts']))) {
		if (!file.startsWith('src/')) continue;
		assert.ok(!readFileSync(file, 'utf8').includes('tools/obsidian-review'), `${file} stays runtime-only`);
	}
});
