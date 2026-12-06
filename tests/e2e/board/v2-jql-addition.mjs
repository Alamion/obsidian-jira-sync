import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath, jiraOrigin }) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		view = 'app.workspace.activeLeaf.view.controller.view',
		surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		folder = 'JQL added notes',
		basePath = 'JQL refresh.base',
		key = 'JQLADD-901';
	const initial = await h.readSettings();
	const connection = initial.connections[0];
	await h.seedJiraFixture('/jira-a', key);
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'jql-refresh',
		mode: 'jira',
		columnsByProperty: {
			'note.status': [{ id: 'todo', label: 'To Do', representedValues: ['To Do'], collapsed: false }],
		},
		unlistedPolicy: 'column',
		presentation: {},
		creation: { folder, templatePath: '' },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			routing: [],
			statusBindings: [],
		},
	};
	const document = {
		filters: { and: [`file.inFolder("${folder}")`] },
		views: [
			{
				type: 'jira-kanban',
				name: 'jql-refresh',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'key', 'status'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	await h.evaluate(`(async()=>{
		localStorage.setItem('language','en');
		const p=${plugin};
		await p.saveSettings(s=>({
			currentConnectionIndex:1,
			connections:s.connections.map(c=>c.connectionId===${JSON.stringify(connection.connectionId)}
				? {...c,jqlPresets:[{name:'One missing issue',query:'key = ${key}'}]}:c),
			fetchIssue:{...s.fetchIssue,filenameTemplate:'{key}',fields:['*all']},
			fieldMapping:{...s.fieldMapping,fieldMappingsStrings:{...s.fieldMapping.fieldMappingsStrings,
				assignee:{toJira:'null',fromJira:'issue.fields.assignee?.displayName ?? ""'}}}
		}));
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(folder + '/Seed.md')},'---\\nsummary: Existing local work\\nstatus: To Do\\n---\\nKeep this.\\n');
		await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(stringify(document))});
		await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);return null;
	})()`);
	await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()&&${view}.v2.snapshot.cards.size===1`, 30000);
	const original = await h.readVault(folder + '/Seed.md');
	const offset = (await h.ledger()).length;
	const modal = '.jira-kanban-status-refresh';
	const open = async () => {
		await h.click(surface + ' [data-action="refresh-board"]');
		await h.waitFor(`!!document.querySelector('[data-jql-addition-enabled]')`);
		assert.equal(await h.evaluate(`document.querySelector('[data-refresh-help]').open`), false);
	};
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const configure = async () => {
		if (
			!(await h.evaluate(
				`document.querySelector('[data-jql-addition-enabled]').classList.contains('is-enabled')`,
			))
		)
			await h.click('[data-jql-addition-enabled]');
		await h.evaluate(`(()=>{
			const c=document.querySelector('[data-jql-addition-connection]');
			c.value=${JSON.stringify(connection.connectionId)};c.dispatchEvent(new Event('change'));
			const p=document.querySelector('[data-jql-addition-preset]');
			p.value='0';p.dispatchEvent(new Event('change'));return null;
		})()`);
		assert.equal(await h.evaluate(`document.querySelector('[data-jql-addition-query]').value`), 'key = ' + key);
	};
	await open();
	await shot('006-preparation-compact-en-dark');
	await h.click('[data-action="only-changed-refresh"]');
	await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`, 30000);
	await open();
	assert.equal(
		await h.evaluate(`document.querySelector('[data-action="only-changed-refresh"]').getAttribute('aria-checked')`),
		'true',
	);
	await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
	h.check(
		'Only changed preference survives Cancel and physical host restart; reference disclosure reopens collapsed without requests',
		true,
	);
	await configure();
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await h.restart();
	await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`, 30000);
	await open();
	assert(await h.evaluate(`document.querySelector('[data-jql-addition-enabled]').classList.contains('is-enabled')`));
	assert.equal(await h.evaluate(`document.querySelector('[data-jql-addition-query]').value`), 'key = ' + key);
	await h.click('[data-jql-addition-check]');
	await h.waitFor(`document.querySelector('.jql-preview-container')?.textContent.includes('${key}')`, 30000);
	assert(
		await h.evaluate(`document.querySelector('.jql-preview-container a')?.href.includes('/jira-a/browse/${key}')`),
	);
	await shot('006-jql-preview-en-dark');
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 520,
		height: 800,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(
		`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`,
	);
	await open();
	await shot('006-preparation-compact-ru-light-520');
	await configure();
	await h.click('[data-jql-addition-check]');
	await h.waitFor(`document.querySelector('.jql-preview-container')?.textContent.includes('${key}')`, 30000);
	await shot('006-jql-preview-ru-light-520');
	await h.click(modal + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector('${modal}')?.dataset.complete==='true'`, 30000);
	const path = folder + '/' + key + '.md';
	assert((await h.readVault(path)).includes(key));
	const saved = JSON.parse(parse(await h.readVault(basePath)).views[0].jiraKanban);
	const binding = saved.jira.connectionBindings.find((b) => b.path === path);
	assert.equal(binding?.connectionId, connection.connectionId);
	assert.equal(binding?.issueKey, key);
	assert.equal(binding?.fileCtime, await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(path)}).stat.ctime`));
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="created"]').length`), 1);
	await shot('006-jql-created-ru-light-520');
	await h.assertVaultUnchanged(folder + '/Seed.md', original);
	assert.equal((await h.readSettings()).currentConnectionIndex, 1);
	h.check(
		'explicit inactive account preset previews and imports one missing note into board creation folder with exact persisted binding, preserving existing local work',
		true,
	);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await h.waitFor(`!!${view}.v2.snapshot.cards.get(${JSON.stringify(path)})`);
	const bytes = await h.readVault(path),
		before = await h.evaluate(`app.vault.getMarkdownFiles().map(f=>f.path).sort()`);
	await open();
	await configure();
	await h.click(modal + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector('${modal}')?.dataset.complete==='true'`, 30000);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="created"]').length`), 0);
	assert.deepEqual(await h.evaluate(`app.vault.getMarkdownFiles().map(f=>f.path).sort()`), before);
	await h.assertVaultUnchanged(path, bytes);
	const requests = (await h.ledger()).slice(offset);
	assert(
		requests.every(
			(r) =>
				r.method === 'GET' || (r.method === 'POST' && /\/search(?:\/jql|\/approximate-count)?$/.test(r.path)),
		),
	);
	h.check(
		'repeating the same JQL creates no duplicate or Jira mutation and leaves the verified imported note byte-identical',
		true,
	);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	const other = 'Other JQL refresh.base',
		renamed = 'Renamed JQL refresh.base';
	const otherDocument = structuredClone(document);
	otherDocument.views[0].name = 'other-jql-refresh';
	otherDocument.views[0].jiraKanban = JSON.stringify({ ...config, viewId: 'other-jql-refresh' });
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(other)},${JSON.stringify(stringify(otherDocument))});
		await app.workspace.openLinkText(${JSON.stringify(other)},'',false);return null})()`);
	await h.waitFor(`${view}.v2?.saveHost.readOrigin()?.basePath===${JSON.stringify(other)}`);
	await open();
	assert.equal(
		await h.evaluate(`document.querySelector('[data-action="only-changed-refresh"]').getAttribute('aria-checked')`),
		'false',
	);
	assert.equal(
		await h.evaluate(`document.querySelector('[data-jql-addition-enabled]').classList.contains('is-enabled')`),
		false,
	);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await h.evaluate(`(async()=>{
		await app.vault.rename(app.vault.getFileByPath(${JSON.stringify(basePath)}),${JSON.stringify(renamed)});
		await app.workspace.openLinkText(${JSON.stringify(renamed)},'',false);return null})()`);
	await h.waitFor(`${view}.v2?.saveHost.readOrigin()?.basePath===${JSON.stringify(renamed)}&&
		${plugin}.settings.kanbanRefreshPreferences.boards.some(b=>b.basePath===${JSON.stringify(renamed)})`);
	await open();
	assert.equal(
		await h.evaluate(`document.querySelector('[data-action="only-changed-refresh"]').getAttribute('aria-checked')`),
		'true',
	);
	assert.equal(await h.evaluate(`document.querySelector('[data-jql-addition-query]').value`), 'key = ' + key);
	h.check(
		'table-local JQL/mode settings survive Cancel, physical restart and Base rename without leaking into a second table',
		true,
	);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	const emptyFolder = 'Empty JQL board',
		emptyBase = 'Empty JQL board.base';
	const emptyDocument = structuredClone(document);
	emptyDocument.filters = { and: [`file.inFolder("${emptyFolder}")`] };
	emptyDocument.views[0].name = 'empty-jql-refresh';
	emptyDocument.views[0].jiraKanban = JSON.stringify({
		...config,
		viewId: 'empty-jql-refresh',
		creation: { folder: emptyFolder, templatePath: '' },
	});
	await h.seedJiraFixture('/jira-a', 'JQLMULTI-801');
	await h.seedJiraFixture('/jira-b', 'JQLMULTI-802');
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(emptyFolder)});
		await app.vault.create(${JSON.stringify(emptyBase)},${JSON.stringify(stringify(emptyDocument))});
		await app.workspace.openLinkText(${JSON.stringify(emptyBase)},'',false);return null})()`);
	await h.waitFor(
		`${view}.v2?.saveHost.readOrigin()?.basePath===${JSON.stringify(emptyBase)}&&${view}.v2.snapshot.cards.size===0`,
	);
	await open();
	await h.click('[data-jql-addition-enabled]');
	for (const [index, id, issue] of [
		[0, 'fixture-a', 'JQLMULTI-801'],
		[1, 'fixture-b', 'JQLMULTI-802'],
		[2, 'fixture-a', 'JQLMULTI-801'],
	]) {
		if (index) await h.click('[data-jql-addition-add]');
		await h.evaluate(`(()=>{
			const c=document.querySelectorAll('[data-jql-addition-connection]')[${index}];
			c.value=${JSON.stringify(id)};c.dispatchEvent(new Event('change'));
			const q=document.querySelectorAll('[data-jql-addition-query]')[${index}];
			q.value=${JSON.stringify('key = ' + issue)};q.dispatchEvent(new Event('input',{bubbles:true}));return null})()`);
	}
	await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
	await h.click('[data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelectorAll('[data-status-refresh-result="created"]').length===2`, 30000);
	await h.waitFor(`${view}.v2.snapshot.cards.size===2`);
	const multi = JSON.parse(parse(await h.readVault(emptyBase)).views[0].jiraKanban);
	assert.equal(multi.jira.connectionBindings.length, 2);
	await shot('006-empty-multiple-account-results');
	h.check(
		'an empty board imports two explicit accounts and deduplicates overlapping query rows while preserving both bindings',
		true,
	);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	const beforeOversize = (await h.ledger()).length;
	await open();
	await h.evaluate(`(()=>{const q=document.querySelector('[data-jql-addition-query]');
		q.value='project = JQLOVERSIZE';q.dispatchEvent(new Event('input',{bubbles:true}));return null})()`);
	await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
	await h.click('[data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelectorAll('[data-status-refresh-result="failed"]').length===1`, 30000);
	assert.equal(await h.evaluate(`${view}.v2.snapshot.cards.size`), 2);
	assert.equal(
		(await h.ledger()).slice(beforeOversize).filter((r) => r.path.includes('/issue/JQLOVERSIZE-')).length,
		0,
	);
	await shot('006-jql-oversize-result');
	h.check(
		'a paginated oversized real search fails before importing any truncated subset and retains existing notes',
		true,
	);
	await h.click(modal + ' [data-action="close-status-refresh"]');
	const cancelFolder = 'Cancelled JQL notes',
		cancelBase = 'Cancelled JQL.base';
	const cancelDocument = structuredClone(emptyDocument);
	cancelDocument.filters = { and: [`file.inFolder("${cancelFolder}")`] };
	cancelDocument.views[0].name = 'cancel-jql-refresh';
	cancelDocument.views[0].jiraKanban = JSON.stringify({
		...config,
		viewId: 'cancel-jql-refresh',
		creation: { folder: cancelFolder, templatePath: '' },
	});
	await h.seedJiraFixture('/jira-a', 'JQLCANCEL-804');
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(cancelFolder)});
		await app.vault.create(${JSON.stringify(cancelBase)},${JSON.stringify(stringify(cancelDocument))});
		await app.workspace.openLinkText(${JSON.stringify(cancelBase)},'',false);return null})()`);
	await h.waitFor(
		`${view}.v2?.saveHost.readOrigin()?.basePath===${JSON.stringify(cancelBase)}&&${view}.v2.snapshot.cards.size===0`,
	);
	await open();
	await h.click('[data-jql-addition-enabled]');
	await h.evaluate(`(()=>{
		const c=document.querySelector('[data-jql-addition-connection]');c.value='fixture-a';c.dispatchEvent(new Event('change'));
		const q=document.querySelector('[data-jql-addition-query]');q.value='key = JQLCANCEL-804';q.dispatchEvent(new Event('input',{bubbles:true}));return null})()`);
	await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
	assert.equal(
		(
			await fetch(jiraOrigin + '/__control', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'fault', contextPath: '/jira-a', kind: 'slow-search' }),
			})
		).status,
		200,
	);
	const cancelOffset = (await h.ledger()).length;
	await h.click('[data-action="confirm-status-refresh"]');
	let searching = false;
	for (let i = 0; i < 30; i++) {
		searching = (await h.ledger()).slice(cancelOffset).some((r) => r.path.includes('/search'));
		if (searching) break;
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	assert(searching, 'physical read-only search must be in flight before cancellation');
	await h.click(modal + ' [data-action="close-status-refresh"]');
	await new Promise((resolve) => setTimeout(resolve, 2200));
	assert.equal(
		await h.evaluate(
			`app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(${JSON.stringify(cancelFolder + '/')})).length`,
		),
		0,
	);
	assert.equal(
		(await h.ledger()).slice(cancelOffset).filter((r) => r.path.includes('/issue/JQLCANCEL-804')).length,
		0,
	);
	h.check('closing during a real delayed JQL search prevents subsequent issue GET, note creation and binding', true);
}
