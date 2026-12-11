#!/usr/bin/env node
import { readFile, writeFile, rename, mkdir, open, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const registryUrl = 'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json';
const intervalMs = 30 * 60 * 1000;
const deadlineMs = 24 * 60 * 60 * 1000;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const fail = code => { throw new Error(code); };

export function validateCandidate(candidate) {
	if (!candidate || !/^[a-z0-9][a-z0-9-]*$/.test(candidate.pluginId ?? '') ||
		!/^\d+\.\d+\.\d+$/.test(candidate.targetVersion ?? '') ||
		!/^[a-f0-9]{40}$/.test(candidate.tagCommit ?? '') ||
		!validTime(candidate.publishedAt) || !/^\d+\.\d+\.\d+$/.test(candidate.minAppVersion ?? '') ||
		Object.keys(candidate.assets ?? {}).length !== 3 ||
		!['main.js', 'styles.css', 'manifest.json'].every(name => typeof candidate.assets?.[name] === 'string' && /^[a-f0-9]{64}$/.test(candidate.assets[name])))
		fail('invalid-candidate');
	return candidate;
}

/** Evaluates only explicit observations; a listing/version label never proves delivery. */
export function assessDelivery(candidate, observation, now = new Date().toISOString()) {
	validateCandidate(candidate);
	const checked = Date.parse(now), published = Date.parse(candidate.publishedAt);
	if (!validTime(now) || published > checked) fail('invalid-check-time');
	const base = {
		schemaVersion: 1, pluginId: candidate.pluginId, targetVersion: candidate.targetVersion,
		tagCommit: candidate.tagCommit, publishedAt: candidate.publishedAt, checkedAt: now,
		minAppVersion: candidate.minAppVersion, expectedAssets: candidate.assets,
		deadlineAt: new Date(published + deadlineMs).toISOString(),
		nextCheckNotBefore: new Date(checked + intervalMs).toISOString(),
		sources: [registryUrl, `https://community.obsidian.md/plugins/${candidate.pluginId}`],
		gates: { listing: 'unverified', native: 'not-run' },
	};
	const result = (status, reason, nextAction) => ({
		...base, status, reason, nextAction,
	});
	const pending = reason => checked >= published + deadlineMs
		? result('blocked', reason, 'Review listing/review state manually; a later explicit check is allowed. Do not republish or roll back automatically.')
		: result('pending', reason, 'Recheck no earlier than nextCheckNotBefore; obtain missing official/native evidence.');
	const fresh = value => validTime(value) && Date.parse(value) <= checked &&
		Date.parse(value) >= published && checked - Date.parse(value) <= intervalMs;
	if (observation?.error) return result('check-error', observation.error, 'Resolve the read-only verification failure, then explicitly recheck.');
	const { catalog, page, native } = observation ?? {};
	if (!catalog || catalog.source !== registryUrl || !fresh(catalog.observedAt) ||
		!Array.isArray(catalog.records) || catalog.records.some(row => !row || typeof row.id !== 'string' || typeof row.repo !== 'string'))
		return result('check-error', 'invalid-catalog-evidence', 'Capture the current official native registry; do not substitute a mirror or release page.');
	const rows = catalog.records.filter(row => row.id === candidate.pluginId);
	if (rows.length > 1) return result('check-error', 'duplicate-plugin-id', 'Resolve ambiguous official registry data.');
	if (!page || page.source !== base.sources[1] || page.pluginId !== candidate.pluginId ||
		!fresh(page.observedAt) || typeof page.installEnabled !== 'boolean' ||
		!['none', 'pending', 'risks', 'accepted', 'rejected'].includes(page.reviewDecision))
		return result('check-error', 'invalid-page-evidence', 'Capture the rendered official page, active installation control and explicit review state.');
	if (page.reviewDecision === 'rejected') return result('rejected', 'explicit-official-rejection', 'Inspect the official rejection and agree a correction; no automatic resubmission.');
	base.gates.listing = rows.length === 1 && page.installEnabled ? 'pass' : 'pending';
	if (!rows.length) return pending('not-listed');
	if (!page.installEnabled) return pending('installation-disabled');
	if (!native) return pending('native-install-not-run');
	if (native.error) return result('check-error', native.error, 'Resolve the isolated native installation/readback failure.');
	if (native.source !== 'obsidian-community-plugins' || native.pluginId !== candidate.pluginId ||
		native.method !== 'standard-ui-install' || native.cleanBefore !== true ||
		native.pluginEnabled !== false || !fresh(native.observedAt) ||
		!validTime(native.startedAt) || !fresh(native.finishedAt) ||
		Date.parse(native.startedAt) < published || Date.parse(native.finishedAt) > checked ||
		Date.parse(native.finishedAt) > Date.parse(native.observedAt) ||
		Date.parse(native.finishedAt) < Date.parse(native.startedAt) ||
		Date.parse(native.finishedAt) - Date.parse(native.startedAt) > 5 * 60 * 1000 ||
		typeof native.obsidianVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(native.obsidianVersion))
		return result('check-error', 'invalid-native-evidence', 'Use a fresh isolated Community Plugins installation, keep the plugin disabled and capture native readback.');
	if (native.manifest?.id !== candidate.pluginId) return result('check-error', 'installed-id-mismatch', 'Inspect the installed plugin identity.');
	if (native.manifest.version !== candidate.targetVersion) {
		const parts = v => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null;
		const actual = parts(native.manifest.version), expected = parts(candidate.targetVersion);
		if (!actual) return result('check-error', 'invalid-installed-version', 'Inspect the installed manifest.');
		const order = actual.map((v, i) => Math.sign(v - expected[i])).find(v => v !== 0) ?? 0;
		return order < 0 ? pending('old-version') : result('check-error', 'unexpected-installed-version', 'Review the exact intended release version.');
	}
	if (native.manifest.minAppVersion !== candidate.minAppVersion)
		return result('check-error', 'minimum-host-mismatch', 'Inspect the accepted and installed manifests.');
	const host = native.obsidianVersion.split('.').map(Number);
	const minimum = candidate.minAppVersion.split('.').map(Number);
	if ((host.map((v, i) => Math.sign(v - minimum[i])).find(v => v !== 0) ?? 0) < 0)
		return result('check-error', 'unsupported-native-host', 'Use an actual host meeting the accepted minimum version.');
	if (!Object.keys(candidate.assets).every(name => native.assets?.[name] === candidate.assets[name]))
		return result('check-error', 'asset-hash-mismatch', 'Inspect the installed bytes against accepted published assets; do not retry/rollback automatically.');
	base.gates.native = 'pass';
	base.installed = { version: native.manifest.version, obsidianVersion: native.obsidianVersion, assets: native.assets };
	return result('confirmed', 'exact-native-install-confirmed', 'Exact release is available through the standard Obsidian channel; retain this evidence.');
}

/** Re-reads installed files, never accepts caller-supplied digests as installed proof. */
export async function readNativeEvidence(proof) {
	if (!proof || !isAbsolute(proof.vaultPath ?? '') ||
		typeof proof.configDir !== 'string' || !proof.configDir || isAbsolute(proof.configDir) ||
		proof.configDir.split(/[\\/]/).some(part => !part || part === '.' || part === '..') ||
		!/^[a-z0-9][a-z0-9-]*$/.test(proof.pluginId ?? '')) fail('invalid-native-path');
	const directory = resolve(proof.vaultPath, proof.configDir, 'plugins', proof.pluginId);
	const assets = {};
	let manifest;
	for (const name of ['main.js', 'styles.css', 'manifest.json']) {
		const bytes = await readFile(resolve(directory, name));
		assets[name] = hash(bytes);
		if (name === 'manifest.json') manifest = JSON.parse(bytes.toString('utf8'));
	}
	const enabled = JSON.parse(await readFile(resolve(proof.vaultPath, proof.configDir, 'community-plugins.json'), 'utf8'));
	if (!Array.isArray(enabled)) fail('invalid-enabled-plugin-list');
	const { vaultPath, configDir, ...publicProof } = proof;
	return { ...publicProof, pluginEnabled: enabled.includes(proof.pluginId), assets, manifest };
}

/** One bounded GET, one retry only for transport failures, never HTTP/WAF loops. */
export async function fetchCatalog(fetcher = fetch) {
	for (let attempt = 0; attempt < 2; attempt++) {
		let response;
		try { response = await fetcher(registryUrl, { method: 'GET', signal: AbortSignal.timeout(30000) }); }
		catch { if (attempt === 0) continue; fail('catalog-transport-failure'); }
		if (!response.ok) fail(`catalog-http-${response.status}`);
		const records = await response.json();
		if (!Array.isArray(records)) fail('invalid-catalog-json');
		return { source: registryUrl, observedAt: new Date().toISOString(), records };
	}
}

/** Atomic append with a single writer; never overwrite another check's evidence. */
export async function appendEvidence(path, previous, result) {
	await mkdir(dirname(resolve(path)), { recursive: true });
	const lock = await open(`${path}.lock`, 'wx', 0o600);
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		let current = [];
		try { current = JSON.parse(await readFile(path, 'utf8')); }
		catch (error) { if (error.code !== 'ENOENT') fail('invalid-existing-history'); }
		if (JSON.stringify(current) !== JSON.stringify(previous)) fail('concurrent-history-change');
		await writeFile(temporary, JSON.stringify([...previous, result], null, 2) + '\n', { flag: 'wx', mode: 0o600 });
		await rename(temporary, path);
	} finally {
		await lock.close();
		await unlink(`${path}.lock`);
		await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
	}
}

