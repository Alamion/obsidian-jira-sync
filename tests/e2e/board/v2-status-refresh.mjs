import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createSuite, status } from './us3-common.mjs';

export const fixtures = ['us3-service'];
export async function run(h, context) {
	await h.waitFor(
		`![...document.querySelectorAll('.notice')].some(el=>/индексир|indexing/i.test(el.textContent))`,
		60000,
	);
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
		.filter((_card, index, cards) => index < 9 || index >= cards.length - 3)
		.map((card, index) => ({
			...card,
			path: `${folder}/${index + 1}.md`,
			fields: {
				...card.fields,
				priority: card.fields.priority ?? 'Low',
				summary: index < 10 ? `KEEP-MATCH ${index + 1}` : `OTHER ${index + 1}`,
				status: 'To Do',
				stage: 'Local stage',
			},
		}));
	assert.equal(selected.length, 12);
	assert.equal(new Set(selected.map((note) => note.account.connectionId)).size, 2);
	await h.evaluate(
		`(async()=>{await app.vault.createFolder(${JSON.stringify(folder)});for(const note of ${JSON.stringify(selected.map((note) => ({ path: note.path, text: '---\n' + stringify(note.fields) + '---\nBody stays intact.\n' })))})await app.vault.create(note.path,note.text);return null;})()`,
	);
	await h.waitFor(
		`${JSON.stringify(selected.map((note) => note.path))}.every(path=>app.metadataCache.getFileCache(app.vault.getFileByPath(path))?.frontmatter?.status==='To Do')`,
		60000,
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
	const closeProgress = async () => h.click(progress + ' [data-action="close-status-refresh"]');
	const openStatusRepair = async (locale = 'en') => {
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.click(surface + ' [data-action="board-diagnostics"]');
		await h.waitFor(`document.querySelector('.jira-kanban-diagnostics')`);
		await h.click('[data-action="refresh-filtered-statuses"]');
		await h.waitFor(`document.querySelector(${JSON.stringify(progress)})`);
	};
	// Status-only repair is entered only from diagnostics, never a second global refresh.
	const recordEvidence = async () => {
		const evidence = structuredClone(base);
		evidence.views[0].name = 'Legacy status evidence';
		evidence.views[0].groupBy.property = 'status';
		const options = structuredClone(legacy);
		options.connectionBindings = config.jira.connectionBindings.map(({ path, issueKey, connectionId }) => ({
			path,
			issueKey,
			connectionId,
		}));
		evidence.views[0].jiraKanban = JSON.stringify(options);
		await h.evaluate(`(async()=>{
			const path=${JSON.stringify(legacyPath)},text=${JSON.stringify(stringify(evidence))};
			const file=app.vault.getFileByPath(path);
			if(file) await app.vault.modify(file,text); else await app.vault.create(path,text);
			await app.workspace.openLinkText(path,'',false); return null;
		})()`);
		await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.latest?.snapshot.cards.size===12`, 30000);
		await h.evaluate(`(async()=>{
			const view=app.workspace.activeLeaf.view.controller.view,runtime=app.plugins.plugins['jira-sync'].kanbanRuntime;
			for(const card of view.latest.snapshot.cards.values())
				await runtime.run(view.sourceView,card.issueRef,service=>service.preflight(card.issueRef,[]));
			await app.workspace.openLinkText(${JSON.stringify(path)},'',false); return null;
		})()`);
		await stable();
	};
	await stable();
	const original = await Promise.all(selected.map((note) => h.readVault(note.path)));
	for (const note of selected)
		await s.control({ action: 'patch-issue', ...note.account, issueKey: note.key, fields: { status: status(4) } });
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
	for (const [locale, width] of [
		['en', 1440],
		['ru', 420],
	]) {
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(`document.querySelector('.menu .menu-item')`);
		const labels = await h.evaluate(
			`[...document.querySelectorAll('.menu .menu-item')].map(el=>el.textContent.trim())`,
		);
		assert(
			!labels.some((label) => /Refresh statuses from Jira|Обновить статусы из Jira/.test(label)),
			JSON.stringify(labels),
		);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(
			join(dirname(context.vaultPath), `board-menu-no-status-refresh-${locale}-${width}.png`),
			Buffer.from(image.data, 'base64'),
		);
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key: 'Escape',
				code: 'Escape',
				windowsVirtualKeyCode: 27,
			});
		await h.waitFor(`!document.querySelector('.menu')`);
	}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(`localStorage.setItem('language','en')`);
	h.check(
		'global board menu no longer offers a second status refresh in EN/RU; toolbar full refresh remains the single board-refresh entry',
		true,
	);
	await recordEvidence();
	const offset = (await h.ledger()).length;
	await openStatusRepair();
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
		await openStatusRepair(locale);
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
	await openStatusRepair();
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
		'diagnostic inbound repair reads only status, updates all 12 exact bound notes and moves status-grouped cards without Jira mutations or other-field edits',
		true,
	);
	// Generate authentic retained outdated evidence through existing GET-only V1 preflight.
	for (const note of selected)
		await s.control({ action: 'patch-issue', ...note.account, issueKey: note.key, fields: { status: status(3) } });
	await recordEvidence();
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
	await recordEvidence();
	await openStatusRepair();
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
	// The toolbar action is intentionally broader than the diagnostic status repair.
	for (const [index, note] of selected.entries()) {
		await s.control({
			action: 'patch-issue',
			...note.account,
			issueKey: note.key,
			fields: {
				summary: `REMOTE FULL ${index + 1}`,
				status: status(4),
				priority: { id: '1', name: 'High' },
				updated: '2026-11-27T10:00:00.000Z',
			},
		});
	}
	await h.evaluate(`(async()=>{
		for(const path of ${JSON.stringify(selected.map((note) => note.path))})
			await app.vault.process(app.vault.getFileByPath(path),text=>text+'\\n\`jira-sync-line-summary\` Old section\\nUnmarked paragraph.\\n');
		await app.vault.create(${JSON.stringify(folder + '/ordinary.md')},'---\\nsummary: Ordinary note\\nstage: Local stage\\n---\\nOrdinary body\\n');
		return null;
	})()`);
	await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.v2?.snapshot.cards.size===13`, 30000);
	const filesBefore = await h.evaluate(`app.vault.getMarkdownFiles().map(file=>file.path).sort()`),
		ordinaryBefore = await h.readVault(folder + '/ordinary.md'),
		fullOffset = (await h.ledger()).length;
	const openFull = async (locale = 'en') => {
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.click(surface + ' [data-action="refresh-board"]');
		await h.waitFor(`document.querySelector(${JSON.stringify(progress)})`);
	};
	for (const [locale, theme, width, height] of [
		['en', 'dark', 1440, 900],
		['ru', 'light', 420, 600],
	]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}')`,
		);
		await openFull(locale);
		assert.equal(await h.evaluate(`document.querySelector('[data-refresh-help]').open`), false);
		assert.equal(
			await h.evaluate(
				`document.querySelector('[data-action="only-changed-refresh"]').getAttribute('aria-checked')`,
			),
			locale === 'en' ? 'false' : 'true',
		);
		if (locale === 'en') {
			await h.evaluate(`document.querySelector('[data-action="only-changed-refresh"]').focus()`);
			for (const type of ['keyDown', 'keyUp'])
				await h.client.send('Input.dispatchKeyEvent', {
					type,
					key: ' ',
					code: 'Space',
					windowsVirtualKeyCode: 32,
				});
		}
		await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
		await h.evaluate(`(async()=>{await app.plugins.plugins['jira-sync'].settingsSaveChain;return null})()`);
		assert.equal(
			(await h.readSettings()).kanbanRefreshPreferences.boards.find((b) => b.basePath === path).onlyChanged,
			true,
		);
		assert.equal(
			await h.evaluate(
				`document.querySelector('[data-action="only-changed-refresh"]').getAttribute('aria-checked')`,
			),
			'true',
		);
		await h.evaluate(`document.querySelector('[data-action="close-status-refresh"]').focus()`);
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
		assert.equal(await h.evaluate(`document.activeElement?.dataset.action`), 'confirm-status-refresh');
		const buttonPoint = await h.evaluate(
			`(()=>{const rect=document.querySelector('[data-action="confirm-status-refresh"]').getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`,
		);
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...buttonPoint });
		assert(
			(await h.evaluate(`document.querySelector('.modal-title').textContent`)).includes(
				locale === 'en' ? 'board' : 'доску',
			),
		);
		await h.waitFor(
			`(()=>{const modal=document.querySelector('.jira-kanban-status-refresh-modal');return modal.getBoundingClientRect().bottom<=innerHeight;})()`,
		);
		const screenshot = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(
			join(dirname(context.vaultPath), `full-refresh-${locale}-${theme}-${width}.png`),
			Buffer.from(screenshot.data, 'base64'),
		);
		await h.click('[data-refresh-help] > summary');
		assert.equal(await h.evaluate(`document.querySelector('[data-refresh-help]').open`), true);
		const helpImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(
			join(dirname(context.vaultPath), `full-refresh-help-${locale}-${theme}-${width}.png`),
			Buffer.from(helpImage.data, 'base64'),
		);
		await closeProgress();
	}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	assert.equal((await h.ledger()).length, fullOffset);
	const expectedFullOrder = await h.evaluate(`[
		...app.workspace.activeLeaf.view.controller.view.v2.snapshot.cards.keys()
	]`);
	await openFull();
	await h.click(progress + ' [data-action="only-changed-refresh"]');
	await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
	await h.click(progress + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelectorAll('[data-status-refresh-result]').length>=8`, 30000);
	const anchor = await h.evaluate(`(()=>{
		const list=document.querySelector('.jira-kanban-status-refresh .jira-kanban-inspector-list');
		const rows=[...list.querySelectorAll('[data-status-refresh-result]')];
		const atTop=list.scrollTop;
		list.scrollTop=Math.min(80,list.scrollHeight-list.clientHeight);
		const row=rows.find(row=>row.getBoundingClientRect().top>=list.getBoundingClientRect().top);
		return {atTop,scroll:list.scrollTop,count:rows.length,paths:rows.map(row=>row.querySelector('.setting-item-name').textContent),
			path:row.querySelector('.setting-item-name').textContent,y:row.getBoundingClientRect().top-list.getBoundingClientRect().top};
	})()`);
	assert.equal(anchor.atTop, 0);
	assert(anchor.scroll > 0 && anchor.count < 13, JSON.stringify(anchor));
	assert.deepEqual(anchor.paths, expectedFullOrder.slice(0, anchor.count).reverse());
	await h.waitFor(`document.querySelectorAll('[data-status-refresh-result]').length>${anchor.count}`, 15000);
	const anchoredY = await h.evaluate(`(()=>{
		const list=document.querySelector('.jira-kanban-status-refresh .jira-kanban-inspector-list');
		const row=[...list.querySelectorAll('[data-status-refresh-result]')].find(row=>row.querySelector('.setting-item-name').textContent===${JSON.stringify(anchor.path)});
		return row.getBoundingClientRect().top-list.getBoundingClientRect().top;
	})()`);
	assert(Math.abs(anchoredY - anchor.y) <= 2, JSON.stringify({ anchor, anchoredY }));
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	assert.deepEqual(
		await h.evaluate(
			`[...document.querySelectorAll('[data-status-refresh-result] .setting-item-name')].map(row=>row.textContent)`,
		),
		[...expectedFullOrder].reverse(),
	);
	await h.evaluate(`document.querySelector('.jira-kanban-status-refresh .jira-kanban-inspector-list').scrollTop=0`);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="updated"]').length`), 12);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="skipped"]').length`), 1);
	const fullImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	assert(
		await h.evaluate(
			`document.querySelector('[data-status-refresh-result="skipped"]').textContent.includes('no confirmed Jira binding')`,
		),
	);
	await writeFile(
		join(dirname(context.vaultPath), 'full-refresh-results.png'),
		Buffer.from(fullImage.data, 'base64'),
	);
	await h.evaluate(
		`(()=>{const list=document.querySelector('.jira-kanban-status-refresh .jira-kanban-inspector-list');list.scrollTop=list.scrollHeight;document.querySelector('[data-action="close-status-refresh"]').focus();})()`,
	);
	const bottomImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(
		join(dirname(context.vaultPath), 'full-refresh-results-bottom.png'),
		Buffer.from(bottomImage.data, 'base64'),
	);
	await closeProgress();
	const fullRequests = (await h.ledger()).slice(fullOffset);
	assert.equal(fullRequests.length, 12);
	assert(fullRequests.every((row) => row.method === 'GET' && row.requestedFields?.includes('*all')));
	for (const [index, note] of selected.entries()) {
		const text = await h.readVault(note.path),
			fm = parse(text.split('---')[1]);
		assert.equal(fm.summary, `REMOTE FULL ${index + 1}`);
		assert.equal(fm.status, 'Done');
		assert.equal(fm.priority, 'High');
		assert.equal(fm.stage, 'Local stage');
		assert(text.includes('`jira-sync-line-summary`REMOTE FULL ' + (index + 1)));
		assert(text.includes('Body stays intact.'));
		assert(text.endsWith('Unmarked paragraph.\n'));
	}
	await h.assertVaultUnchanged(folder + '/ordinary.md', ordinaryBefore);
	assert.equal(
		(await h.readSettings()).outdatedKanbanStatus.entries.filter((entry) => entry.filePath.startsWith(folder + '/'))
			.length,
		0,
	);
	assert.deepEqual(await h.evaluate(`app.vault.getMarkdownFiles().map(file=>file.path).sort()`), filesBefore);
	h.check(
		'toolbar full refresh synchronizes existing mapped properties and marked sections across exact connections, skips ordinary notes and preserves independent text/stages without creating files or changing Jira',
		true,
	);
	h.check(
		'new refresh results prepend in both DOM and visual reading order; top stays live while an older-result reading anchor survives later completions',
		true,
	);
	const repeatOffset = (await h.ledger()).length;
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 420,
		height: 600,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	const repeatOrder = await h.evaluate(`[...app.workspace.activeLeaf.view.controller.view.v2.snapshot.cards.keys()]`);
	await openFull('ru');
	await h.click(progress + ' [data-action="confirm-status-refresh"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	assert.deepEqual(
		await h.evaluate(
			`[...document.querySelectorAll('[data-status-refresh-result] .setting-item-name')].map(row=>row.textContent)`,
		),
		[...repeatOrder].reverse(),
	);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="current"]').length`), 12);
	assert.equal(
		await h.evaluate(`document.querySelector('.jira-kanban-status-refresh .jira-kanban-inspector-list').scrollTop`),
		0,
	);
	const narrowImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(
		join(dirname(context.vaultPath), 'full-refresh-newest-first-ru-light-narrow.png'),
		Buffer.from(narrowImage.data, 'base64'),
	);
	await closeProgress();
	assert.equal((await h.ledger()).length - repeatOffset, 12);
	h.check(
		'newest-first full-refresh results stay readable at 420px in Russian/light with a reachable footer; repeat stays no-op and uses the unchanged 12-GET strategy',
		true,
	);
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	// Verified persisted baseline, not an in-memory "last run" timestamp.
	const persisted = await h.readSettings();
	assert.equal(persisted.kanbanRefreshBaselines.schemaVersion, 1);
	assert.equal(persisted.kanbanRefreshBaselines.entries.length, 12);
	await h.evaluate(`(async()=>{
		await app.plugins.disablePlugin('jira-sync');
		await app.plugins.enablePlugin('jira-sync');
		await app.workspace.openLinkText(${JSON.stringify(selected[0].path)},'',false);
		await app.workspace.openLinkText(${JSON.stringify(path)},'',false);
		return null;
	})()`);
	await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.v2?.snapshot.cards.size===13`, 30000);
	const incrementalRefresh = async (waitForCompletion = true) => {
		await openFull();
		const remembered = (await h.readSettings()).kanbanRefreshPreferences.boards.find(
			(b) => b.basePath === path,
		).onlyChanged;
		assert.equal(
			await h.evaluate(
				`document.querySelector('[data-action="only-changed-refresh"]').getAttribute('aria-checked')`,
			),
			String(remembered),
		);
		if (!remembered) await h.click(progress + ' [data-action="only-changed-refresh"]');
		await h.waitFor(`!document.querySelector('[data-action="confirm-status-refresh"]').disabled`);
		await h.click(progress + ' [data-action="confirm-status-refresh"]');
		if (waitForCompletion)
			await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	};
	const incrementalOffset = (await h.ledger()).length;
	const beforeIncremental = await Promise.all(selected.map((note) => h.readVault(note.path)));
	await incrementalRefresh();
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="current"]').length`), 0);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result]').length`), 0);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result="failed"]').length`), 0);
	const versionRequests = (await h.ledger()).slice(incrementalOffset);
	assert(versionRequests.length > 0 && versionRequests.length < 12);
	assert(versionRequests.every((row) => row.method === 'GET' && row.requestedFields?.join(',') === 'updated'));
	for (const [index, note] of selected.entries()) await h.assertVaultUnchanged(note.path, beforeIncremental[index]);
	const resultImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(
		join(dirname(context.vaultPath), 'incremental-current-after-restart.png'),
		Buffer.from(resultImage.data, 'base64'),
	);
	await closeProgress();
	h.check(
		'incremental refresh survives plugin restart and uses paginated account-scoped updated-only search with zero full issue GETs or note edits for 12 unchanged notes',
		true,
	);
	await s.control({
		action: 'patch-issue',
		...selected[0].account,
		issueKey: selected[0].key,
		fields: { updated: '2026-11-27T10:01:00.000Z', summary: 'INCREMENTAL CHANGED' },
	});
	await h.evaluate(
		`app.vault.process(app.vault.getFileByPath(${JSON.stringify(selected[1].path)}),text=>text+'\\nLocal incremental paragraph\\n').then(()=>null)`,
	);
	const changedOffset = (await h.ledger()).length;
	await incrementalRefresh(false);
	await h.waitFor(
		`/^(Processed [01] of 2|Обработано [01] из 2)$/.test(document.querySelector(${JSON.stringify(progress + ' .jira-kanban-inspector-controls > p')})?.textContent??'')`,
		60000,
	);
	const plannedImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(
		join(dirname(context.vaultPath), 'incremental-two-required-production.png'),
		Buffer.from(plannedImage.data, 'base64'),
	);
	await h.waitFor(`document.querySelector(${JSON.stringify(progress)})?.dataset.complete==='true'`, 60000);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-status-refresh-result]').length`), 1);
	const changedRequests = (await h.ledger()).slice(changedOffset);
	assert.equal(changedRequests.filter((row) => row.requestedFields?.includes('*all')).length, 2);
	assert(changedRequests.every((row) => row.method === 'GET'));
	assert.equal(parse((await h.readVault(selected[0].path)).split('---')[1]).summary, 'INCREMENTAL CHANGED');
	assert((await h.readVault(selected[1].path)).includes('Local incremental paragraph'));
	for (const [index, note] of selected.entries())
		if (index > 1) await h.assertVaultUnchanged(note.path, beforeIncremental[index]);
	assert.deepEqual(await h.evaluate(`app.vault.getMarkdownFiles().map(file=>file.path).sort()`), filesBefore);
	assert.deepEqual((await h.readSettings()).pendingKanbanSync, persisted.pendingKanbanSync);
	await closeProgress();
	h.check(
		'incremental changed and locally dirty notes reuse full guarded mapping while unchanged notes, ordinary notes, file set and pending journal remain untouched',
		true,
	);
}
