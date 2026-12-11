#!/usr/bin/env node
// Explicitly authorized, disposable stand provisioning; never called by normal test suites.
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { stringify } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const [flag, artifacts] = process.argv.slice(2);
if (flag !== '--provision-dedicated-issues' || !artifacts || process.argv.length !== 4)
	throw new Error('Usage: prepare-live.mjs --provision-dedicated-issues VERIFIED_PLUGIN_ARTIFACT_DIRECTORY');
const destination = join(root, 'tmp/kanban-v2/live');
await mkdir(destination, { recursive: true, mode: 0o700 });
const intentPath = join(destination, 'provisioning.json');
let record;
try {
	record = JSON.parse(await readFile(intentPath, 'utf8'));
	throw new Error(
		'Provisioning already started. Inspect local ledger; never automatically repeat an uncertain create.',
	);
} catch (error) {
	if (error.code !== 'ENOENT') throw error;
}
for (const artifact of ['main.js', 'manifest.json', 'styles.css']) await stat(join(resolve(artifacts), artifact));
const { connections } = JSON.parse(await readFile(join(root, 'tests/test-config.local.json'), 'utf8'));
if (connections.length !== 2) throw new Error('Expected two reviewed stand connections');
const projects = ['TEAMTEST', 'KBSMOKE'];
const marker = `kanban-v2-prototype-${randomUUID()}`;
record = { schemaVersion: 1, marker, startedAt: new Date().toISOString(), issues: [] };
const save = () => writeFile(intentPath, JSON.stringify(record, null, 2), { mode: 0o600 });
await writeFile(intentPath, JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });

async function request(index, path, method = 'GET', payload) {
	const connection = connections[index];
	const origin = new URL(connection.jiraUrl);
	if (
		!['http:', 'https:'].includes(origin.protocol) ||
		origin.username ||
		origin.password ||
		origin.search ||
		origin.hash
	)
		throw new Error('Invalid configured stand URL');
	const authorization =
		connection.authMethod === 'bearer'
			? `Bearer ${connection.apiToken}`
			: connection.authMethod === 'basic' && connection.email
				? `Basic ${Buffer.from(`${connection.email}:${connection.apiToken}`).toString('base64')}`
				: null;
	if (!authorization || !['2', '3'].includes(String(connection.apiVersion)))
		throw new Error('Unsupported stand authentication/API');
	const response = await fetch(`${connection.jiraUrl.replace(/\/$/, '')}/rest/api/${connection.apiVersion}${path}`, {
		method,
		redirect: 'error',
		signal: AbortSignal.timeout(15000),
		headers: { Authorization: authorization, Accept: 'application/json', 'Content-Type': 'application/json' },
		...(payload ? { body: JSON.stringify(payload) } : {}),
	});
	// Never expose URLs, headers or Jira response bodies in error reports.
	if (!response.ok) throw new Error(`Stand ${index}: HTTP ${response.status}`);
	const text = await response.text();
	if (text.length > 1024 * 1024) throw new Error('Stand response exceeded limit');
	return text ? JSON.parse(text) : null;
}

const metadata = [];
for (let index = 0; index < 2; index++) {
	const project = await request(index, `/project/${projects[index]}`);
	const type = project.issueTypes?.find((type) => type.name === 'Task' && !type.subtask);
	if (project.key !== projects[index] || !type?.id)
		throw new Error(`Stand ${index}: reviewed Task project unavailable`);
	metadata.push({ projectId: project.id, typeId: type.id });
}
const canonical = [];
for (let index = 0; index < 2; index++) {
	const entry = { connectionIndex: index, project: projects[index], phase: 'create-intent-unknown', key: null };
	record.issues.push(entry);
	await save();
	const created = await request(index, '/issue', 'POST', {
		fields: {
			project: { id: metadata[index].projectId },
			issuetype: { id: metadata[index].typeId },
			summary: `Kanban V2 prototype · ${projects[index]} · 2026-11-12`,
			labels: [marker],
		},
	});
	if (typeof created.key !== 'string' || !created.key.startsWith(`${projects[index]}-`))
		throw new Error('Unexpected created issue identity; inspect intent ledger');
	entry.key = created.key;
	entry.phase = 'created';
	await save();
	const issue = await request(index, `/issue/${entry.key}?fields=summary,status,issuetype,labels`);
	const offers = await request(index, `/issue/${entry.key}/transitions`);
	canonical.push({ issue, offers: offers.transitions });
}

