import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const dataset = manifest.datasets['v2-mixed'],
		path = 'V2 diagnostics.base';
	await h.waitFor(
		`${JSON.stringify(dataset.paths)}.every(path=>!!app.metadataCache.getFileCache(app.vault.getFileByPath(path))?.frontmatter?.key)`,
		30000,
	);
	const legacy = JSON.parse(parse(await h.readVault(dataset.base)).views[0].jiraKanban);
	const candidates = await h.evaluate(
		`(()=>{const seen=new Set();return ${JSON.stringify(dataset.paths)}.map(path=>{const file=app.vault.getAbstractFileByPath(path),fm=app.metadataCache.getFileCache(file)?.frontmatter??{};return {path,fileCtime:file.stat.ctime,key:fm.key,stage:fm.stage};}).filter(note=>{if(typeof note.key!=='string'||!note.key||seen.has(note.key))return false;seen.add(note.key);return true;}).slice(0,12);})()`,
	);
	assert.equal(candidates.length, 12);
	const tracked = candidates.find((note) => typeof note.stage === 'string' && note.stage && note.stage !== 'Inbox'),
		visible = candidates.find((note) => note.stage === 'Inbox');
	assert(tracked && visible);
	const config = {
		schemaVersion: 2,
		viewId: 'diagnostics',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': [{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false }],
		},
		unlistedPolicy: 'hidden',
		presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: candidates.map((note) => ({
				path: note.path,
				fileCtime: note.fileCtime,
				issueKey: note.key,
				connectionId: 'diagnostic-missing-account',
			})),
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const document = {
		filters: { and: ['file.inFolder("v2-mixed-cards")'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Diagnostics',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'stage', 'key'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	const pending = {
		operationId: 'diagnostic-pending',
		connectionId: 'diagnostic-missing-recovery',
		expectedBaseUrl: 'https://diagnostics.invalid',
		expectedAccount: 'diagnostic-missing-recovery',
		issueKey: tracked.key,
		filePath: tracked.path,
		fileCtime: tracked.fileCtime,
		originBasePath: path,
		originViewName: 'Diagnostics',
		localProperty: 'stage',
		statusProperty: 'status',
		jiraField: 'status',
		mappingSignature: 'diagnostic-fixture',
		reason: 'outcome-unknown',
		createdAt: 1,
	};
	const outdated = {
		connectionId: pending.connectionId,
		expectedBaseUrl: pending.expectedBaseUrl,
		expectedAccount: pending.expectedAccount,
		issueKey: tracked.key,
		filePath: tracked.path,
		fileCtime: tracked.fileCtime,
		statusProperty: 'status',
		mappingSignature: 'diagnostic-fixture',
		observedLocalStatus: 'Old',
		observedJiraStatus: { id: 'new', name: 'New' },
		observedAt: 2,
	};
	const settings = await h.readSettings(),
		ledger = (await h.ledger()).length,
		before = await Promise.all(candidates.map((note) => h.readVault(note.path)));
	await h.evaluate(
		`(async()=>{const plugin=app.plugins.plugins['jira-sync'];plugin.settings.pendingKanbanSync={schemaVersion:1,entries:[${JSON.stringify(pending)}]};plugin.settings.outdatedKanbanStatus={schemaVersion:1,entries:[${JSON.stringify(outdated)}]};await plugin.saveSettings();await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(document))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		modal = '.jira-kanban-diagnostics',
		summary = surface + ' [data-action="board-diagnostics"]';
	await h.waitFor(`document.querySelector(${JSON.stringify(summary)})?.textContent.includes('3')`, 30000);
	const toolbarSizes = await h.evaluate(
		`(()=>{const bar=document.querySelector(${JSON.stringify(surface)} + ' .jira-kanban-toolbar');if(!bar)return null;const field=bar.querySelector('input[type="search"]');const buttons=[...bar.querySelectorAll('button')].filter(button=>!button.hidden);if(!field||!buttons.length)return null;const h=field.getBoundingClientRect().height;return {field:h,buttons:buttons.map(button=>button.getBoundingClientRect().height),centers:buttons.map(button=>Math.round((button.getBoundingClientRect().top+button.getBoundingClientRect().bottom)/2)),fieldCenter:Math.round((field.getBoundingClientRect().top+field.getBoundingClientRect().bottom)/2)};})()`,
	);
	assert(toolbarSizes, 'board toolbar with search field and buttons');
	assert(
		toolbarSizes.buttons.every((height) => Math.abs(height - toolbarSizes.field) <= 1),
		`toolbar buttons match the search field height: ${JSON.stringify(toolbarSizes)}`,
	);
	assert(
		toolbarSizes.centers.every((center) => Math.abs(center - toolbarSizes.fieldCenter) <= 2),
		`toolbar controls share the search field centerline: ${JSON.stringify(toolbarSizes)}`,
	);
	h.check('board toolbar buttons match the search field height and centerline', true);
	const extraScope = { ...pending, operationId: 'diagnostic-extra', connectionId: 'diagnostic-extra-account' };
	await h.evaluate(
		`(()=>{app.plugins.plugins['jira-sync'].settings.pendingKanbanSync={schemaVersion:1,entries:[${JSON.stringify(pending)},${JSON.stringify(extraScope)}]};app.workspace.activeLeaf.view.controller.view.updateMoveState();return null;})()`,
	);
	assert(await h.evaluate(`document.querySelector('.workspace-leaf.mod-active .jira-kanban-notices').hidden`));
	await h.click(surface + ' [data-action="board-menu"]');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Activity history');if(!item)return false;item.dataset.diagnosticActivity='';return true;})()`,
	);
	await h.click('[data-diagnostic-activity]');
	await h.waitFor(
		`document.querySelector('.jira-kanban-activity')?.textContent.includes(${JSON.stringify(extraScope.connectionId)})`,
	);
	await h.evaluate(
		`document.querySelector('.jira-kanban-activity').closest('.modal').querySelector(':is(.modal-close-button,.modal-header-button)').click()`,
	);
	await h.evaluate(
		`(()=>{app.plugins.plugins['jira-sync'].settings.pendingKanbanSync={schemaVersion:1,entries:[${JSON.stringify(pending)}]};app.workspace.activeLeaf.view.controller.view.updateMoveState();return null;})()`,
	);
	const baseBefore = await h.readVault(path);
	const open = async () => {
		await h.click(summary);
		await h.waitFor(`document.querySelector(${JSON.stringify(modal)})`);
	};
	const close = async () =>
		h.evaluate(
			`document.querySelector(${JSON.stringify(modal)}).closest('.modal').querySelector(':is(.modal-close-button,.modal-header-button)').click()`,
		);
	const search = async (value) =>
		h.evaluate(
			`(()=>{const input=document.querySelector(${JSON.stringify(modal + ' [data-diagnostic-search]')});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
		);
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await h.click(surface + ' .jira-kanban-card[data-path="' + visible.path + '"] [data-action="card-diagnostics"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(modal)})`);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(modal + ' [data-diagnostic-path]')}).length`),
		1,
	);
	assert.equal(await h.evaluate(`app.workspace.getActiveFile().path`), path);
	await close();
	await open();
	const options = await h.evaluate(
		`[...document.querySelectorAll(${JSON.stringify(modal + ' select:not([aria-hidden="true"]) option')})].map(o=>({value:o.value,text:o.textContent}))`,
	);
	assert.equal(options.length, 4, JSON.stringify(options));
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(modal + ' [data-diagnostic-path]')}).length`),
		8,
	);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-readonly')}).length`),
		0,
	);
	await close();
	await h.click(surface + ' .jira-kanban-card[data-path="' + visible.path + '"] [data-action="note-menu"]');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Rename note');if(!item)return false;item.dataset.diagnosticBlockedRename='true';return true;})()`,
	);
	await h.click('[data-diagnostic-blocked-rename="true"]');
	await h.waitFor(
		`[...document.querySelectorAll('.notice')].some(notice=>notice.textContent.includes('safely validated'))`,
	);
	assert.equal(await h.evaluate(`!!document.querySelector('.jira-kanban-note-action')`), false);
	await open();
	await h.assertVaultUnchanged(path, baseBefore);
	h.check(
		'repeated binding failures form one group; visible cards use owned compact indicators, card inspection isolates one note and the full inspector paginates eight rows without opening a note',
		true,
	);
	await search(tracked.path);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(modal + ' [data-diagnostic-path]')}).length`),
		1,
	);
	const details = await h.evaluate(
		`document.querySelector(${JSON.stringify(modal + ' [data-diagnostic-path]')}).textContent`,
	);
	assert(details.includes('hidden') && details.includes('Pending') && details.includes('outdated'), details);
	await shot('diagnostics-hidden-evidence-dark');
	await close();
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(surface + ' input[type="search"]')});input.value='no diagnostic note matches this';input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
	);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===0`);
	await open();
	assert(
		(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(modal + ' .jira-kanban-inspector-controls > p')}).textContent`,
			)
		).includes('12'),
	);
	await close();
	h.check(
		'hidden/filtered notes retain simultaneous pending and outdated evidence; an empty search result does not remove the board diagnostic summary or clear durable state',
		true,
	);
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(surface + ' input[type="search"]')});input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
	);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length>0`);
	await open();
	await search(tracked.path);
	await h.evaluate(
		`(()=>{const plugin=app.plugins.plugins['jira-sync'];plugin.settings.pendingKanbanSync={schemaVersion:999,opaque:'preserve'};plugin.settings.outdatedKanbanStatus={schemaVersion:999,opaque:'preserve'};app.workspace.activeLeaf.view.controller.view.updateMoveState();return null;})()`,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(modal + ' select:not([aria-hidden="true"]) option')}).length`,
		),
		5,
	);
	const unknown = await h.evaluate(
		`document.querySelector(${JSON.stringify(modal + ' [data-diagnostic-path]')}).textContent`,
	);
	assert(unknown.includes('Pending') && unknown.includes('outdated'));
	await h.evaluate(
		`(()=>{const plugin=app.plugins.plugins['jira-sync'];plugin.settings.pendingKanbanSync={schemaVersion:1,entries:[${JSON.stringify(pending)}]};plugin.settings.outdatedKanbanStatus={schemaVersion:1,entries:[${JSON.stringify(outdated)}]};app.workspace.activeLeaf.view.controller.view.updateMoveState();return null;})()`,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(modal + ' select:not([aria-hidden="true"]) option')}).length`,
		),
		4,
	);
	await close();
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`document.querySelector(${JSON.stringify(summary)})?.textContent.includes('3')`, 30000);
	await open();
	await search(tracked.path);
	assert(
		(
			await h.evaluate(`document.querySelector(${JSON.stringify(modal + ' [data-diagnostic-path]')}).textContent`)
		).includes('outdated'),
	);
	await close();
	h.check(
		'unknown journal versions retain previously known exact-note badges and add an unreadable-store group; supported rereads remove only that error, and saved pending/outdated evidence survives a physical restart',
		true,
	);
	await open();
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await shot('diagnostics-narrow-light');
	const bounds = await h.evaluate(
		`(()=>{const el=document.querySelector(${JSON.stringify(modal)});return {width:el.clientWidth,scroll:el.scrollWidth};})()`,
	);
	assert(bounds.scroll <= bounds.width + 2, JSON.stringify(bounds));
	await close();
	await h.evaluate(`localStorage.setItem('language','ru')`);
	await open();
	await h.waitFor(`document.querySelector(${JSON.stringify(modal)}).textContent.includes('истории активности')`);
	await shot('diagnostics-narrow-ru-light');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	const excluded = structuredClone(document);
	excluded.filters.and.push('file.path != ' + JSON.stringify(tracked.path));
	await h.evaluate(
		`(async()=>{await app.vault.modify(app.vault.getAbstractFileByPath(${JSON.stringify(path)}),${JSON.stringify(stringify(excluded))});return null;})()`,
	);
	await h.waitFor(`!document.querySelector(${JSON.stringify(modal)})`);
	await h.evaluate(`localStorage.setItem('language','en')`);
	h.check(
		'the native inspector stays bounded in narrow/light UI and closes on a new native result generation so old row callbacks cannot act on replacement source data',
		true,
	);
	await h.waitFor(
		`!app.workspace.activeLeaf.view.controller.view.v2.snapshot.cards.has(${JSON.stringify(tracked.path)})`,
	);
	assert(await h.evaluate(`document.querySelector('.workspace-leaf.mod-active .jira-kanban-notices').hidden`));
	await h.click(surface + ' [data-action="board-menu"]');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Activity history');if(!item)return false;item.dataset.diagnosticActivity='';return true;})()`,
	);
	await h.click('[data-diagnostic-activity]');
	await h.waitFor(
		`document.querySelector('.jira-kanban-activity')?.textContent.includes(${JSON.stringify(tracked.path)})`,
	);
	assert(
		await h.evaluate(
			`document.querySelector('.jira-kanban-activity').textContent.includes('Unresolved state across the vault')`,
		),
	);
	await h.evaluate(
		`document.querySelector('.jira-kanban-activity').closest('.modal').querySelector(':is(.modal-close-button,.modal-header-button)').click()`,
	);
	h.check(
		'native-source exclusion never reintroduces a card; activity retains captured out-of-source paths and pending/outdated reasons without restoring the legacy notice stream',
		true,
	);
	const clean = {
		...document,
		views: [
			{
				...document.views[0],
				jiraKanban: JSON.stringify({ ...config, jira: { ...config.jira, connectionBindings: [] } }),
			},
		],
	};
	await h.evaluate(
		`(async()=>{const plugin=app.plugins.plugins['jira-sync'];plugin.settings.pendingKanbanSync=${JSON.stringify(settings.pendingKanbanSync)};plugin.settings.outdatedKanbanStatus=${JSON.stringify(settings.outdatedKanbanStatus)};await plugin.saveSettings();await app.vault.modify(app.vault.getAbstractFileByPath(${JSON.stringify(path)}),${JSON.stringify(stringify(clean))});return null;})()`,
	);
	await h.waitFor(`document.querySelector(${JSON.stringify(summary)})?.hidden===true`);
	for (let index = 0; index < candidates.length; index++)
		await h.assertVaultUnchanged(candidates[index].path, before[index]);
	assert.equal((await h.ledger()).length, ledger);
	h.check(
		'removing fixture evidence restores clean ordinary cards with no diagnostic clutter; the viewing/filtering/restart journey leaves sampled notes byte-identical and sends zero Jira requests',
		true,
	);
}
