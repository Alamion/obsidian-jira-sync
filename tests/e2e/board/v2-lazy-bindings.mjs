import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

export async function run(h, context) {
	const folder = 'lazy-binding-cards',
		base = 'Lazy bindings.base',
		count = 300;
	const settings = await h.readSettings(),
		connections = settings.connections;
	const a = connections.find((connection) => connection.connectionId === 'fixture-a');
	const b = connections.find((connection) => connection.connectionId === 'fixture-b');
	assert(a && b);
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const notes = Array.from({ length: count }, (_, index) => {
		const key = index === 16 ? 'LAZY-16' : `LAZY-${index + 1}`;
		const fields = {
			key,
			summary: `Card ${String(index).padStart(3, '0')}`,
			stage: index < 200 ? 'Inbox' : index < 240 ? 'Collapsed' : 'Nested',
			detail: 'Original detail',
			...(index > 240 ? { parent_key: 'LAZY-241' } : {}),
			...(index < 12 || index === 15 || index === 16 || index === 17
				? { customJiraUrl: `${b.jiraUrl}/browse/${key}` }
				: {}),
			...(index === 12 ? { customJiraUrl: `${b.jiraUrl}/browse/WRONG-1` } : {}),
			...(index === 13 ? { customJiraUrl: `${a.jiraUrl}-unconfigured/browse/${key}` } : {}),
			...(index === 14
				? { customJiraUrl: `${b.jiraUrl}/browse/${key}`, otherJiraUrl: `${a.jiraUrl}/browse/${key}` }
				: {}),
		};
		return {
			path: `${folder}/${String(index).padStart(3, '0')}.md`,
			fields,
			body: `---\n${stringify(fields)}---\nPreserve independent body ${index}.\n`,
		};
	});
	const config = {
		schemaVersion: 2,
		viewId: 'lazy-bindings',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': [
				{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false },
				{ id: 'collapsed', label: 'Collapsed', representedValues: ['Collapsed'], collapsed: true },
				{ id: 'nested', label: 'Nested', representedValues: ['Nested'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		presentation: {
			subtaskMode: 'nested',
			cardLayout: {
				titleProperty: 'note.summary',
				blocks: [{ id: 'detail', kind: 'text', property: 'note.detail', showLabel: true, empty: 'omit' }],
			},
		},
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		for(const item of ${JSON.stringify(notes)})await app.vault.create(item.path,item.body);
		const c=${JSON.stringify(config)},file=app.vault.getFileByPath(${JSON.stringify(notes[17].path)});
		c.jira.connectionBindings.push({path:file.path,fileCtime:file.stat.ctime,issueKey:'LAZY-18',connectionId:'fixture-b'});
		for(const item of ${JSON.stringify(notes.slice(240))}){
			const nested=app.vault.getFileByPath(item.path);
			c.jira.connectionBindings.push({path:nested.path,fileCtime:nested.stat.ctime,issueKey:item.fields.key,connectionId:'fixture-b'});
		}
		await app.vault.create(${JSON.stringify(base)},${JSON.stringify(
			stringify({
				filters: { and: [`file.inFolder("${folder}")`] },
				views: [
					{
						type: 'jira-kanban',
						name: 'Lazy bindings',
						groupBy: { property: 'stage', direction: 'ASC' },
						order: ['file.name', 'stage'],
						jiraKanban: 'CONFIG',
					},
				],
			}),
		)}.replace('CONFIG',JSON.stringify(JSON.stringify(c))));
	})()`);
	await h.waitFor(
		`app.vault.getMarkdownFiles().filter(file=>file.path.startsWith(${JSON.stringify(folder + '/')})).every(file=>!!app.metadataCache.getFileCache(file)?.frontmatter?.stage)`,
		60000,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		view = 'app.workspace.activeLeaf.view.controller.view';
	const card = (path) => surface + ` .jira-kanban-card[data-path="${path}"]`;
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(context.vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const offset = (await h.ledger()).length;
	await h.evaluate(`app.workspace.openLinkText(${JSON.stringify(base)},'',false).then(()=>null)`);
	await h.waitFor(`${view}.v2?.snapshot.cards.size===${count}&&!!${view}.v2.saveHost.readOrigin()`);
	const initial = await h.evaluate(`({
		materialized:${view}.v2.cards.size, source:${view}.v2.snapshot.cards.size,
		collapsed:document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="collapsed"] .jira-kanban-card')}).length,
		scope:${view}.v2.capturePosition(app.vault.getFileByPath(${JSON.stringify(notes[0].path)}))?.siblings.length,
		nested:document.querySelectorAll(${JSON.stringify(card(notes[240].path) + ' .jira-kanban-children .jira-kanban-card')}).length
	})`);
	assert(initial.materialized > 0 && initial.materialized < 120, JSON.stringify(initial));
	assert.equal(initial.source, count);
	assert.equal(initial.collapsed, 0);
	assert.equal(initial.scope, 200);
	assert(initial.nested > 0 && initial.nested < 59);
	await shot('lazy-initial-dark');
	const beforeKeyboard = await h.evaluate(`(()=>{
		const button=document.querySelector(${JSON.stringify(surface + ' [data-column-id="inbox"] > .jira-kanban-column-body > [data-action="load-more-cards"]')});
		button.focus();return ${view}.v2.cards.size;
	})()`);
	await shot('lazy-load-more-focus-dark');
	for (const type of ['keyDown', 'keyUp'])
		await h.client.send('Input.dispatchKeyEvent', {
			type,
			key: 'Enter',
			code: 'Enter',
			windowsVirtualKeyCode: 13,
			...(type === 'keyDown' ? { text: '\r', unmodifiedText: '\r' } : {}),
		});
	await h.waitFor(
		`${view}.v2.cards.size>${beforeKeyboard}&&document.activeElement?.matches('.jira-kanban-summary')`,
		15000,
	);
	h.check(
		'300-card source retains all hierarchy and 200-root rank scope while constructing only bounded flat/nested prefixes and no collapsed-column cards',
		true,
	);

	await h.click(card(notes[0].path) + ' [data-action="note-menu"]');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Move to bottom');if(!item)return false;item.dataset.lazyBottom='';return true;})()`,
	);
	await h.click('[data-lazy-bottom]');
	await h.waitFor(
		`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').cardPlacement?.['note.stage']?.manualOrder?.inbox?.at(-1)?.path===${JSON.stringify(notes[0].path)}`,
		30000,
	);
	const rank = await h.evaluate(
		`JSON.parse(${view}.v2.saveHost.readOrigin().raw).cardPlacement['note.stage'].manualOrder.inbox`,
	);
	assert.equal(rank.length, 200);
	assert.equal(rank.at(-2).path, notes[199].path);
	await h.evaluate(
		`app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(notes[180].path)}),fm=>{fm.summary='Fresh deferred target';fm.detail='New-generation detail';}).then(()=>null)`,
	);
	await h.waitFor(
		`${view}.v2.snapshot.cards.get(${JSON.stringify(notes[180].path)})?.summary==='Fresh deferred target'`,
		30000,
	);
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(surface + ' input[type="search"]')});input.value='Fresh deferred target';input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(card(notes[180].path))})?.textContent.includes('New-generation detail')`,
		30000,
	);
	assert.equal(await h.evaluate(`${view}.v2.model.sourcePaths.size`), 1);
	await shot('lazy-full-source-search-dark');
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(surface + ' input[type="search"]')});input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	await h.waitFor(`${view}.v2.model.columns.find(column=>column.id==='inbox').totalCount===200`);
	h.check(
		'native Move to bottom persists every unloaded sibling; full-source search materializes an updated deferred card from the current query generation',
		true,
	);

	const openSettings = async () => {
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.lazySettings='';return true;})()`,
		);
		await h.click('[data-lazy-settings]');
		await h.click('[data-section="jira-bindings"] > .jira-collapsible-header');
		await h.waitFor(`document.querySelector('[data-action="accept-all-bindings"]')?.disabled===false`);
	};
	await openSettings();
	await shot('bindings-accept-all-dark');
	await h.evaluate(
		`(()=>{const input=document.querySelector('[data-action="binding-search"]');input.value='Card 000';input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	await h.evaluate(
		`app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(notes[0].path)}),fm=>{fm.customJiraUrl=${JSON.stringify(b.jiraUrl + '/browse/CHANGED-1')};}).then(()=>null)`,
	);
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(notes[0].path)}))?.frontmatter?.customJiraUrl===${JSON.stringify(b.jiraUrl + '/browse/CHANGED-1')}`,
	);
	await h.click('[data-action="accept-all-bindings"]');
	await shot('bindings-accepted-draft-dark');
	assert.match(
		await h.evaluate(`document.querySelector('.jira-kanban-bindings-editor [role="status"]').textContent`),
		/72 confirmed/,
	);
	assert.equal(await h.evaluate(`JSON.parse(${view}.config.get('jiraKanban')).jira.connectionBindings.length`), 61);
	await h.click('[data-action="cancel-board-settings"]');
	assert.equal(await h.evaluate(`JSON.parse(${view}.config.get('jiraKanban')).jira.connectionBindings.length`), 61);
	await h.evaluate(
		`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(notes[0].path)}),${JSON.stringify(notes[0].body)}).then(()=>null)`,
	);
	await h.waitFor(`${view}.v2.connectionSuggestions.get(${JSON.stringify(notes[0].path)})==='fixture-b'`, 15000);
	await openSettings();
	await h.click('[data-action="accept-all-bindings"]');
	await h.click('[data-action="apply-board-settings"]');
	await h.waitFor(
		`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').jira?.connectionBindings.length===73`,
		30000,
	);
	const bindings = await h.evaluate(`JSON.parse(${view}.v2.saveHost.readOrigin().raw).jira.connectionBindings`);
	for (let index = 0; index < 12; index++)
		assert(bindings.some((binding) => binding.path === notes[index].path && binding.connectionId === 'fixture-b'));
	for (const index of [12, 13, 14, 15, 16]) assert(!bindings.some((binding) => binding.path === notes[index].path));
	for (const item of notes.filter((_, index) => index !== 180)) await h.assertVaultUnchanged(item.path, item.body);
	assert.equal((await h.ledger()).length, offset);
	assert.deepEqual((await h.readSettings()).connections, settings.connections);
	h.check(
		'Accept all spans filtered/paginated source, rechecks a URL changed after opening settings, requires Apply, Cancel discards it, preserves existing binds/notes and skips conflicts without Jira traffic',
		true,
	);
	await h.evaluate(`localStorage.setItem('language','ru')`);
	await h.saveLayout();
	await h.reload(`app.workspace.layoutReady&&app.plugins.plugins['jira-sync']?.kanbanAvailability.available`);
	await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
	await h.waitFor(`${view}.v2?.model?.sourcePaths.size===300 &&
		document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length>0`);
	await h.evaluate(
		`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit?.collapse();app.workspace.rightSplit?.collapse();window.__lazyResized=false;window.addEventListener('resize',()=>window.__lazyResized=true,{once:true})`,
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 520,
		height: 820,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.waitFor(`innerWidth===520 && window.__lazyResized===true`);
	await shot('lazy-narrow-light');
	await h.click(surface + ' [data-action="board-menu"]');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Настройки доски');if(!item)return false;item.dataset.lazySettings='';return true;})()`,
	);
	await h.click('[data-lazy-settings]');
	await h.click('[data-section="jira-bindings"] > .jira-collapsible-header');
	await h.evaluate(
		`document.querySelector('[data-action="accept-all-bindings"]').closest('.setting-item').scrollIntoView({block:'center'})`,
	);
	await h.bounds('[data-action="accept-all-bindings"]');
	await h.evaluate(`document.querySelector('[data-action="accept-all-bindings"]').focus()`);
	await shot('bindings-accept-all-narrow-light');
	assert(await h.evaluate(`document.querySelector('[data-action="accept-all-bindings"]').disabled`));
	await h.bounds('[data-action="apply-board-settings"]');
	await shot('bindings-footer-narrow-light');
	await h.click('[data-action="cancel-board-settings"]');
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(`localStorage.setItem('language','en')`);
	await h.saveLayout();
	await h.reload(`app.workspace.layoutReady&&app.plugins.plugins['jira-sync']?.kanbanAvailability.available`);
}
