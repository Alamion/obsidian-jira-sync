#!/usr/bin/env node
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FIXTURE_CONNECTIONS, SAME_URL_ACCOUNT, assertLoopbackUrl } from '../../fake-jira.mjs';

const source = dirname(fileURLToPath(import.meta.url));
const accounts = [...FIXTURE_CONNECTIONS, SAME_URL_ACCOUNT];
const statusNames = ['To Do', 'In Progress', 'Review', 'Done'];
function randomGenerator(seed) {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}
function boardConfig(mode = 'flat') {
	return {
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
			'note.status': statusNames.map((value, index) => ({
				id: `status-${index}`,
				value,
				label: value,
				collapsed: false,
				wipLimit: null,
			})),
		},
		subtaskMode: mode,
		filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
		connectionBindings: [],
		meBindings: [],
		fieldTargets: [],
	};
}
function base(folder, mode, connectionBindings = []) {
	const config = { ...boardConfig(mode), connectionBindings };
	return `filters:\n  and:\n    - file.inFolder(${JSON.stringify(folder)})\n    - 'fixture_hidden != true'\nviews:\n  - type: jira-kanban\n    name: Board fixture\n    groupBy:\n      property: status\n      direction: ASC\n    order:\n      - key\n      - summary\n      - issuetype\n      - priority\n      - assignee\n      - labels\n      - link_field\n    sort:\n      - property: key\n        direction: ASC\n    jiraKanban: ${JSON.stringify(JSON.stringify(config))}\n`;
}
function note(fields) {
	return `---\n${Object.entries(fields)
		.filter(([, value]) => value !== undefined)
		.map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
		.join('\n')}\n---\n\nFixture body preserved across field-only updates.\n`;
}

export function createV2FixtureScenario() {
	const statuses = Array.from({ length: 20 }, (_, i) => `Status ${i + 1}`);
	return {
		schemaVersion: 1,
		connections: [{ connectionId: 'fixture-a' }],
		cards: Array.from({ length: 429 }, (_, i) => ({
			path: `v2-mixed-cards/card-${String(i + 1).padStart(3, '0')}.md`,
			fileCtime: 1700000000000 + i,
			key: i === 1 ? 'V2-1' : `V2-${i + 1}`,
			summary: `Mixed note ${i + 1}`,
			status: statuses[i % 20],
			stage: ['Inbox', 'Doing', 'Review', 'Done'][i % 4],
			binding: i % 3 === 0 ? { connectionId: 'fixture-a', issueKey: `V2-${i + 1}` } : null,
			link: i === 2 ? 'https://example.invalid/browse/V2-1' : null,
			parent: i % 7 === 6 ? `V2-${i}` : null,
			hidden: i % 7 === 6,
		})),
		views: [
			{ id: 'fixture-local', mode: 'local' },
			{ id: 'fixture-jira', mode: 'jira' },
		],
		legacyConfig: boardConfig(),
		unknownConfig: { schemaVersion: 999, opaque: { preserve: ['future', 42] } },
		columnIdsByProperty: { 'note.stage': ['column-0', 'column-1'], 'note.status': ['column-0', 'column-1'] },
		registries: [
			{ kind: 'absent' },
			{ kind: 'malformed', raw: { schemaVersion: 1, properties: 'invalid' } },
			{ kind: 'future', raw: { schemaVersion: 999, opaque: true } },
			{ kind: 'unreadable', error: 'fixture read error' },
		],
		localFault: { persisted: true, readbackFails: true, jiraJournal: false, expectedResult: 'local-unconfirmed' },
		routing: ['fixture-a', 'fixture-b'].flatMap((connectionId) =>
			['Task', 'Bug'].map((type) => ({
				connectionId,
				type,
				candidates: type === 'Task' ? ['review', 'done'] : ['review'],
			})),
		),
		largeJson: {
			fields: Object.fromEntries(
				Array.from({ length: 400 }, (_, i) => [`customfield_${i}`, 'value '.repeat(40)]),
			),
		},
		history: Array.from({ length: 240 }, (_, i) => ({
			id: String(i),
			field: 'status',
			from: statuses[i % 20],
			to: statuses[(i + 1) % 20],
		})),
	};
}

