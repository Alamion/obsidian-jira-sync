#!/usr/bin/env node
/**
 * Mandatory Obsidian scanner preflight: runs the pinned official ESLint/Stylelint
 * rules from tools/obsidian-review and blocks Error, inconclusive, malformed or
 * partial-coverage output. Findings keep the scanner's own severity; nothing here
 * downgrades an Error to a warning.
 *
 * Usage: node scripts/scanner-preflight.mjs [--report <path>] [--eslint|--stylelint]
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolsDir = path.join(root, 'tools', 'obsidian-review');
const SCANNER_VERSION = 'obsidian-scanner-preflight-v1';

/** Directories/files the pinned scanner config ignores (see UPSTREAM.md). */
const IGNORED_DIRS = new Set([
	'node_modules',
	'dist',
	'build',
	'pkg',
	'test-vault',
	'.obsidian',
	'.git',
	'tmp',
	'coverage',
]);
const IGNORED_SEGMENTS = new Set(['tests', '__tests__', '__mocks__', 'mocks', 'scripts', 'testUtils']);
const SOURCE_EXTENSIONS = new Set(['.ts', '.cts', '.mts', '.tsx', '.js', '.jsx']);
const CSS_EXTENSIONS = new Set(['.css']);
const ROOT_ARTIFACTS = new Set(['styles.css', 'main.js', 'manifest.json']);

function relative(file) {
	return path.relative(root, file).split(path.sep).join('/');
}

/** Mirrors the config's ignore rules closely enough to prove full coverage. */
export function listScannableFiles(extensionSet) {
	const files = [];
	const walk = (directory) => {
		for (const entry of readdirSync(directory, { withFileTypes: true })) {
			if (entry.name.startsWith('.') && entry.name !== '.') continue;
			const full = path.join(directory, entry.name);
			if (entry.isDirectory()) {
				if (!IGNORED_DIRS.has(entry.name) && !IGNORED_SEGMENTS.has(entry.name)) walk(full);
				continue;
			}
			if (!entry.isFile()) continue;
			const extension = path.extname(entry.name);
			if (!extensionSet.has(extension)) continue;
			if (IGNORED_SEGMENTS.has(path.basename(directory))) continue;
			if (relative(full) === entry.name && ROOT_ARTIFACTS.has(entry.name)) continue;
			files.push(relative(full));
		}
	};
	walk(root);
	return files.sort();
}

function normaliseEslintMessage(result, message) {
	const ruleId = typeof message.ruleId === 'string' ? message.ruleId : null;
	const fatal = message.fatal === true || ruleId === null;
	return {
		ruleId: fatal ? 'eslint-execution-failure' : ruleId,
		check: 'scanner-eslint',
		severity: fatal ? 'recommendation' : message.severity === 2 ? 'error' : 'warning',
		status: fatal ? 'inconclusive' : 'failed',
		message: typeof message.message === 'string' ? message.message : 'ESLint reported an issue.',
		file: relative(String(result.filePath ?? '')),
		line: typeof message.line === 'number' ? message.line : undefined,
		column: typeof message.column === 'number' ? message.column : undefined,
	};
}

function normaliseStylelintWarning(result, warning) {
	const severity = warning.severity === 'error' ? 'error' : 'warning';
	return {
		ruleId: typeof warning.rule === 'string' ? warning.rule : 'stylelint-unknown-rule',
		check: 'scanner-stylelint',
		severity,
		status: 'failed',
		message: typeof warning.text === 'string' ? warning.text : 'Stylelint reported an issue.',
		file: relative(String(result.source ?? '')),
		line: typeof warning.line === 'number' ? warning.line : undefined,
		column: typeof warning.column === 'number' ? warning.column : undefined,
	};
}

function normaliseStylelintParseError(result, parseError) {
	return {
		ruleId: 'css-parse-error',
		check: 'scanner-stylelint',
		severity: 'error',
		status: 'failed',
		message:
			typeof parseError === 'object' && parseError !== null && typeof parseError.text === 'string'
				? parseError.text
				: 'Stylelint could not parse this stylesheet.',
		file: relative(String(result.source ?? '')),
	};
}

