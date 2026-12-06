import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath, jiraOrigin }) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		view = 'app.workspace.activeLeaf.view.controller.view';
	const board = '.workspace-leaf.mod-active .jira-kanban-v2',
		basePath = 'Unbound indicators.base',
		folder = 'unbound-cards';
	const initial = await h.readSettings(),
		account = initial.connections[0].connectionId;
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const notes = [
		'Local',
		'Ordinary key with a long title to check header wrapping',
		'Resolved',
		'Stale',
		'Unavailable account',
		'Ambiguous',
	].map((name, i) => ({
		path: `${folder}/${i + 1}.md`,
		key: i ? `UNBOUND-${i}` : '',
		name,
	}));
	for (const note of notes.filter((n) => n.key)) await h.seedJiraFixture('/jira-a', note.key);
	await h.evaluate(`(async()=>{
		localStorage.setItem('language','en');
		await app.vault.createFolder(${JSON.stringify(folder)});
		for(const note of ${JSON.stringify(notes)}) await app.vault.create(note.path,
			'---\\nkey: '+note.key+'\\nsummary: '+note.name+'\\nstatus: To Do\\n'+
			(note.key==='UNBOUND-2'?'parent_key: UNBOUND-1\\n':'')+'---\\nBody must stay unchanged.\\n');
		return null;
	})()`);
	const stamps = await h.evaluate(`${JSON.stringify(notes)}.map(n=>app.vault.getFileByPath(n.path).stat.ctime)`);
	const binding = (i, overrides = {}) => ({
		path: notes[i].path,
		fileCtime: stamps[i],
		issueKey: notes[i].key,
		connectionId: account,
		...overrides,
	});
	const config = {
		schemaVersion: 2,
		viewId: 'unbound-indicators',
		mode: 'jira',
		columnsByProperty: {
			'note.status': [
				{ id: 'todo', label: 'To Do', representedValues: ['To Do'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		presentation: { subtaskMode: 'nested', cardLayout: { titleProperty: 'note.summary', blocks: [] } },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [
				binding(2),
				binding(3, { fileCtime: stamps[3] + 1 }),
				binding(4, { connectionId: 'missing-account' }),
				binding(5),
				binding(5),
			],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const document = {
		filters: { and: [`file.inFolder("${folder}")`] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Unbound',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'key', 'status'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	const otherRaw = JSON.stringify({ ...config, viewId: 'unbound-indicators-other' });
	document.views.push({ ...document.views[0], name: 'Other view', jiraKanban: otherRaw });
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(stringify(document))});
		await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);return null;
	})()`);
	const card = (i) => board + ` .jira-kanban-card[data-path="${notes[i].path}"]`;
	const warning = (i) => card(i) + ' [data-action="unbound-jira-warning"]';
	const screenshot = async (name) => {
		const result = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(result.data, 'base64'));
	};
	const chooseMenu = async (label, marker) => {
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!item)return false;item.dataset.${marker}='true';return true;})()`,
		);
		await h.click(`[data-${marker.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="true"]`);
	};
	const settings = async (locale = 'en') => {
		await h.click(board + ' [data-action="board-menu"]');
		await chooseMenu(locale === 'ru' ? 'Настройки доски' : 'Board settings', 'unboundSettings');
		await h.click('[data-section="presentation"] > .jira-collapsible-header');
		await h.waitFor(`!!document.querySelector('[data-unbound-jira-indicator]')`);
		assert(
			await h.evaluate(
				`!!document.querySelector('[data-section="presentation"] [data-unbound-jira-indicator]') && !!document.querySelector('[data-section="presentation"] [data-view-unlisted-policy]')`,
			),
		);
	};
	const apply = async () => {
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
		await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
	};
	const closeModal = async () => {
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		await h.waitFor(`!document.querySelector('.modal-container .jira-kanban-move')`);
	};
	const readConfig = async () => JSON.parse(parse(await h.readVault(basePath)).views[0].jiraKanban);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(board + ' .jira-kanban-card')}).length===6`, 30000);
	for (const i of [1, 3, 4, 5])
		assert(await h.evaluate(`!!document.querySelector(${JSON.stringify(warning(i) + ' svg')})`));
	for (const i of [0, 2])
		assert.equal(await h.evaluate(`!!document.querySelector(${JSON.stringify(warning(i))})`), false);
	const bytes = await Promise.all(notes.map((n) => h.readVault(n.path))),
		offset = (await h.ledger()).length;
	h.check(
		'warning derives from ordinary-with-key/stale/missing-account/ambiguous membership, not local or resolved notes',
		true,
	);
	await h.waitFor(`(()=>{
		const generation=${view}.generation,previous=window.__unboundStable;
		window.__unboundStable={generation,count:previous?.generation===generation?previous.count+1:0};
		return window.__unboundStable.count>=3;
	})()`);
	await screenshot('004-unbound-initial-en-dark');
	await h.evaluate(`document.querySelector(${JSON.stringify(warning(1))}).focus()`);
	assert.equal(await h.evaluate(`document.activeElement?.dataset.action`), 'unbound-jira-warning');
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyDown',
		key: 'Enter',
		code: 'Enter',
		windowsVirtualKeyCode: 13,
	});
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyUp',
		key: 'Enter',
		code: 'Enter',
		windowsVirtualKeyCode: 13,
	});
	await h.waitFor(`document.querySelector('.notice-container')?.textContent.includes('connection is not confirmed')`);
	assert.equal(await h.evaluate(`app.workspace.getActiveFile()?.path`), basePath);
	h.check(
		'native warning explanation is available by keyboard without opening a note or issuing a Jira request',
		true,
	);
	await settings();
	await h.click('[data-unbound-jira-indicator]');
	await apply();
	assert.equal((await readConfig()).showUnboundJiraIndicator, false);
	assert.deepEqual((await readConfig()).jira.connectionBindings, config.jira.connectionBindings);
	assert.equal(parse(await h.readVault(basePath)).views[1].jiraKanban, otherRaw);
	assert.deepEqual((await h.readSettings()).kanbanDefaults, initial.kanbanDefaults);
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(board + ' [data-action="unbound-jira-warning"]')}).length===0`,
	);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`, 30000);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(board + ' [data-action="unbound-jira-warning"]')}).length`,
		),
		0,
	);
	await settings();
	await h.click('[data-unbound-jira-indicator]');
	await apply();
	await h.waitFor(`!!document.querySelector(${JSON.stringify(warning(1))})`);
	h.check('view-only toggle persists across physical restart without modifying bindings or Jira capabilities', true);
	await h.gesture(card(1), board + ' [data-column-id="done"] .jira-kanban-column-body', {
		bodyDrag: true,
		cancel: true,
		permissionExpression: `document.querySelector(${JSON.stringify(board + ' [data-column-id="done"]')})?.dataset.permission==='allowed'`,
		onReady: async () => {
			assert(
				await h.evaluate(
					`(()=>{const ghost=document.querySelector('.jira-kanban-drag-ghost');return !!ghost?.inert&&ghost.getAttribute('aria-hidden')==='true'&&!!ghost.querySelector('[data-action="unbound-jira-warning"] svg')&&[...ghost.querySelectorAll('button,a')].every(el=>el.tabIndex===-1)})()`,
				),
			);
			await screenshot('004-unbound-ghost-en-dark');
		},
	});
	h.check(
		'a warning on an ordinary Jira-key card stays visible in the drag ghost but copied controls are inert',
		true,
	);
	await settings();
	await h.click('[data-section="jira-bindings"] > .jira-collapsible-header');
	const row = `[data-binding-path="${notes[1].path}"]`;
	await h.evaluate(
		`(()=>{const select=document.querySelector(${JSON.stringify(row + ' select:not([aria-hidden="true"])')});select.value=${JSON.stringify(account)};select.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click(row + ' [data-action="confirm-binding"]');
	await apply();
	await h.waitFor(`!document.querySelector(${JSON.stringify(warning(1))})`);
	assert(
		(await readConfig()).jira.connectionBindings.some((b) => b.path === notes[1].path && b.fileCtime === stamps[1]),
	);
	h.check('confirming the real exact-note binding removes its warning without reopening the view', true);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(card(1) + ' .jira-kanban-children')})?.contains(document.querySelector(${JSON.stringify(card(2))}))`,
	);
	assert.equal(await h.evaluate(`!!document.querySelector(${JSON.stringify(warning(2))})`), false);
	h.check(
		'native nested resolved child keeps its own controls and does not inherit an unbound warning from sibling notes',
		true,
	);
	const control = async (body) => {
		const response = await fetch(jiraOrigin + '/__control', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
			redirect: 'error',
		});
		assert.equal(response.status, 200);
	};
	await control({
		action: 'patch-workflow',
		contextPath: '/jira-a',
		issueKey: notes[2].key,
		transitions: [
			{
				id: 'finish',
				name: 'Finish',
				to: { id: '4', name: 'Done' },
				hasScreen: false,
				fields: {},
			},
		],
	});
	await h.waitFor(
		`!!${view}.v2.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(notes[2].path)}))?.jira`,
	);
	await h.evaluate(`document.querySelector(${JSON.stringify(card(2))}).focus()`);
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyDown',
		key: 'F10',
		code: 'F10',
		windowsVirtualKeyCode: 121,
		modifiers: 8,
	});
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyUp',
		key: 'F10',
		code: 'F10',
		windowsVirtualKeyCode: 121,
		modifiers: 8,
	});
	await chooseMenu('Move through Jira…', 'unboundMove');
	await h.waitFor(
		`document.querySelector('.jira-kanban-move [data-column-id="done"]')?.textContent.includes('First map')`,
	);
	assert(
		await h.evaluate(
			`document.querySelector('.jira-kanban-move [data-column-id="done"] [data-action="select-target"]').disabled`,
		),
	);
	await screenshot('004-unbound-missing-mapping-keyboard-en-dark');
	await closeModal();
	const zone = board + ' [data-column-id="done"] .jira-kanban-column-body';
	await h.gesture(card(2), zone, {
		bodyDrag: true,
		cancel: true,
		permissionExpression: `document.querySelector(${JSON.stringify(board + ' [data-column-id="done"] .jira-kanban-target-reason')})?.textContent.includes('First map')`,
		onReady: () => screenshot('004-unbound-missing-mapping-drag-en-dark'),
	});
	assert.equal(
		(await h.ledger()).slice(offset).filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method.toUpperCase()))
			.length,
		0,
	);
	h.check(
		'keyboard and mouse drag show missing status mapping despite an offered transition, with no Jira mutation',
		true,
	);
	// Restore board membership for the visual matrix; direct writes are isolated fixture setup only.
	const saved = parse(await h.readVault(basePath)),
		current = JSON.parse(saved.views[0].jiraKanban);
	current.jira.statusBindings = [{ connectionId: account, localValue: 'Done', statusId: '4' }];
	saved.views[0].jiraKanban = JSON.stringify(current);
	await h.evaluate(
		`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(basePath)}),${JSON.stringify(stringify(saved))})`,
	);
	await control({ action: 'patch-workflow', contextPath: '/jira-a', issueKey: notes[2].key, transitions: [] });
	await h.saveLayout();
	await h.reload(`!!${view}.v2?.saveHost.readOrigin()`);
	await h.click(card(2) + ' [data-action="note-menu"]');
	await chooseMenu('Move through Jira…', 'unboundNoOffer');
	await h.waitFor(
		`document.querySelector('.jira-kanban-move [data-column-id="done"]')?.textContent.includes('does not currently offer')`,
	);
	await closeModal();
	h.check(
		'a valid status mapping with no Jira transition keeps the distinct transition-unavailable explanation',
		true,
	);
	for (const locale of ['en', 'ru']) {
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.saveLayout();
		await h.reload(`!!${view}.v2?.saveHost.readOrigin()`);
		for (const theme of ['dark', 'light'])
			for (const width of [1440, 520]) {
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height: 900,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await h.evaluate(
					`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}');app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();`,
				);
				await h.evaluate(`document.querySelector(${JSON.stringify(card(3))}).scrollIntoView({block:'center'})`);
				await screenshot(`004-unbound-${locale}-${theme}-${width}`);
				assert(
					await h.evaluate(
						`(()=>{const warning=document.querySelector(${JSON.stringify(warning(3))}),menu=document.querySelector(${JSON.stringify(card(3) + ' [data-action="note-menu"]')});const a=warning.getBoundingClientRect(),b=menu.getBoundingClientRect();return a.width>0&&a.top>=b.bottom-1&&Math.abs((a.left+a.right-b.left-b.right)/2)<1})()`,
					),
				);
				await settings(locale);
				await screenshot(`004-unbound-setting-${locale}-${theme}-${width}`);
				assert(
					await h.evaluate(
						`(()=>{const modal=document.querySelector('.jira-kanban-settings-v2');return modal.scrollWidth<=modal.clientWidth+1})()`,
					),
				);
				await h.click('[data-section="presentation"] > .jira-collapsible-header');
				await h.click('[data-section="card-layout"] > .jira-collapsible-header');
				await h.waitFor(`!!document.querySelector('.jira-kanban-layout-preview [data-action="note-menu"]')`);
				assert(
					await h.evaluate(
						`(()=>{const card=document.querySelector('.jira-kanban-layout-preview .jira-kanban-card');card.scrollIntoView({block:'center'});return card.inert&&card.tabIndex===-1})()`,
					),
				);
				await screenshot(`004-unbound-layout-preview-${locale}-${theme}-${width}`);
				await h.click('[data-action="cancel-board-settings"]');
			}
	}
	const ruDocument = parse(await h.readVault(basePath));
	const ruConfig = JSON.parse(ruDocument.views[0].jiraKanban);
	ruConfig.jira.statusBindings = [];
	ruDocument.views[0].jiraKanban = JSON.stringify(ruConfig);
	await h.evaluate(
		`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(basePath)}),${JSON.stringify(stringify(ruDocument))})`,
	);
	await h.saveLayout();
	await h.reload(`!!${view}.v2?.saveHost.readOrigin()`);
	// Reload restores the host theme; the filename must describe the actual render.
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await h.click(card(2) + ' [data-action="note-menu"]');
	await chooseMenu('Переместить через Jira…', 'unboundRuMove');
	await h.waitFor(
		`document.querySelector('.jira-kanban-move [data-column-id="done"]')?.textContent.includes('Сначала сопоставьте')`,
	);
	await screenshot('004-unbound-missing-mapping-ru-light-520');
	await closeModal();
	assert.equal(
		(await h.ledger()).slice(offset).filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method.toUpperCase()))
			.length,
		0,
	);
	for (let i = 0; i < notes.length; i++) assert.equal(await h.readVault(notes[i].path), bytes[i]);
	h.check(
		'warnings coexist with native menu/diagnostics in EN/RU normal/narrow light/dark without changing note bytes',
		true,
	);
	await h.evaluate(`localStorage.setItem('language','en')`);
	await h.evaluate(`document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
}