async function main() {
	const { values } = parseArgs({ options: {
		candidate: { type: 'string' }, page: { type: 'string' }, native: { type: 'string' },
		output: { type: 'string' }, version: { type: 'string' },
	} });
	if (!values.candidate || !values.page || !values.output) fail('Usage: --candidate accepted.json --page official-page.json [--native clean-install-proof.json] --output evidence.json [--version x.y.z]');
	const candidate = validateCandidate(JSON.parse(await readFile(values.candidate, 'utf8')));
	if (values.version && values.version !== candidate.targetVersion) fail('requested-version-mismatch');
	let previous = [];
	try { previous = JSON.parse(await readFile(values.output, 'utf8')); }
	catch (error) { if (error.code !== 'ENOENT') fail('invalid-existing-history'); }
	if (!Array.isArray(previous) || previous.some(row => row.pluginId !== candidate.pluginId ||
		row.targetVersion !== candidate.targetVersion || row.tagCommit !== candidate.tagCommit ||
		row.publishedAt !== candidate.publishedAt || row.minAppVersion !== candidate.minAppVersion ||
		JSON.stringify(row.expectedAssets) !== JSON.stringify(candidate.assets) ||
		!validTime(row.checkedAt) || !validTime(row.nextCheckNotBefore))) fail('history-identity-mismatch');
	if (previous.length >= 200) fail('history-limit-use-new-explicit-evidence-file');
	const last = previous.at(-1), now = new Date().toISOString();
	if (last && Date.parse(now) < Date.parse(last.nextCheckNotBefore)) fail('check-too-soon');
	let observation;
	try {
		observation = { catalog: await fetchCatalog(), page: JSON.parse(await readFile(values.page, 'utf8')) };
		if (values.native) observation.native = await readNativeEvidence(JSON.parse(await readFile(values.native, 'utf8')));
	} catch (error) { observation = { error: /^[a-z][a-z0-9-]+$/.test(error.message) ? error.message : 'source-or-native-readback-failed' }; }
	const result = assessDelivery(candidate, observation, new Date().toISOString());
	await appendEvidence(values.output, previous, result);
	console.log(JSON.stringify(result, null, 2));
	process.exitCode = result.status === 'confirmed' ? 0 : result.status === 'pending' ? 1 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
	main().catch(error => { console.error(error.message); process.exitCode = 2; });