function record(value) {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validEslintRecord(result) {
	if (!record(result) || typeof result.filePath !== 'string' || !result.filePath || !Array.isArray(result.messages))
		return false;
	if (
		!result.messages.every(
			(message) =>
				record(message) &&
				typeof message.message === 'string' &&
				[1, 2].includes(message.severity) &&
				(message.ruleId === null || typeof message.ruleId === 'string') &&
				(message.fatal === undefined || typeof message.fatal === 'boolean'),
		)
	)
		return false;
	const actual = {
		errorCount: result.messages.filter((message) => message.severity === 2).length,
		warningCount: result.messages.filter((message) => message.severity === 1).length,
		fatalErrorCount: result.messages.filter((message) => message.fatal === true).length,
	};
	return Object.entries(actual).every(([key, count]) => result[key] === undefined || result[key] === count);
}

function validStylelintRecord(result) {
	return (
		record(result) &&
		typeof result.source === 'string' &&
		!!result.source &&
		Array.isArray(result.warnings) &&
		result.warnings.every(
			(warning) =>
				record(warning) &&
				typeof warning.rule === 'string' &&
				typeof warning.text === 'string' &&
				['error', 'warning'].includes(warning.severity),
		) &&
		Array.isArray(result.parseErrors) &&
		result.parseErrors.every(
			(error) => typeof error === 'string' || (record(error) && typeof error.text === 'string'),
		) &&
		(result.errored === undefined ||
			(typeof result.errored === 'boolean' &&
				(!result.errored ||
					result.parseErrors.length > 0 ||
					result.warnings.some((warning) => warning.severity === 'error')))) &&
		(result.invalidOptionWarnings === undefined ||
			(Array.isArray(result.invalidOptionWarnings) && result.invalidOptionWarnings.length === 0)) &&
		(result.ignored === undefined || result.ignored === false)
	);
}

/**
 * Pure evaluation of raw scanner output. Exported for contract fixtures.
 * @param {object} input
 * @param {unknown} input.eslint parsed ESLint JSON output
 * @param {unknown} input.stylelint parsed Stylelint JSON output
 * @param {string[]} [input.eslintCandidates] files the config must cover
 * @param {string[]} [input.stylelintCandidates]
 * @param {number} [input.eslintExitCode]
 * @param {number} [input.stylelintExitCode]
 */
export function evaluateScannerReport(input) {
	const blocking = [];
	const warnings = [];
	const counts = { eslintFiles: 0, stylelintFiles: 0, errors: 0, warnings: 0, inconclusive: 0 };
	const collect = (check, findings) => {
		for (const finding of findings) {
			if (finding.severity === 'error') {
				counts.errors++;
				blocking.push(finding);
			} else if (finding.status === 'inconclusive') {
				counts.inconclusive++;
				blocking.push(finding);
			} else {
				counts.warnings++;
				warnings.push(finding);
			}
		}
	};
	const malformed = (check) =>
		blocking.push({
			ruleId: `${check}-record`,
			check,
			severity: 'recommendation',
			status: 'inconclusive',
			message: 'Scanner returned a malformed or inconsistent file record.',
		});

	if (!Array.isArray(input.eslint)) {
		blocking.push({
			ruleId: 'scanner-eslint-output',
			check: 'scanner-eslint',
			severity: 'recommendation',
			status: 'inconclusive',
			message: 'Scanner ESLint output is missing or not JSON.',
		});
	} else if (input.eslint.length === 0) {
		blocking.push({
			ruleId: 'scanner-eslint-no-files',
			check: 'scanner-eslint',
			severity: 'recommendation',
			status: 'inconclusive',
			message: 'Scanner ESLint linted no files.',
		});
	} else if (!input.eslint.every(validEslintRecord)) {
		malformed('scanner-eslint');
	} else {
		counts.eslintFiles = input.eslint.length;
		collect(
			'scanner-eslint',
			input.eslint.flatMap((result) => result.messages.map((message) => normaliseEslintMessage(result, message))),
		);
		const covered = new Set(input.eslint.map((result) => relative(String(result?.filePath ?? ''))));
		for (const candidate of input.eslintCandidates ?? []) {
			if (!covered.has(candidate))
				blocking.push({
					ruleId: 'scanner-eslint-coverage',
					check: 'scanner-eslint',
					severity: 'recommendation',
					status: 'inconclusive',
					message: `Scanner ESLint did not report on ${candidate}.`,
				});
		}
		if ((input.eslintCandidates ?? []).length === 0) {
			blocking.push({
				ruleId: 'scanner-eslint-no-sources',
				check: 'scanner-eslint',
				severity: 'recommendation',
				status: 'inconclusive',
				message: 'No plugin source files were found to scan.',
			});
		}
	}

	if (!Array.isArray(input.stylelint)) {
		blocking.push({
			ruleId: 'scanner-stylelint-output',
			check: 'scanner-stylelint',
			severity: 'recommendation',
			status: 'inconclusive',
			message: 'Scanner Stylelint output is missing or not JSON.',
		});
	} else if (input.stylelint.length === 0) {
		blocking.push({
			ruleId: 'scanner-stylelint-no-files',
			check: 'scanner-stylelint',
			severity: 'recommendation',
			status: 'inconclusive',
			message: 'Scanner Stylelint linted no files.',
		});
	} else if (!input.stylelint.every(validStylelintRecord)) {
		malformed('scanner-stylelint');
	} else {
		counts.stylelintFiles = input.stylelint.length;
		for (const result of input.stylelint) {
			collect(
				'scanner-stylelint',
				result.warnings.map((warning) => normaliseStylelintWarning(result, warning)),
			);
			collect(
				'scanner-stylelint',
				result.parseErrors.map((error) => normaliseStylelintParseError(result, error)),
			);
		}
		const covered = new Set(input.stylelint.map((result) => relative(String(result?.source ?? ''))));
		for (const candidate of input.stylelintCandidates ?? []) {
			if (!covered.has(candidate))
				blocking.push({
					ruleId: 'scanner-stylelint-coverage',
					check: 'scanner-stylelint',
					severity: 'recommendation',
					status: 'inconclusive',
					message: `Scanner Stylelint did not report on ${candidate}.`,
				});
		}
	}

	if (
		input.eslintExitCode !== undefined &&
		input.eslintExitCode !== 0 &&
		counts.errors === 0 &&
		blocking.length === 0
	)
		blocking.push({
			ruleId: 'scanner-eslint-exit',
			check: 'scanner-eslint',
			severity: 'recommendation',
			status: 'inconclusive',
			message: `Scanner ESLint exited with ${input.eslintExitCode} without usable findings.`,
		});
	if (
		input.stylelintExitCode !== undefined &&
		input.stylelintExitCode !== 0 &&
		counts.errors === 0 &&
		blocking.length === 0
	)
		blocking.push({
			ruleId: 'scanner-stylelint-exit',
			check: 'scanner-stylelint',
			severity: 'recommendation',
			status: 'inconclusive',
			message: `Scanner Stylelint exited with ${input.stylelintExitCode} without usable findings.`,
		});

	counts.inconclusive = blocking.filter((finding) => finding.status === 'inconclusive').length;
	return {
		version: SCANNER_VERSION,
		ok: blocking.length === 0,
		counts,
		blocking,
		warnings,
		eslint: input.eslint,
		stylelint: input.stylelint,
	};
}

function run(command, args, cwd) {
	return new Promise((resolve) => {
		execFile(command, args, { cwd, maxBuffer: 256 * 1024 * 1024, env: process.env }, (error, stdout, stderr) =>
			resolve({ code: error && typeof error.code === 'number' ? error.code : error ? 1 : 0, stdout, stderr }),
		);
	});
}

function parseJson(text) {
	const trimmed = text.trim();
	if (!trimmed) return undefined;
	try {
		return JSON.parse(trimmed);
	} catch {
		return undefined;
	}
}

async function main(argv) {
	const reportFlag = argv.indexOf('--report');
	const reportPath = path.resolve(root, reportFlag >= 0 ? argv[reportFlag + 1] : 'tmp/obsidian-scanner-report.json');
	const eslintOnly = argv.includes('--eslint');
	const stylelintOnly = argv.includes('--stylelint');
	const eslintBin = path.join(toolsDir, 'node_modules', 'eslint', 'bin', 'eslint.js');
	const stylelintBin = path.join(toolsDir, 'node_modules', 'stylelint', 'bin', 'stylelint.mjs');
	const unavailable = [
		['tools dependencies', path.join(toolsDir, 'node_modules')],
		['scanner ESLint config', path.join(toolsDir, 'eslint.config.scanner.mjs')],
		['scanner Stylelint config', path.join(toolsDir, 'stylelint.config.scanner.cjs')],
	].find(([, target]) => !existsSync(target));
	if (unavailable) {
		console.error(`scanner preflight unavailable: ${unavailable[0]} is missing.`);
		console.error('Run: yarn scanner:tools');
		return 2;
	}

	const eslintCandidates = listScannableFiles(SOURCE_EXTENSIONS);
	const stylelintCandidates = listScannableFiles(CSS_EXTENSIONS);
	let eslint, stylelint, eslintResult, stylelintResult;
	const eslintExitCodes = [];
	if (!stylelintOnly) {
		// Type-aware projectService on this TypeScript version grows past the heap when
		// all files share one process; bounded batches keep memory flat and still prove
		// coverage because the candidate list itself is the input.
		const batchSize = 25;
		const merged = [];
		let batchFailure;
		for (let index = 0; index < eslintCandidates.length; index += batchSize) {
			const batch = eslintCandidates.slice(index, index + batchSize);
			const result = await run(
				process.execPath,
				[
					eslintBin,
					'--config',
					path.join(toolsDir, 'eslint.config.scanner.mjs'),
					'--format',
					'json',
					'--no-error-on-unmatched-pattern',
					...batch,
				],
				root,
			);
			eslintExitCodes.push(result.code);
			const parsed = parseJson(result.stdout);
			if (!Array.isArray(parsed)) {
				batchFailure = result;
				break;
			}
			merged.push(...parsed);
		}
		if (batchFailure) {
			eslintResult = batchFailure;
		} else {
			eslint = merged;
			eslintResult = { code: eslintExitCodes.some((code) => code !== 0) ? 1 : 0 };
		}
	}
	if (!eslintOnly) {
		stylelintResult = await run(
			process.execPath,
			[
				stylelintBin,
				...stylelintCandidates,
				'--config',
				path.join(toolsDir, 'stylelint.config.scanner.cjs'),
				'--config-basedir',
				path.join(toolsDir, 'node_modules'),
				'--formatter',
				'json',
			],
			root,
		);
		stylelint = parseJson(stylelintResult.stdout || stylelintResult.stderr);
	}

	const result = evaluateScannerReport({
		eslint,
		stylelint,
		eslintCandidates,
		stylelintCandidates,
		eslintExitCode: eslintResult?.code,
		stylelintExitCode: stylelintResult?.code,
	});
	const report = {
		...result,
		ranAt: new Date().toISOString(),
		eslintExitCode: eslintResult?.code,
		stylelintExitCode: stylelintResult?.code,
		eslintCandidates,
		stylelintCandidates,
	};
	mkdirSync(path.dirname(reportPath), { recursive: true });
	writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

	const { counts } = result;
	console.log(
		`scanner: eslint ${counts.eslintFiles}/${eslintCandidates.length} files, stylelint ${counts.stylelintFiles}/${stylelintCandidates.length} files, ${counts.errors} error(s), ${counts.warnings} warning(s), ${counts.inconclusive} inconclusive`,
	);
	for (const finding of result.blocking)
		console.log(
			`BLOCK [${finding.check}] ${finding.ruleId}: ${finding.message}${finding.file ? ` (${finding.file}${finding.line ? `:${finding.line}` : ''})` : ''}`,
		);
	for (const finding of result.warnings)
		console.log(
			`warn  [${finding.check}] ${finding.ruleId}: ${finding.file}${finding.line ? `:${finding.line}` : ''}`,
		);
	console.log(`report: ${relative(reportPath)}`);
	return result.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
	main(process.argv.slice(2)).then((code) => process.exit(code));