/** Emit reproducible, disposable datasets without modifying the hierarchy fixtures. */
export async function generateFixtures(targetDirectory, { seed = 20261110, jiraUrl = 'http://127.0.0.1:19090' } = {}) {
	if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be a uint32');
	const url = assertLoopbackUrl(jiraUrl);
	if (url.pathname !== '/') throw new Error('Fixture Jira origin must not contain a context path');
	const target = resolve(targetDirectory);
	const random = randomGenerator(seed);
	const manifest = {
		schemaVersion: 1,
		seed,
		jiraOrigin: url.origin,
		datasets: {},
		fieldsPerCard: {},
		nesting: {},
	};
	const issues = Object.fromEntries(FIXTURE_CONNECTIONS.map((connection) => [connection.contextPath, {}]));
	const put = async (path, content) => {
		await mkdir(dirname(join(target, path)), { recursive: true });
		await writeFile(join(target, path), content);
	};
	const addIssue = (fields, connectionIndex = 0) => {
		if (!fields.key) return;
		const connection = accounts[connectionIndex];
		const statusIndex = Math.max(0, statusNames.indexOf(fields.status));
		const scope = connectionIndex === 2 ? connection.connectionId : connection.contextPath;
		issues[scope] ??= {};
		issues[scope][fields.key] = {
			id: fields.key,
			key: fields.key,
			self: `${url.origin}${connection.contextPath}/rest/api/${connection.apiVersion}/issue/${fields.key}`,
			fields: {
				summary: fields.summary ?? fields.key,
				status: {
					id: String(statusIndex + 1),
					name: statusNames[statusIndex],
					statusCategory: { key: statusIndex === 3 ? 'done' : statusIndex === 0 ? 'new' : 'indeterminate' },
				},
				priority: { id: '2', name: 'Medium' },
				assignee: fields.assignee
					? fields.assignee === connection.user.displayName
						? structuredClone(connection.user)
						: {
								...(connection.user.accountId
									? { accountId: `${connection.user.accountId}-${fields.key}` }
									: {}),
								name: `assignee-${fields.key}`,
								key: `assignee-${fields.key}`,
								displayName: fields.assignee,
							}
					: null,
				issuetype: { id: '1', name: fields.issuetype ?? 'Task' },
				labels: fields.labels ?? [],
				customfield_10001: null,
			},
		};
	};
	const addDataset = async (name, cards, mode = 'flat') => {
		const folder = `${name}-cards`;
		const paths = [];
		const fieldCounts = [];
		const bindings = [];
		for (const [index, item] of cards.entries()) {
			const { connectionIndex = 0, filename = `card-${String(index + 1).padStart(3, '0')}`, ...fields } = item;
			const connection = accounts[connectionIndex];
			if (fields.key)
				fields.self = `${url.origin}${connection.contextPath}/rest/api/${connection.apiVersion}/issue/${fields.key}`;
			const path = `${folder}/${filename}.md`;
			await put(path, note(fields));
			fieldCounts.push(Object.values(fields).filter((value) => value !== undefined).length);
			paths.push(path);
			if (name === 'same-url')
				bindings.push({ path, issueKey: fields.key, connectionId: connection.connectionId });
			addIssue(fields, connectionIndex);
		}
		await put(`${name}.base`, base(folder, mode, bindings));
		manifest.datasets[name] = { folder, base: `${name}.base`, paths, count: cards.length };
		manifest.fieldsPerCard[name] = { min: Math.min(...fieldCounts), max: Math.max(...fieldCounts) };
		manifest.nesting[name] = cards.filter((card) => card.parent_key).length;
	};
	const hierarchyNames = ['alpha', 'beta', 'gamma', 'delta', 'child', 'orphan', 'long'];
	for (const [index, name] of hierarchyNames.entries()) {
		const content = await readFile(join(source, 'hierarchy', `${name}.md`), 'utf8');
		const fields = {
			key: `TREE-${index + 1}`,
			summary: /^summary: (.+)$/m.exec(content)?.[1] ?? name,
			assignee: /^assignee: (.+)$/m.exec(content)?.[1],
			status: ['To Do', 'In Progress', 'Done', '', 'In Progress', 'To Do', 'In Progress'][index],
		};
		addIssue(fields);
		await put(
			`hierarchy-cards/${name}.md`,
			content.replace(
				/\n---\n/,
				`\nself: ${JSON.stringify(`${url.origin}/jira-a/rest/api/3/issue/${fields.key}`)}\n---\n`,
			),
		);
	}
	await put('hierarchy.base', base('hierarchy-cards', 'nested'));
	await copyFile(join(source, '..', 'Status.md'), join(target, 'Status.md'));
	manifest.datasets.hierarchy = {
		folder: 'hierarchy-cards',
		base: 'hierarchy.base',
		paths: hierarchyNames.map((name) => `hierarchy-cards/${name}.md`),
		count: hierarchyNames.length,
	};
	const edge = [
		{ key: 'EDGE-1', summary: 'Unlisted Blocked', status: 'Blocked' },
		{ key: 'EDGE-2', summary: 'Missing status' },
		{ key: 'EDGE-3', summary: 'Empty status', status: '' },
		{ key: 'EDGE-4', summary: 'Case-distinct status', status: 'done' },
		{ key: 'EDGE-5', summary: 'Null status', status: null },
		{ key: 'EDGE-6', summary: 'Literal null', status: 'null' },
		{ key: 'EDGE-7', summary: 'Typed number', status: 1 },
		{ key: 'EDGE-8', summary: 'Typed string', status: '1' },
		{ key: 'EDGE-9', summary: 'Typed boolean', status: false },
		{ key: 'EDGE-10', summary: 'Multi-value deduplication', status: ['To Do', 'Done', 'To Do'] },
		{ summary: 'No issue key; absent optional properties' },
		{ key: 'EDGE-12', summary: 'Legacy tags alias', status: 'To Do', tags: ['legacy', 'fixture'] },
		{ key: 'DUP-1', summary: 'Duplicate same connection one', status: 'To Do' },
		{ key: 'DUP-1', summary: 'Duplicate same connection two', status: 'Done' },
		{ key: 'SHARED-1', summary: 'Same key connection A', status: 'To Do' },
		{ key: 'SHARED-1', summary: 'Same key connection B', status: 'Done', connectionIndex: 1 },
		{ key: 'CYCLE-1', parent_key: 'CYCLE-2', status: 'To Do' },
		{ key: 'CYCLE-2', parent_key: 'CYCLE-1', status: 'Done' },
		{ key: 'CYCLE-3', parent_key: 'CYCLE-3', status: 'To Do' },
		{ key: 'FILTER-1', summary: 'Filtered parent', status: 'To Do', fixture_hidden: true },
		{ key: 'FILTER-2', summary: 'Matching child with filtered parent', parent_key: 'FILTER-1', status: 'Done' },
		{
			key: 'LINK-1',
			summary: 'Long summary '.repeat(35),
			status: 'In Progress',
			labels: ['long', 'links'],
			link_field: 'https://example.invalid/' + 'long/'.repeat(60),
			wiki_link: '[[Status]]',
			markdown_link: '[Fixture](https://example.invalid/fixture)',
			unsafe_link: 'javascript:alert(1)',
		},
	];
	await addDataset('edge', edge, 'nested');
	const meCards = Array.from({ length: 120 }, (_, index) => ({
		key: `ME-${index + 1}`,
		summary: `Me discovery ${index + 1}`,
		status: statusNames[index % 4],
		connectionIndex: index % 2,
		assignee: index < 2 ? FIXTURE_CONNECTIONS[index].user.displayName : `Distinct user ${index}`,
		issuetype: index % 3 ? 'Task' : 'Bug',
		labels: [`label-${index % 5}`],
	}));
	await addDataset('me', meCards);
	for (const mode of ['flat', 'nested']) {
		const cards = Array.from({ length: 300 }, (_, index) => ({
			key: `PERF${mode === 'flat' ? 'F' : 'N'}-${index + 1}`,
			summary: `Seeded ${Math.floor(random() * 1000000)} ${'long card summary '.repeat(12)}`,
			status: statusNames[index % 4],
			assignee: `Fixture user ${index % 30}`,
			priority: ['High', 'Medium', 'Low'][index % 3],
			issuetype: index % 5 === 4 ? 'Sub-task' : 'Task',
			parent_key: mode === 'nested' && index % 5 === 4 ? `PERFN-${index}` : undefined,
			labels: ['performance', `team-${index % 8}`],
			link_field: `https://example.invalid/${'long/'.repeat(20)}${index}`,
			connectionIndex: index % 2,
		}));
		// Parent and child must share the same scoped connection.
		if (mode === 'nested')
			for (let index = 4; index < cards.length; index += 5)
				cards[index].connectionIndex = cards[index - 1].connectionIndex;
		await addDataset(`performance-${mode}`, cards, mode);
	}
	const scenarioKeys = ['BOARD-1', 'REQUIRED-1', 'MULTI-1', 'STALE-1', 'AUTH-1', 'DENIED-1', 'DROP-1', 'READFAIL-1'];
	await addDataset(
		'moves',
		scenarioKeys.map((key) => ({ key, summary: `Move fixture ${key}`, status: 'To Do' })),
	);
	const required = issues['/jira-a']['REQUIRED-1'];
	required.transitions = [
		{
			id: 'requires-resolution',
			name: 'Resolve',
			to: { id: '4', name: 'Done' },
			hasScreen: true,
			fields: {
				resolution: { name: 'Resolution', required: true, schema: { type: 'resolution' } },
				comment: { name: 'Comment', required: true, schema: { type: 'string' } },
			},
		},
	];
	issues['/jira-a']['MULTI-1'].transitions = ['done-one', 'done-two'].map((id) => ({
		id,
		name: id,
		to: { id: '4', name: 'Done' },
		fields: {},
		hasScreen: false,
	}));
	issues['/jira-a']['STALE-1'].fields.status = { id: '2', name: 'In Progress' };
	issues['/jira-a']['DENIED-1'].transitions = [];
	// Separate remote identities let either US3 suite run alone or after the other stories.
	await addDataset('us3-service', [
		...Array.from({ length: 15 }, (_, index) => ({
			key: `U3-${index + 1}`,
			status: 'To Do',
			priority: 'Medium',
			assignee: 'fixture-a',
			keep: 'intact',
		})),
		{ key: 'U3-16', status: 'To Do', connectionIndex: 1, keep: 'intact' },
		{ key: 'U3-17', status: 'To Do', connectionIndex: 0, keep: 'intact' },
		{ key: 'U3-17', status: 'To Do', connectionIndex: 1, keep: 'intact' },
	]);
	issues['/jira-a']['U3-3'].transitions = [];
	issues['/jira-a']['U3-4'].transitions = structuredClone(required.transitions);
	issues['/jira-a']['U3-5'].transitions = structuredClone(issues['/jira-a']['MULTI-1'].transitions);
	await addDataset('us3-recovery', [
		...Array.from({ length: 20 }, (_, index) => ({
			key: `P3-${index + 1}`,
			status: 'To Do',
			priority: 'Medium',
			keep: 'intact',
		})),
		{ key: 'P3-21', status: 'To Do', connectionIndex: 0, keep: 'intact' },
		{ key: 'P3-21', status: 'To Do', connectionIndex: 2, keep: 'intact' },
		{ key: 'P3-22', status: 'To Do', connectionIndex: 1, keep: 'intact' },
	]);
	await addDataset(
		'us3-source-fixtures',
		Array.from({ length: 4 }, (_, index) => ({ key: `SOURCE-${index + 1}`, status: 'To Do', keep: 'intact' })),
	);
	await addDataset(
		'transport-fixtures',
		Array.from({ length: 24 }, (_, index) => ({
			key: `T3-${index + 1}`,
			status: 'To Do',
			priority: 'Medium',
			keep: 'intact',
			connectionIndex: index >= 22 ? 1 : 0,
		})),
	);
	await addDataset('same-url', [
		{ key: 'SHARED-1', summary: 'Same URL primary account', status: 'To Do', connectionIndex: 0 },
		{ key: 'SHARED-1', summary: 'Same URL other account', status: 'Done', connectionIndex: 2 },
	]);
	const v2 = createV2FixtureScenario();
	await addDataset(
		'v2-mixed',
		v2.cards.map((card) => ({
			key: card.key,
			summary: card.summary,
			status: card.status,
			stage: card.stage,
			parent_key: card.parent ?? undefined,
			fixture_hidden: card.hidden,
		})),
	);
	await put('v2-scenarios.json', JSON.stringify(v2, null, 2));
	const localFixture = boardConfig();
	localFixture.columnsByProperty['note.stage'] = ['Inbox', 'Doing', 'Review', 'Done'].map((value, i) => ({
		id: `column-${i}`,
		value,
		label: value,
		collapsed: false,
		wipLimit: null,
	}));
	await put(
		'v2-mixed.base',
		base('v2-mixed-cards', 'flat') +
			`  - type: jira-kanban\n    name: Independent stage fixture\n    groupBy:\n      property: stage\n      direction: ASC\n    order:\n      - summary\n      - stage\n    jiraKanban: ${JSON.stringify(JSON.stringify(localFixture))}\n`,
	);
	const connections = accounts.map((connection) => ({
		connectionId: connection.connectionId,
		name: `Fixture ${connection.contextPath}`,
		jiraUrl: `${url.origin}${connection.contextPath}`,
		apiVersion: connection.apiVersion,
		authMethod: connection.authMethod,
		apiToken: connection.apiToken,
		username: connection.username,
		password: connection.password,
		email: connection.email,
		sessionCookie: '',
		jqlPresets: [],
		lastJqlQuery: '',
	}));
	await put('.obsidian/app.json', '{}');
	await put(
		'.obsidian/core-plugins.json',
		JSON.stringify({
			'file-explorer': true,
			'global-search': true,
			switcher: true,
			'command-palette': true,
			bases: true,
		}),
	);
	await put('.obsidian/community-plugins.json', JSON.stringify(['jira-sync']));
	await put(
		'.obsidian/plugins/jira-sync/data.json',
		JSON.stringify(
			{
				connections: connections.slice(0, 2),
				currentConnectionIndex: 0,
				global: { issuesFolder: 'moves-cards', templatePath: '' },
				sessionCookieName: 'JSESSIONID',
				issueKeyToFilePathCache: {},
				pendingKanbanSync: { schemaVersion: 1, entries: [] },
				outdatedKanbanStatus: { schemaVersion: 1, entries: [] },
			},
			null,
			2,
		),
	);
	await put(
		'same-url-settings.json',
		JSON.stringify(
			{
				connections: [connections[0], connections[2]],
				currentConnectionIndex: 0,
				global: { issuesFolder: 'same-url-cards', templatePath: '' },
				fetchIssue: { fields: ['summary'], expand: [], filenameTemplate: '{key}' },
				sessionCookieName: 'JSESSIONID',
			},
			null,
			2,
		),
	);
	await put('fake-jira-fixtures.json', JSON.stringify({ issues }, null, 2));
	await put('fixture-manifest.json', JSON.stringify(manifest, null, 2));
	return manifest;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const [target, ...args] = process.argv.slice(2);
	const options = {};
	for (let index = 0; index < args.length; index += 2) {
		if (!['--seed', '--jira-url'].includes(args[index]) || !args[index + 1])
			throw new Error('Invalid generator arguments');
		options[args[index] === '--seed' ? 'seed' : 'jiraUrl'] =
			args[index] === '--seed' ? Number(args[index + 1]) : args[index + 1];
	}
	if (!target) throw new Error('Usage: generate.mjs TARGET [--seed UINT32] [--jira-url LOOPBACK_ORIGIN]');
	await generateFixtures(target, options);
}
