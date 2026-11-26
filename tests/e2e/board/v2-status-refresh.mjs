import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createSuite, status } from './us3-common.mjs';

export const fixtures = ['us3-service'];
export async function run(h, context) {
	const s = await createSuite(h, context, 'v2-inbound-status', 'us3-service');
	const folder = 'v2-status-selected',
		path = 'V2 status refresh.base',
		legacyPath = 'Status evidence.base';
	const selected = s.cards
		.filter(
			(card, index, cards) =>
				cards.findIndex(
					(other) => other.key === card.key && other.account.connectionId === card.account.connectionId,
				) === index,
		)
		.slice(0, 12)
		.map((card, index) => ({
			...card,
			path: `${folder}/${index + 1}.md`,
			fields: {
				...card.fields,
				summary: index < 10 ? `KEEP-MATCH ${index + 1}` : `OTHER ${index + 1}`,
				status: 'To Do',
				stage: 'Local stage',
			},
		}));
	assert.equal(selected.length, 12);
	await h.evaluate(
		`(async()=>{await app.vault.createFolder(${JSON.stringify(folder)});for(const note of ${JSON.stringify(selected.map((note) => ({ path: note.path, text: '---\n' + stringify(note.fields) + '---\nBody stays intact.\n' })))})await app.vault.create(note.path,note.text);return null;})()`,
	);
	const stamps = await h.evaluate(
		`${JSON.stringify(selected)}.map(note=>app.vault.getFileByPath(note.path).stat.ctime)`,
	);
	const template = parse(await h.readVault('moves.base')),
		legacy = JSON.parse(template.views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'inbound-status',
		mode: 'jira',
		columnsByProperty: {
			'note.status': ['To Do', 'In Progress', 'Review', 'Done'].map((value, index) => ({
				id: `status-${index}`,
				label: value,
				representedValues: [value],
				collapsed: false,
			})),
		},
		unlistedPolicy: 'column',
		presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: selected.map((note, index) => ({
				path: note.path,
				fileCtime: stamps[index],
				issueKey: note.key,
				connectionId: note.account.connectionId,
			})),
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const base = {
		filters: { and: [`file.inFolder("${folder}")`] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Inbound status',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'status', 'key', 'stage'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		progress = '.jira-kanban-status-refresh';
	const stable = async () => {
		await h.waitFor(
			`(()=>{const view=app.workspace.activeLeaf.view.controller?.view;if(view?.v2?.snapshot.cards.size!==12)return false;const state=globalThis.__statusGeneration??={generation:-1,stable:0};if(state.generation!==view.generation){state.generation=view.generation;state.stable=0;}else state.stable++;return state.stable>=3;})()`,
			30000,
		);
		await h.evaluate(`delete globalThis.__statusGeneration`);
	};
	const closeProgress = async () =>
		h.evaluate(
			`document.querySelector(${JSON.stringify(progress)}).closest('.modal').querySelector('.modal-close-button').click()`,
		);
	const openBoardRefresh = async (locale = 'en') => {
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Refresh statuses from Jira');if(!item)return false;item.dataset.statusMenu='true';return true;})()`,
		);
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.click('[data-status-menu]');
		await h.waitFor(`document.querySelector(${JSON.stringify(progress)})`);
	};
	await stable();
	const original = await Promise.all(selected.map((note) => h.readVault(note.path)));
	for (const note of selected)
		await s.control({ action: 'patch-issue', ...note.account, issueKey: note.key, fields: { status: status(4) } });
	const offset = (await h.ledger()).length;
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="status-0"] .jira-kanban-card')}).length`,
		),
		12,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(surface + ' [data-action="board-diagnostics"]')}).hidden`,
		),
		true,
	);
	await openBoardRefresh();
	assert((await h.evaluate(`document.querySelector(${JSON.stringify(progress)}).textContent`)).includes('12'));
	const confirmationImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(
		join(dirname(context.vaultPath), 'status-refresh-confirmation.png'),
		Buffer.from(confirmationImage.data, 'base64'),
	);
	await closeProgress();
	for (const [locale, theme, width, height] of [
		['en', 'dark', 1440, 900],
		['en', 'light', 420, 600],
		['ru', 'dark', 1440, 900],
		['ru', 'light', 420, 600],
	]) {
		await openBoardRefresh(locale);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}')`,
		);
		await h.waitFor(
			`(()=>{const modal=document.querySelector('.jira-kanban-status-refresh-modal');return modal&&modal.getBoundingClientRect().bottom<=innerHeight;})()`,
		);
		const bounds = await h.evaluate(
			`(()=>{const modal=document.querySelector('.jira-kanban-status-refresh-modal'),content=modal.querySelector('.modal-content'),footer=modal.querySelector('.jira-kanban-inspector-footer');return {height:modal.clientHeight,outer:modal.scrollHeight-modal.clientHeight,content:content.scrollHeight-content.clientHeight,horizontal:content.scrollWidth-content.clientWidth,footerBottom:footer.getBoundingClientRect().bottom,bottom:modal.getBoundingClientRect().bottom};})()`,
		);
		assert(
			bounds.outer <= 1 && bounds.content <= 1 && bounds.horizontal <= 1 && bounds.footerBottom <= bounds.bottom,
			JSON.stringify(bounds),
		);
		if (height === 900) assert(bounds.height < 600, JSON.stringify(bounds));
		assert.equal(
			await h.evaluate(
				`document.querySelectorAll('.jira-kanban-status-refresh .jira-kanban-inspector-list .setting-item').length`,
			),
			3,
		);
		assert(
			await h.evaluate(
				`document.querySelector('[data-action="confirm-status-refresh"]').classList.contains('mod-cta')`,
			),
		);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(
			join(dirname(context.vaultPath), `status-confirm-${locale}-${theme}-${width}.png`),
			Buffer.from(image.data, 'base64'),
		);
		await closeProgress();
		await h.client.send('Emulation.clearDeviceMetricsOverride');
		await h.evaluate(
			`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
		);
	}
	h.check(
		'confirmation is compact and structured with a primary action and reachable controls in EN/RU, light/dark and narrow layouts',
		true,
	);
	assert.equal((await h.ledger()).length, offset);
	for (const [index, note] of selected.entries()) await h.assertVaultUnchanged(note.path, original[index]);
	h.check(
		'remote Jira status changes do not poll or move a Bases card; cancelling confirmation sends no request or write',
		true,
	);
	await openBoardRefresh();
	await h.click(progress + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="updated"]').length`), 12);
	await closeProgress();
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="status-3"] .jira-kanban-card')}).length===12`,
		30000,
	);
	const firstRequests = (await h.ledger()).slice(offset);
	assert.equal(firstRequests.length, 12);
	assert(firstRequests.every((row) => row.method === 'GET' && row.requestedFields?.join(',') === 'status'));
	for (const note of selected) {
		const text = await h.readVault(note.path),
			fm = parse(text.split('---')[1]);
		assert.deepEqual(fm, { ...note.fields, status: 'Done' });
		assert(text.endsWith('Body stays intact.\n'));
	}
	h.check(
		'board-menu inbound refresh reads only status, updates all 12 exact bound notes and moves status-grouped cards without Jira mutations or other-field edits',
		true,
	);
	// Generate authentic retained outdated evidence through existing GET-only V1 preflight.
	for (const note of selected)
		await s.control({ action: 'patch-issue', ...note.account, issueKey: note.key, fields: { status: status(3) } });
	const evidence = structuredClone(base);
	evidence.views[0].name = 'Legacy status evidence';
	const options = structuredClone(legacy);
	options.connectionBindings = config.jira.connectionBindings.map(({ path, issueKey, connectionId }) => ({
		path,
		issueKey,
		connectionId,
	}));
	evidence.views[0].jiraKanban = JSON.stringify(options);
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(legacyPath)},${JSON.stringify(stringify(evidence))});await app.workspace.openLinkText(${JSON.stringify(legacyPath)},'',false);return null;})()`,
	);
	await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.latest?.snapshot.cards.size===12`, 30000);
	await h.evaluate(
		`(async()=>{const view=app.workspace.activeLeaf.view.controller.view,runtime=app.plugins.plugins['jira-sync'].kanbanRuntime;for(const card of view.latest.snapshot.cards.values())await runtime.run(view.sourceView,card.issueRef,service=>service.preflight(card.issueRef,[]));return null;})()`,
	);
	assert.equal(
		(await h.readSettings()).outdatedKanbanStatus.entries.filter((entry) => entry.filePath.startsWith(folder + '/'))
			.length,
		12,
	);
	await h.evaluate(`(async()=>{await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`);
	await stable();
	await h.click(surface + ' [data-action="board-diagnostics"]');
	await h.waitFor(`document.querySelector('.jira-kanban-diagnostics')`);
	await h.evaluate(
		`(()=>{const search=document.querySelector('[data-diagnostic-search]');search.value='KEEP-MATCH';search.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-diagnostic-path]').length`), 8);
	await h.click('[data-action="refresh-filtered-statuses"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})`);
	assert((await h.evaluate(`document.querySelector(${JSON.stringify(progress)}).textContent`)).includes('10'));
	const filteredOffset = (await h.ledger()).length;
	await h.click(progress + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="updated"]').length`), 10);
	const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(context.vaultPath), 'status-refresh-results.png'), Buffer.from(image.data, 'base64'));
	await closeProgress();
	const filteredRequests = (await h.ledger()).slice(filteredOffset);
	assert.equal(filteredRequests.length, 10);
	assert(filteredRequests.every((row) => row.method === 'GET'));
	for (const [index, note] of selected.entries()) {
		const fm = parse((await h.readVault(note.path)).split('---')[1]);
		assert.deepEqual(fm, { ...note.fields, status: index < 10 ? 'Review' : 'Done' });
	}
	const remaining = (await h.readSettings()).outdatedKanbanStatus.entries.filter((entry) =>
		entry.filePath.startsWith(folder + '/'),
	);
	assert.equal(remaining.length, 2);
	assert(remaining.every((entry) => selected.slice(10).some((note) => note.path === entry.filePath)));
	assert.equal((await h.readSettings()).pendingKanbanSync.entries.length, 0);
	h.check(
		'diagnostic search refreshes all 10 matches beyond page one, clears only verified warnings and leaves the two nonmatching notes/evidence unchanged',
		true,
	);
	config.jira.connectionBindings[0].fileCtime = 0;
	base.views[0].jiraKanban = JSON.stringify(config);
	await h.evaluate(
		`(async()=>{await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(path)}),${JSON.stringify(stringify(base))});return null;})()`,
	);
	await stable();
	await h.click(surface + ' [data-action="board-diagnostics"]');
	await h.waitFor(`document.querySelector('.jira-kanban-diagnostics')`);
	await h.evaluate(
		`(()=>{const search=document.querySelector('[data-diagnostic-search]');search.value='KEEP-MATCH 1';search.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-diagnostic-path]').length`), 1);
	const staleOffset = (await h.ledger()).length,
		staleBytes = await h.readVault(selected[0].path);
	await h.click('[data-action="refresh-filtered-statuses"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})`);
	await h.click(progress + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="skipped"]').length`), 1);
	assert.equal((await h.ledger()).length, staleOffset);
	await h.assertVaultUnchanged(selected[0].path, staleBytes);
	await closeProgress();
	h.check('an obsolete exact-note binding is reported as skipped without GET, auto-rebinding or local edits', true);
	config.jira.connectionBindings[0].fileCtime = stamps[0];
	config.columnsByProperty['note.stage'] = [
		{ id: 'local-stage', label: 'Local stage', representedValues: ['Local stage'], collapsed: false },
	];
	base.views[0].groupBy.property = 'stage';
	base.views[0].jiraKanban = JSON.stringify(config);
	await h.evaluate(
		`(async()=>{await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(path)}),${JSON.stringify(stringify(base))});return null;})()`,
	);
	await h.evaluate(
		`(async()=>{await app.workspace.openLinkText(${JSON.stringify(selected[0].path)},'',false);await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.v2?.snapshot.property==='note.stage'`, 30000);
	await stable();
	for (const note of selected)
		await s.control({ action: 'patch-issue', ...note.account, issueKey: note.key, fields: { status: status(2) } });
	await openBoardRefresh();
	await h.click(progress + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="updated"]').length`), 12);
	await closeProgress();
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="local-stage"] .jira-kanban-card')}).length`,
		),
		12,
	);
	for (const note of selected) {
		const fm = parse((await h.readVault(note.path)).split('---')[1]);
		assert.deepEqual(fm, { ...note.fields, status: 'In Progress' });
	}
	h.check(
		'status refresh leaves independently grouped local stages untouched while updating the Jira status property',
		true,
	);
}
