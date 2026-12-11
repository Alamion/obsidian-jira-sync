import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { assessDelivery, validateCandidate, readNativeEvidence, fetchCatalog, registryUrl, appendEvidence } from '../../scripts/verify-obsidian-delivery.mjs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const scratch = fileURLToPath(new URL('../../tmp/', import.meta.url));

const now = '2026-12-11T00:10:00.000Z';
const candidate = {
	pluginId: 'jira-sync', targetVersion: '1.10.0', minAppVersion: '1.10.1',
	tagCommit: 'a'.repeat(40), publishedAt: '2026-12-11T00:00:00.000Z',
	assets: { 'main.js': 'a'.repeat(64), 'styles.css': 'b'.repeat(64), 'manifest.json': 'c'.repeat(64) },
};
const observation = () => ({
	catalog: { source: registryUrl, observedAt: now, records: [{ id: 'jira-sync', repo: 'alamion/obsidian-jira-sync' }] },
	page: { source: 'https://community.obsidian.md/plugins/jira-sync', pluginId: 'jira-sync', observedAt: now, installEnabled: true, reviewDecision: 'risks' },
	native: {
		source: 'obsidian-community-plugins', method: 'standard-ui-install', pluginId: 'jira-sync',
		cleanBefore: true, pluginEnabled: false, observedAt: now, obsidianVersion: '1.12.7',
		startedAt: '2026-12-11T00:08:00.000Z', finishedAt: now,
		manifest: { id: 'jira-sync', version: '1.10.0', minAppVersion: '1.10.1' },
		assets: { ...candidate.assets },
	},
});
test('only official listing + enabled install + exact native disabled install confirms delivery', () => {
	const result = assessDelivery(candidate, observation(), now);
	assert.equal(result.status, 'confirmed');
	assert.deepEqual(result.gates, { listing: 'pass', native: 'pass' });
	assert.equal(result.tagCommit, candidate.tagCommit);
	assert(result.nextAction.includes('standard Obsidian'));
});
for (const [name, mutate, status, reason] of [
	['absent registry entry is not rejection', o => o.catalog.records = [], 'pending', 'not-listed'],
	['disabled web installation is not success', o => o.page.installEnabled = false, 'pending', 'installation-disabled'],
	['GitHub version without native install is insufficient', o => delete o.native, 'pending', 'native-install-not-run'],
	['old installed version is pending, not a hash anomaly', o => { o.native.manifest.version = '1.9.0'; o.native.assets = {}; }, 'pending', 'old-version'],
	['unexpected higher version blocks', o => o.native.manifest.version = '2.0.0', 'check-error', 'unexpected-installed-version'],
	['exact version with wrong bytes blocks', o => o.native.assets['main.js'] = 'f'.repeat(64), 'check-error', 'asset-hash-mismatch'],
	['wrong plugin ID blocks', o => o.native.manifest.id = 'other', 'check-error', 'installed-id-mismatch'],
	['changed minimum host blocks', o => o.native.manifest.minAppVersion = '1.12.0', 'check-error', 'minimum-host-mismatch'],
	['sideload cannot confirm', o => o.native.method = 'sideload', 'check-error', 'invalid-native-evidence'],
	['working profile cannot confirm', o => o.native.cleanBefore = false, 'check-error', 'invalid-native-evidence'],
	['enabled plugin cannot confirm', o => o.native.pluginEnabled = true, 'check-error', 'invalid-native-evidence'],
	['native phase beyond 5 minutes blocks', o => o.native.startedAt = '2026-12-11T00:01:00Z', 'check-error', 'invalid-native-evidence'],
	['readback predating installation cannot confirm', o => o.native.observedAt = '2026-12-11T00:09:00Z', 'check-error', 'invalid-native-evidence'],
	['host below minimum cannot confirm', o => o.native.obsidianVersion = '1.9.9', 'check-error', 'unsupported-native-host'],
	['explicit official rejection only', o => o.page.reviewDecision = 'rejected', 'rejected', 'explicit-official-rejection'],
	['unknown review schema does not guess', o => o.page.reviewDecision = 'great', 'check-error', 'invalid-page-evidence'],
	['auth/handoff is typed verification failure', o => o.error = 'native-auth-handoff', 'check-error', 'native-auth-handoff'],
	['API schema error does not become success', o => o.catalog.records = {}, 'check-error', 'invalid-catalog-evidence'],
	['duplicate identity blocks', o => o.catalog.records.push(o.catalog.records[0]), 'check-error', 'duplicate-plugin-id'],
	['mirror catalog cannot confirm', o => o.catalog.source = 'https://mirror.invalid/list', 'check-error', 'invalid-catalog-evidence'],
	['wrong official page cannot confirm', o => o.page.source += '-other', 'check-error', 'invalid-page-evidence'],
	['stale page cannot confirm', o => o.page.observedAt = '2026-12-10T00:00:00Z', 'check-error', 'invalid-page-evidence'],
	['future page cannot confirm', o => o.page.observedAt = '2026-12-12T00:00:00Z', 'check-error', 'invalid-page-evidence'],
]) test(name, () => {
	const o = observation(); mutate(o);
	const result = assessDelivery(candidate, o, now);
	assert.equal(result.status, status);
	assert.equal(result.reason, reason);
	assert(result.nextAction);
});
test('deadline is bounded; a later explicit successful check can confirm without auto resubmission', () => {
	const later = '2026-12-12T00:10:00.000Z', o = observation();
	o.catalog.observedAt = o.page.observedAt = later;
	delete o.native;
	assert.equal(assessDelivery(candidate, o, later).status, 'blocked');
	const n = observation().native;
	n.observedAt = n.finishedAt = later; n.startedAt = '2026-12-12T00:08:00Z'; o.native = n;
	assert.equal(assessDelivery(candidate, o, later).status, 'confirmed');
});
test('invalid candidate/version/assets/time are not accepted', () => {
	assert.throws(() => validateCandidate({ ...candidate, assets: {} }), /invalid-candidate/);
	assert.throws(() => validateCandidate({ ...candidate, assets: { ...candidate.assets, extra: 'd'.repeat(64) } }), /invalid-candidate/);
	assert.throws(() => validateCandidate({ ...candidate, tagCommit: 'master' }), /invalid-candidate/);
	assert.throws(() => assessDelivery(candidate, observation(), '2026-01-01T00:00:00Z'), /invalid-check-time/);
});
test('catalog acquisition retries transport only once; never retries HTTP/WAF or malformed JSON', async () => {
	let count = 0;
	const ok = await fetchCatalog(async (url, options) => {
		assert.equal(url, registryUrl); assert.equal(options.method, 'GET'); assert(options.signal);
		if (++count === 1) throw Error('offline');
		return { ok: true, json: async () => [] };
	});
	assert.equal(count, 2); assert.deepEqual(ok.records, []);
	count = 0;
	await assert.rejects(fetchCatalog(async () => { count++; return { ok: false, status: 403 }; }), /catalog-http-403/);
	assert.equal(count, 1);
	count = 0;
	await assert.rejects(fetchCatalog(async () => { count++; throw Error('offline'); }), /catalog-transport-failure/);
	assert.equal(count, 2);
	await assert.rejects(fetchCatalog(async () => ({ ok: true, json: async () => ({}) })), /invalid-catalog-json/);
});
test('native readback uses live configDir, hashes actual bytes and checks the disabled plugin list', async () => {
	await mkdir(scratch, { recursive: true });
	const vaultPath = await mkdtemp(join(scratch, 'jira-delivery-'));
	try {
		const configDir = '.custom-config', path = join(vaultPath, configDir, 'plugins', 'jira-sync');
		await mkdir(path, { recursive: true });
		const manifest = JSON.stringify(observation().native.manifest);
		for (const [name, text] of [['main.js', 'actual main'], ['styles.css', 'actual style'], ['manifest.json', manifest]])
			await writeFile(join(path, name), text);
		await writeFile(join(vaultPath, configDir, 'community-plugins.json'), '[]');
		const proof = { ...observation().native, vaultPath, configDir, assets: { 'main.js': 'fake' } };
		const readback = await readNativeEvidence(proof);
		assert.equal(readback.assets['main.js'], createHash('sha256').update('actual main').digest('hex'));
		assert.equal(readback.pluginEnabled, false);
		assert.equal(readback.vaultPath, undefined);
		assert.equal(readback.configDir, undefined);
		await writeFile(join(vaultPath, configDir, 'community-plugins.json'), '["jira-sync"]');
		assert.equal((await readNativeEvidence(proof)).pluginEnabled, true);
		await assert.rejects(readNativeEvidence({ ...proof, configDir: '../escape' }), /invalid-native-path/);
	} finally { await rm(vaultPath, { recursive: true, force: true }); }
});
test('evidence append retains history and refuses stale/concurrent replacement', async () => {
	await mkdir(scratch, { recursive: true });
	const directory = await mkdtemp(join(scratch, 'jira-delivery-history-'));
	try {
		const path = join(directory, 'history.json'), first = assessDelivery(candidate, observation(), now);
		await appendEvidence(path, [], first);
		await assert.rejects(appendEvidence(path, [], first), /concurrent-history-change/);
		assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), [first]);
		await appendEvidence(path, [first], { ...first, status: 'pending' });
		assert.equal(JSON.parse(await readFile(path, 'utf8')).length, 2);
	} finally { await rm(directory, { recursive: true, force: true }); }
});
test('CLI rejects version/history/rate violations before contacting the store and preserves evidence', async () => {
	await mkdir(scratch, { recursive: true });
	const directory = await mkdtemp(join(scratch, 'jira-delivery-cli-'));
	try {
		const input = join(directory, 'candidate.json'), output = join(directory, 'history.json');
		await writeFile(input, JSON.stringify(candidate));
		const run = extra => spawnSync(process.execPath, [
			fileURLToPath(new URL('../../scripts/verify-obsidian-delivery.mjs', import.meta.url)),
			'--candidate', input, '--page', join(directory, 'missing-page.json'), '--output', output, ...extra,
		], { encoding: 'utf8', timeout: 5000 });
		let result = run(['--version', '1.9.0']);
		assert.equal(result.status, 2); assert.match(result.stderr, /requested-version-mismatch/);
		const first = assessDelivery(candidate, observation(), now);
		const tooSoon = [{ ...first, nextCheckNotBefore: '2999-01-01T00:00:00Z' }];
		await writeFile(output, JSON.stringify(tooSoon));
		result = run([]);
		assert.equal(result.status, 2); assert.match(result.stderr, /check-too-soon/);
		assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), tooSoon);
		await writeFile(output, JSON.stringify([{ ...first, tagCommit: 'b'.repeat(40) }]));
		result = run([]);
		assert.equal(result.status, 2); assert.match(result.stderr, /history-identity-mismatch/);
		await writeFile(output, '{');
		result = run([]);
		assert.equal(result.status, 2); assert.match(result.stderr, /invalid-existing-history/);
	} finally { await rm(directory, { recursive: true, force: true }); }
});