const vault = join(destination, 'vault');
const plugin = join(vault, '.obsidian/plugins/jira-sync');
await mkdir(plugin, { recursive: true, mode: 0o700 });
await mkdir(join(vault, 'Live'), { mode: 0o700 });
for (const artifact of ['main.js', 'manifest.json', 'styles.css'])
	await copyFile(join(resolve(artifacts), artifact), join(plugin, artifact));
const localConnections = connections.map((c, i) => ({
	...c,
	connectionId: `prototype-live-${i}`,
	sessionCookie: '',
	username: '',
	password: '',
	jqlPresets: [],
	lastJqlQuery: '',
}));
const bindings = [];
const statuses = new Set();
for (const [i, { issue, offers }] of canonical.entries()) {
	const path = `Live/${issue.key}.md`;
	const fields = {
		key: issue.key,
		summary: issue.fields.summary,
		status: issue.fields.status.name,
		issuetype: issue.fields.issuetype.name,
		self: `${connections[i].jiraUrl.replace(/\/$/, '')}/rest/api/${connections[i].apiVersion}/issue/${issue.key}`,
		labels: issue.fields.labels,
	};
	await writeFile(
		join(vault, path),
		`---\n${stringify(fields)}---\n\nDedicated prototype issue. No other Jira issues belong to this experiment.\n`,
		{ mode: 0o600 },
	);
	bindings.push({ path, issueKey: issue.key, connectionId: localConnections[i].connectionId });
	statuses.add(issue.fields.status.name);
	for (const offer of offers) statuses.add(offer.to.name);
}
const config = {
	schemaVersion: 1,
	fields: {
		key: 'note.key',
		summary: 'note.summary',
		status: 'note.status',
		parent: 'note.parent_key',
		assignee: 'note.assignee',
		type: 'note.issuetype',
		labels: 'note.labels',
	},
	columnsByProperty: {
		'note.status': [...statuses].map((value, i) => ({
			id: `live-${i}`,
			value,
			label: value,
			collapsed: false,
			wipLimit: null,
		})),
	},
	subtaskMode: 'flat',
	filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
	connectionBindings: bindings,
	meBindings: [],
	fieldTargets: [],
};
await writeFile(
	join(vault, 'Live Jira.base'),
	stringify({
		filters: { and: ['file.inFolder("Live")'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Dedicated live Jira prototype',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['key', 'summary', 'status', 'issuetype', 'labels'],
				jiraKanban: JSON.stringify(config),
			},
		],
	}),
);
await writeFile(
	join(plugin, 'data.json'),
	JSON.stringify(
		{
			connections: localConnections,
			currentConnectionIndex: 0,
			global: { issuesFolder: 'Live', templatePath: '' },
			sessionCookieName: 'JSESSIONID',
			issueKeyToFilePathCache: {},
			pendingKanbanSync: { schemaVersion: 1, entries: [] },
			outdatedKanbanStatus: { schemaVersion: 1, entries: [] },
		},
		null,
		2,
	),
	{ mode: 0o600 },
);
await writeFile(
	join(vault, '.obsidian/core-plugins.json'),
	JSON.stringify({ 'file-explorer': true, 'command-palette': true, bases: true }),
);
await writeFile(join(vault, '.obsidian/community-plugins.json'), JSON.stringify(['jira-sync']));
await writeFile(
	join(vault, 'START HERE.md'),
	'# Dedicated live experiment\n\nOpen [[Live Jira.base]]. This is the existing V1 plugin, NOT the V2 UX prototype.\n\nMove only the two dedicated issues. Change a status in Jira, then explicitly fetch the current issue from the matching connection in Obsidian. No webhook/polling is promised.\n\nAll credentials are private in this isolated vault. Do not share/export its plugin settings.\n',
);
for (const folder of ['userdata', 'config/obsidian']) {
	await mkdir(join(destination, folder), { recursive: true, mode: 0o700 });
	await writeFile(
		join(destination, folder, 'obsidian.json'),
		JSON.stringify({ updateDisabled: true, vaults: { prototype: { path: vault, ts: Date.now(), open: true } } }),
	);
}
record.phase = 'prepared-not-launched';
await save();
console.log(
	JSON.stringify({
		result: 'prepared-not-launched',
		localPath: 'tmp/kanban-v2/live',
		issues: record.issues.map(({ connectionIndex, key }) => ({ connectionIndex, key })),
	}),
);
