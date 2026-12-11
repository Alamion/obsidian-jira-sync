#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { prepareDeviceVault } from './prepare-device-vault.mjs';

// Extend the existing new-vault generator; never import a working data.json.
const options = {};
for (let index = 2; index < process.argv.length; index += 2) {
	const key = process.argv[index];
	if (!['--plugin-dir', '--timekeep-dir', '--output'].includes(key) || !process.argv[index + 1] || options[key])
		throw Error('Expected --plugin-dir, --timekeep-dir and a new --output directory');
	options[key] = process.argv[index + 1];
}
for (const key of ['--plugin-dir', '--timekeep-dir', '--output']) if (!options[key]) throw Error(`Missing ${key}`);
const timerRoot = resolve(options['--timekeep-dir']);
const timerManifest = JSON.parse(await readFile(join(timerRoot, 'manifest.json'), 'utf8'));
if (timerManifest.id !== 'timekeep' || timerManifest.isDesktopOnly !== false) throw Error('Expected mobile Timekeep runtime');
for (const name of ['main.js', 'manifest.json', 'styles.css']) if (!(await readFile(join(timerRoot, name))).length) throw Error(`Empty ${name}`);
const prepared = await prepareDeviceVault({ pluginDirectory: options['--plugin-dir'], outputDirectory: options['--output'] });
const root = prepared.output;
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const put = async (path, text) => {
	await mkdir(resolve(root, path, '..'), { recursive: true });
	await writeFile(join(root, path), text);
};
for (const name of ['main.js', 'manifest.json', 'styles.css']) {
	await mkdir(join(root, '.obsidian/plugins/timekeep'), { recursive: true });
	await copyFile(join(timerRoot, name), join(root, '.obsidian/plugins/timekeep', name));
}
await put('.obsidian/community-plugins.json', json(['timekeep', 'jira-sync']));
const settings = JSON.parse(await readFile(join(root, '.obsidian/plugins/jira-sync/data.json'), 'utf8'));
settings.collapsedSections = { connection: false, general: false, fieldMappings: true, fetchIssue: false, statistics: true };
settings.global.issuesFolder = 'Scale';
settings.fieldMapping = {
	fieldMappings: {},
	fieldMappingsStrings: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [
		`scale_mapping_${String(i).padStart(3, '0')}`,
		{ fromJira: `issue.fields.summary\n/* Exact multiline source ${i}: ${'retained source '.repeat(20)} */`, toJira: 'value', jiraFieldName: `customfield_${i}` },
	])),
	enableFieldValidation: true,
};
const layout = {
	titleProperty: 'file.name',
	blocks: Array.from({ length: 24 }, (_, i) => ({
		id: `scale-${i}`, kind: 'text', property: `note.scale_${i}`,
		label: `Field ${i} — representative layout label`, showLabel: true, visible: true, empty: 'indicator',
	})),
	rows: Array.from({ length: 8 }, (_, i) => ({ id: `row-${i}`, blockIds: [0, 1, 2].map(n => `scale-${i * 3 + n}`) })),
};
settings.kanbanDefaults = { schemaVersion: 1, presentation: { cardLayout: layout } };
settings.timekeep = { sendComments: 'no', statisticsTimeType: 'custom', maxItemsToShow: 10, customDateRange: { start: '2026-01-01', end: '2026-12-31' } };
await put('.obsidian/plugins/jira-sync/data.json', json(settings));
const oldEntries = [
	{ name: 'Good old interval', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T10:01:00Z', subEntries: null, extra: { keep: true } },
	{ name: 'Reversed old interval', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T09:00:00Z', subEntries: null },
];
const fence = (entries) => '```timekeep\n' + JSON.stringify({ entries }) + '\n```\n';
await put('Timekeep/Reversed history.md', '---\nstage: Inbox\n---\nBefore tracker — preserve.\n\n' + fence(oldEntries) +
	'\nOther tracker — preserve.\n' + fence([]) + '\nAfter tracker — preserve.\n');
await put('Timekeep/Normal history.md', '---\nstage: Inbox\n---\n' + fence([oldEntries[0]]));
await put('Timekeep/Malformed.md', '---\nstage: Inbox\n---\n```timekeep\n{"entries":[{"bad":true}]}\n```\n');
const config = {
	schemaVersion: 2, viewId: 'android-timekeep-acceptance', mode: 'jira',
	columnsByProperty: { 'note.stage': [{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false }] },
	unlistedPolicy: 'column', fallbackCollapsed: {}, columnPresentation: {}, cardPlacement: {},
	presentation: { columnWidth: 280, cardLayout: { titleProperty: 'file.name', blocks: [
		{ id: 'timer', kind: 'integration', provider: 'timekeep', showLabel: false, visible: true, empty: 'indicator' },
	] } },
	filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
	jira: { fields: { key: 'note.key', summary: 'note.summary', status: 'note.status', parent: 'note.parent_key', assignee: 'note.assignee', type: 'note.issuetype', labels: 'note.labels' },
		connectionBindings: [], meBindings: [], fieldTargets: [], statusBindings: [], routing: [] },
};
await put('Timekeep acceptance.base', json({
	filters: { and: ['file.inFolder("Timekeep")', 'file.ext == "md"'] },
	views: [{ type: 'jira-kanban', name: 'Timekeep phone acceptance', groupBy: { property: 'stage', direction: 'ASC' },
		order: ['file.name', 'stage'], jiraKanban: JSON.stringify(config) }],
}));
const scaleEntries = Array.from({ length: 260 }, (_, i) => {
	const start = Date.UTC(2026, 0, 1 + Math.floor(i / 8), 9 + i % 8);
	return { name: `Fictional period ${i}`, startTime: new Date(start).toISOString(), endTime: new Date(start + 60000).toISOString(), subEntries: null };
});
await put('Scale/Long report.md', '---\nkey: MOB-REPORT\n---\n' + fence(scaleEntries));
await put('Scale/Layout scale.md', '---\n' + Array.from({ length: 24 }, (_, i) => `scale_${i}: "Fictional layout value ${i}. ${'Complete preview text '.repeat(8)}"`).join('\n') + '\n---\nRead-only layout preview fixture.\n');
await put('START.md', `# Android acceptance — disposable vault

Only fictional offline data. No credentials; never use Jira fetch/sync/send.

1. Enable the already installed Timekeep and Jira Issue Manager plugins.
2. Open [[Timekeep acceptance.base]].
3. Reversed history: warning count 1, valid total 1m. Open its warning tooltip.
4. Start and Stop only the FIRST tracker on that card. Old entries, the second
   tracker and surrounding Markdown must survive. Reopen the board and note.
5. Normal history remains valid; Malformed explains why writes are blocked.
6. [[Scale/Long report]] supplies 260 stopped entries for bounded settings.
7. Mapping inventory contains 100 exact multiline records; inspect first/last.
8. [[Scale/Layout scale]] supplies 24 fields / 8 rows for global layout preview.

Do not treat simulated width as physical rotation or reload as cold startup.
The separate JiraSync-Nightly-Test-20261125 vault must remain unchanged.
Clipboard limitations accepted separately; no JSON export is implemented.
`);
const files = [];
const walk = async (path = '') => {
	for (const entry of await readdir(join(root, path), { withFileTypes: true })) {
		const next = path ? `${path}/${entry.name}` : entry.name;
		if (entry.isDirectory()) await walk(next);
		else if (next !== 'device-smoke-manifest.json') {
			const bytes = await readFile(join(root, next));
			files.push({ path: next, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
		}
	}
};
await walk();
const manifest = { schemaVersion: 1, kind: 'offline-android-acceptance', generatedAt: new Date().toISOString(),
	plugin: JSON.parse(await readFile(join(root, '.obsidian/plugins/jira-sync/manifest.json'), 'utf8')),
	timekeep: timerManifest, scale: { mappings: 100, fields: 24, rows: 8, stoppedEntries: 260 }, files };
await put('device-smoke-manifest.json', json(manifest));
console.log(JSON.stringify({ output: root, files: files.length + 1, timekeep: timerManifest.version, scale: manifest.scale }, null, 2));
