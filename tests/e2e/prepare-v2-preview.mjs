#!/usr/bin/env node
import { mkdir, copyFile, writeFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stringify } from 'yaml';
import { createV2FixtureScenario } from './fixtures/board/generate.mjs';

/** Create an offline review vault only at a new path; never read live stand configuration. */
export async function prepareV2Preview(destination, bundleDirectory) {
	const root = resolve(destination),
		bundle = resolve(bundleDirectory);
	try {
		await access(root);
		throw new Error('Preview destination already exists');
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
	}
	const vault = join(root, 'vault'),
		plugin = join(vault, '.obsidian/plugins/jira-sync');
	await mkdir(plugin, { recursive: true, mode: 0o700 });
	await mkdir(join(vault, 'Notes'), { mode: 0o700 });
	const scenario = createV2FixtureScenario();
	for (const [index, card] of scenario.cards.entries()) {
		const properties = {
			key: card.key,
			summary: card.summary,
			status: card.status,
			stage: card.stage,
			assignee: ['Alex', 'Morgan', 'Taylor'][index % 3],
			priority: ['Normal', 'High', 'Low'][index % 3],
			labels: ['release', index % 2 ? 'frontend' : 'backend'],
			...(card.link ? { link: card.link } : {}),
		};
		await writeFile(
			join(vault, 'Notes', card.path.split('/').pop()),
			`---\n${stringify(properties)}---\n\nOffline review note. Jira-looking properties do not establish a binding.\n`,
		);
	}
	const layout = {
		titleProperty: 'note.summary',
		blocks: [
			{ id: 'tags', kind: 'tags', property: 'note.labels', showLabel: false, empty: 'omit' },
			{ id: 'assignee', kind: 'text', property: 'note.assignee', showLabel: true, empty: 'omit' },
			{ id: 'status', kind: 'text', property: 'note.status', showLabel: true, empty: 'omit' },
			{ id: 'priority', kind: 'text', property: 'note.priority', showLabel: true, empty: 'omit' },
			{ id: 'key', kind: 'text', property: 'note.key', showLabel: true, visible: false, empty: 'omit' },
		],
		rows: [
			{ id: 'tags', blockIds: ['tags'] },
			{ id: 'people', blockIds: ['assignee', 'status'] },
			{ id: 'details', blockIds: ['priority', 'key'] },
		],
	};
	const config = (id, property, values) => ({
		schemaVersion: 2,
		viewId: id,
		mode: property === 'stage' ? 'local' : 'jira',
		columnsByProperty: {
			[`note.${property}`]: values.map((value, index) => ({
				id: `column-${index}`,
				representedValues: [value],
				label: value,
				collapsed: false,
			})),
		},
		unlistedPolicy: property === 'stage' ? 'column' : 'hidden',
		presentation: {},
		columnPresentation: {},
		cardPlacement: {},
		filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
		jira: {
			fields: {
				key: 'note.key',
				summary: 'note.summary',
				status: 'note.status',
				parent: 'note.parent_key',
				assignee: 'note.assignee',
				type: 'note.issuetype',
				labels: 'note.labels',
			},
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	});
	const stage = config('offline-review-stage', 'stage', ['Inbox', 'Doing', 'Review', 'Done']);
	stage.presentation = { columnWidth: 300 };
	stage.columnPresentation = {
		'note.stage': Object.fromEntries(
			['#8A94A6', '#58A6FF', '#D7A654', '#68B984'].map((color, index) => [`column-${index}`, { color }]),
		),
	};
	const status = config(
		'offline-review-status',
		'status',
		[...new Set(scenario.cards.map((card) => card.status))].slice(0, 5),
	);
	const base = {
		filters: { and: ['file.inFolder("Notes")'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Local stages',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'stage', 'key'],
				sort: [{ property: 'file.name', direction: 'ASC' }],
				jiraKanban: JSON.stringify(stage),
			},
			{
				type: 'jira-kanban',
				name: 'Independent status view',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'status', 'key'],
				sort: [{ property: 'file.name', direction: 'ASC' }],
				jiraKanban: JSON.stringify(status),
			},
		],
	};
	await writeFile(join(vault, 'V2 Review.base'), stringify(base));
	const diagnostics = config('offline-review-diagnostics', 'stage', ['Inbox']);
	diagnostics.mode = 'jira';
	diagnostics.unlistedPolicy = 'hidden';
	const seenKeys = new Set();
	diagnostics.jira.connectionBindings = scenario.cards
		.filter((card) => {
			if (!card.key || seenKeys.has(card.key)) return false;
			seenKeys.add(card.key);
			return true;
		})
		.slice(0, 12)
		.map((card) => ({
			path: 'Notes/' + card.path.split('/').pop(),
			fileCtime: 0,
			issueKey: card.key,
			connectionId: 'preview-offline',
		}));
	await writeFile(
		join(vault, 'Diagnostics Demo.base'),
		stringify({
			filters: base.filters,
			views: [
				{
					...base.views[0],
					name: 'Deliberately stale bindings',
					jiraKanban: JSON.stringify(diagnostics),
				},
			],
		}),
	);
	for (const artifact of ['main.js', 'manifest.json', 'styles.css'])
		await copyFile(join(bundle, artifact), join(plugin, artifact));
	await writeFile(
		join(plugin, 'data.json'),
		JSON.stringify(
			{
				connections: [
					{
						connectionId: 'preview-offline',
						name: 'Offline preview (no Jira credentials)',
						jiraUrl: 'http://127.0.0.1:9',
						apiVersion: '3',
						authMethod: 'bearer',
						apiToken: '',
						username: '',
						email: '',
						password: '',
						jqlPresets: [],
						lastJqlQuery: '',
						sessionCookie: '',
					},
				],
				currentConnectionIndex: 0,
				global: { issuesFolder: 'Notes', templatePath: '' },
				kanbanDefaults: {
					schemaVersion: 1,
					presentation: { columnWidth: 280, cardLayout: layout, subtaskMode: 'nested' },
				},
				localStageProperties: { schemaVersion: 1, properties: {} },
				kanbanViewBackups: { schemaVersion: 1, entries: [] },
				pendingKanbanSync: { schemaVersion: 1, entries: [] },
				outdatedKanbanStatus: { schemaVersion: 1, entries: [] },
				issueKeyToFilePathCache: {},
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
	await writeFile(join(vault, '.obsidian/app.json'), '{}');
	await writeFile(
		join(vault, 'START HERE.md'),
		`# V2 — isolated settings review

1. Enable community plugins in **this isolated vault** if prompted. No other vault/profile is used.
2. Open [[Diagnostics Demo.base]] to see **Diagnostics** in the board toolbar and warning icons on affected cards. Twelve deliberately stale demo bindings use an invalid saved creation stamp (fileCtime = 0). Open the panel, try group selection/search/pagination, and inspect hidden notes. This is a synthetic binding violation, not a real unfinished Jira operation: pending/outdated journals stay empty and no timer or recovery job is fabricated.
3. Open [[V2 Review.base]] for the unchanged healthy views: **Local stages** and **Independent status view**. Try rapid column collapse/expand and debounced search with highlighted matches.
4. Use ⋯ → Board settings → Columns. Drag closed column headers or represented values with their grips; remove them with the trash icons. Names update on blur/Enter. Removing a represented value never deletes a note or its property.
5. Expand Card layout. Drag rows and fields (up to three fields per row); grips also support arrow keys. Visibility and horizontal label/value controls are inside each field's settings. The title selector is above the first row. Preview is inert and makes no writes.
6. Review Jira bindings supports search and state filters. Standard self/link/openLink URLs can suggest a configured connection, but only Confirm creates a draft binding. No identity is inferred from a key or a sole account. Do not confirm the deliberately stale demo bindings merely to display diagnostics.
7. Cancel to discard, or Apply to save only the view. Global appearance defaults are the last section in Settings → Jira Issue Manager. Each healthy card has a native note-action menu; the stale-binding demo deliberately blocks note mutations while retaining note opening.

This is a developing native V2 surface, not final product acceptance or final design approval. Jira/local moves, precise card positioning and timers are not enabled yet. The offline connection has no credentials; no real Jira stand is configured. A Jira-looking key does not bind a note. Existing review vaults/drafts are never overwritten.
`,
	);
	await writeFile(
		join(vault, '.obsidian/workspace.json'),
		JSON.stringify({
			main: {
				id: 'preview-main',
				type: 'split',
				direction: 'vertical',
				children: [
					{
						id: 'preview-tabs',
						type: 'tabs',
						children: [
							{
								id: 'preview-leaf',
								type: 'leaf',
								state: {
									type: 'markdown',
									state: { file: 'START HERE.md', mode: 'preview' },
									title: 'START HERE',
								},
							},
						],
					},
				],
			},
			active: 'preview-leaf',
		}),
	);
	for (const folder of ['userdata', 'config/obsidian']) {
		await mkdir(join(root, folder), { recursive: true, mode: 0o700 });
		await writeFile(
			join(root, folder, 'obsidian.json'),
			JSON.stringify({
				updateDisabled: true,
				disableGpu: true,
				vaults: { v2review: { path: vault, ts: Date.now(), open: true } },
			}),
		);
	}
	return { root, vault, notes: scenario.cards.length, stand: 'offline/no-credentials' };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	if (process.argv.length !== 4)
		throw new Error('Usage: prepare-v2-preview.mjs NEW_DESTINATION BUILT_PLUGIN_DIRECTORY');
	console.log(JSON.stringify(await prepareV2Preview(process.argv[2], process.argv[3]), null, 2));
}
