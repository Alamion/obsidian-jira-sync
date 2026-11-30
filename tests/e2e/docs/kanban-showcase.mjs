import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { stringify } from 'yaml';
import { enableTimekeep } from '../board/v2-timekeep-proof.mjs';

/** Fictional, read-only publication data. Never use working-vault account settings. */
export function showcaseNotes(reference = new Date()) {
	const day = (offset) => {
		const date = new Date(reference);
		date.setDate(date.getDate() + offset);
		return date.toISOString().slice(0, 10);
	};
	return [
		{
			id: 241,
			title: 'Design a calmer onboarding flow',
			status: 'To Do',
			owner: 'Maya Chen',
			priority: 'High',
			type: 'Story',
			labels: ['design', 'onboarding'],
			due: day(4),
			estimate: '5 pts',
		},
		{
			id: 242,
			title: 'Add keyboard shortcuts to search',
			status: 'To Do',
			owner: 'Noah Reed',
			priority: 'Medium',
			type: 'Story',
			labels: ['accessibility'],
			due: day(6),
			estimate: '3 pts',
		},
		{
			id: 243,
			title: 'Document the public API',
			status: 'To Do',
			owner: 'Leila Park',
			priority: 'Low',
			type: 'Task',
			labels: ['docs', 'developer-experience'],
			due: day(8),
			estimate: '2 pts',
		},
		{
			id: 244,
			title: 'Ship the account settings redesign',
			status: 'In Progress',
			owner: 'Maya Chen',
			priority: 'High',
			type: 'Story',
			labels: ['frontend', 'release-2.4'],
			due: day(2),
			estimate: '8 pts',
			timer: 5400,
		},
		{
			id: 245,
			title: 'Polish the empty-state illustrations',
			status: 'In Progress',
			owner: 'Maya Chen',
			priority: 'Medium',
			type: 'Sub-task',
			parent: 'ATLAS-244',
		},
		{
			id: 246,
			title: 'Fix duplicate email notifications',
			status: 'In Progress',
			owner: 'Eli Brooks',
			priority: 'Highest',
			type: 'Bug',
			labels: ['backend', 'customer-impact'],
			due: day(-2),
			estimate: '3 pts',
			timer: 2700,
		},
		{
			id: 247,
			title: 'Review the new invite permissions',
			status: 'In Review',
			owner: 'Leila Park',
			priority: 'High',
			type: 'Story',
			labels: ['security', 'permissions'],
			due: day(1),
			estimate: '5 pts',
		},
		{
			id: 248,
			title: 'Verify exports with large projects',
			status: 'QA',
			owner: 'Noah Reed',
			priority: 'Medium',
			type: 'Task',
			labels: ['qa', 'performance'],
			due: day(3),
			estimate: '3 pts',
			timer: 3600,
		},
		{
			id: 249,
			title: 'Launch saved search presets',
			status: 'Done',
			owner: 'Eli Brooks',
			priority: 'Medium',
			type: 'Story',
			labels: ['search', 'release-2.4'],
			due: day(-3),
			completed: true,
			estimate: '5 pts',
		},
		{
			id: 250,
			title: 'Improve error messages for uploads',
			status: 'Done',
			owner: 'Leila Park',
			priority: 'High',
			type: 'Task',
			labels: ['ux', 'uploads'],
			due: day(-1),
			completed: true,
			estimate: '2 pts',
		},
		{
			id: 251,
			title: 'Publish the migration checklist',
			status: 'Done',
			owner: 'Noah Reed',
			priority: 'Low',
			type: 'Task',
			labels: ['docs'],
			due: day(-1),
			completed: true,
			estimate: '1 pt',
		},
	];
}

export async function run(h, { vaultPath, jiraOrigin }) {
	const folder = 'Atlas release',
		basePath = 'Atlas — Release 2.4.base';
	const rows = showcaseNotes();
	const paths = rows.map((row) => `${folder}/ATLAS-${row.id}.md`);
	const plugin = "app.plugins.plugins['jira-sync']";
	await h.evaluate(`localStorage.setItem('language','en')`);
	await h.reload(`${plugin}?.kanbanAvailability.available&&app.workspace.layoutReady`);
	const offset = (await h.ledger()).length;
	await enableTimekeep(h, { vaultPath });
	const notes = rows.map((row) => {
		const key = `ATLAS-${row.id}`;
		const frontmatter = {
			key,
			summary: row.title,
			status: row.status,
			owner: row.owner,
			assignee: `demo-account-${row.owner.split(' ')[0].toLowerCase()}`,
			issuetype: row.type,
			priority: row.priority,
			labels: row.labels ?? [],
			...(row.due ? { duedate: row.due } : {}),
			completed: row.completed ?? false,
			...(row.estimate ? { estimate: row.estimate } : {}),
			...(row.parent ? { parent_key: row.parent } : {}),
			self: `${jiraOrigin}/jira-a/rest/api/3/issue/${key}`,
		};
		const timer = row.timer
			? '\n```timekeep\n' +
				JSON.stringify({
					entries: [
						{
							name: 'Implementation',
							startTime: '2026-11-20T09:00:00.000Z',
							endTime: new Date(Date.parse('2026-11-20T09:00:00.000Z') + row.timer * 1000).toISOString(),
							subEntries: null,
						},
					],
				}) +
				'\n```\n'
			: '';
		return `---\n${stringify(frontmatter)}---\n\n# ${row.title}\n\nFictional release-planning note for the documentation showcase.\n\n## Acceptance criteria\n\n- The change is documented and keyboard-accessible.\n- Existing project data is preserved.\n${timer}`;
	});
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await p.saveSettings(()=>({
			connections:p.settings.connections.map((c,i)=>i===0?{...c,name:'Atlas · Jira Cloud (demo)',apiVersion:'3'}:c),
			currentConnectionIndex:0,global:{...p.settings.global,issuesFolder:${JSON.stringify(folder)}}
		}));
		localStorage.setItem('language','en');
		await app.vault.createFolder(${JSON.stringify(folder)});
		for(const [path,content]of ${JSON.stringify(paths.map((path, i) => [path, notes[i]]))})await app.vault.create(path,content);
		return null;
	})()`);
	await h.waitFor(
		`${JSON.stringify(paths)}.every(path=>app.metadataCache.getFileCache(app.vault.getFileByPath(path))?.frontmatter?.summary)`,
		30000,
	);
	const bindings = await h.evaluate(
		`${JSON.stringify(paths)}.map(path=>({path,fileCtime:app.vault.getFileByPath(path).stat.ctime,issueKey:app.metadataCache.getFileCache(app.vault.getFileByPath(path)).frontmatter.key,connectionId:${plugin}.settings.connections[0].connectionId}))`,
	);
	const config = {
		schemaVersion: 2,
		viewId: 'docs-atlas-cloud-release',
		mode: 'jira',
		columnsByProperty: {
			'note.status': [
				{ id: 'planned', label: 'Planned', representedValues: ['To Do'], collapsed: false },
				{ id: 'building', label: 'In progress', representedValues: ['In Progress'], collapsed: false },
				{ id: 'review', label: 'Review & QA', representedValues: ['In Review', 'QA'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		fallbackCollapsed: { unlisted: true, noValue: true },
		presentation: {
			columnWidth: 340,
			subtaskMode: 'nested',
			cardLayout: {
				titleProperty: 'note.summary',
				blocks: [
					{ id: 'key', kind: 'text', property: 'note.key', showLabel: false, empty: 'omit' },
					{ id: 'type', kind: 'text', property: 'note.issuetype', showLabel: false, empty: 'omit' },
					{
						id: 'labels',
						kind: 'tags',
						property: 'note.labels',
						tagSearch: 'board',
						showLabel: false,
						empty: 'omit',
					},
					{
						id: 'owner',
						kind: 'text',
						property: 'note.owner',
						label: 'Owner',
						showLabel: true,
						empty: 'omit',
					},
					{
						id: 'priority',
						kind: 'text',
						property: 'note.priority',
						label: 'Priority',
						showLabel: true,
						empty: 'omit',
					},
					{
						id: 'due',
						kind: 'date',
						property: 'note.duedate',
						label: 'Due',
						showLabel: true,
						empty: 'omit',
						date: {
							format: 'local',
							overdue: true,
							overduePrefix: 'Overdue · ',
							overdueColor: '#b23b49',
							completedProperty: 'note.completed',
						},
					},
					{
						id: 'estimate',
						kind: 'text',
						property: 'note.estimate',
						label: 'Estimate',
						showLabel: true,
						empty: 'omit',
					},
					{
						id: 'timer',
						kind: 'integration',
						provider: 'timekeep',
						label: 'Tracked',
						showLabel: false,
						empty: 'omit',
					},
				],
				rows: [
					{ id: 'identity', blockIds: ['key', 'type'] },
					{ id: 'tags', blockIds: ['labels'] },
					{ id: 'people', blockIds: ['owner', 'priority'] },
					{ id: 'planning', blockIds: ['due', 'estimate'] },
					{ id: 'tracking', blockIds: ['timer'] },
				],
			},
		},
		columnPresentation: {
			'note.status': {
				planned: { color: '#8191a8' },
				building: { color: '#4f8cdb' },
				review: { color: '#c99839' },
				done: { color: '#4f9c77' },
			},
		},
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
			connectionBindings: bindings,
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const document = {
		filters: { and: [`file.inFolder("${folder}")`] },
		properties: { 'note.owner': { displayName: 'Owner' }, 'note.duedate': { displayName: 'Due' } },
		views: [
			{
				type: 'jira-kanban',
				name: 'Cloud · Release 2.4',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'key', 'issuetype', 'owner', 'priority', 'duedate', 'estimate', 'labels'],
				sort: [{ property: 'file.name', direction: 'ASC' }],
				jiraKanban: JSON.stringify(config),
			},
			{
				type: 'table',
				name: 'Issue table',
				order: ['key', 'summary', 'status', 'owner', 'priority', 'duedate', 'estimate', 'labels'],
				sort: [{ property: 'key', direction: 'ASC' }],
			},
		],
	};
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(stringify(document))});await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');})()`,
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1700,
		height: 1250,
		deviceScaleFactor: 1,
		mobile: false,
	});
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	await h.waitFor(`app.workspace.activeLeaf.view.controller.view.v2?.snapshot.cards.size===${rows.length}`, 30000);
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===${rows.length}`,
	);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(surface + ' [data-block-id="timer"] .jira-kanban-timekeep')})||document.querySelector(${JSON.stringify(surface + ' [data-block-id="timer"] button')})`,
		15000,
	);
	await h.waitFor(`document.querySelectorAll('.notice').length===0`, 30000);
	const runningCard = surface + ' .jira-kanban-card[data-path="Atlas release/ATLAS-248.md"]';
	await h.click(runningCard + ' [data-action="timekeep-toggle"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(runningCard + ' [data-timekeep-state="running"]')})`);
	assert.match(await h.readVault('Atlas release/ATLAS-248.md'), /"endTime":\s*null/);
	await h.waitFor(
		`(()=>{const timer=document.querySelector(${JSON.stringify(runningCard + ' .jira-kanban-timekeep-current')});return timer&&!timer.hidden&&timer.textContent!=='(0s)';})()`,
		10000,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="review"] .jira-kanban-card')}).length`,
		),
		2,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-children > .jira-kanban-card')}).length`,
		),
		1,
	);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-readonly')}).length`),
		0,
	);
	const capture = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await capture('kanban-cloud');
	await h.evaluate(`document.body.classList.replace('theme-light','theme-dark')`);
	await capture('kanban-cloud-dark');
	await h.evaluate(`document.body.classList.replace('theme-dark','theme-light')`);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await capture('kanban-cloud-narrow');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1700,
		height: 1250,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.click(surface + ' [data-action="board-menu"]');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.docsSettings='';return true;})()`,
	);
	await h.click('[data-docs-settings]');
	await h.click('[data-section="card-layout"] > .jira-collapsible-header');
	await h.waitFor(`document.querySelector('.jira-kanban-layout-editor')`);
	await h.evaluate(
		`document.querySelector('[data-section="card-layout"]').scrollIntoView({block:'start',behavior:'instant'})`,
	);
	await capture('kanban-cloud-layout');
	assert.equal((await h.ledger()).length, offset);
	await writeFile(
		join(dirname(vaultPath), 'showcase-data.json'),
		JSON.stringify(
			{
				folder,
				basePath,
				paths,
				notes: rows,
				connection: 'Atlas · Jira Cloud (demo)',
				apiVersion: '3',
				network: 'loopback fixture only; zero Jira requests during capture',
			},
			null,
			2,
		),
	);
	h.check(
		'publication showcase uses real bound Cloud-mode cards, grouped statuses, nested note and native layout editor with zero Jira traffic',
		true,
	);
}
