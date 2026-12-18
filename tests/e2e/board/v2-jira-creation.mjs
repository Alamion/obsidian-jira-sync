import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	try {
		const plugin = `app.plugins.plugins['jira-sync']`,
			runtime = `${plugin}.kanbanRuntime`;
		const view = 'app.workspace.activeLeaf.view.controller.view';
		await h.waitFor(`!!${runtime}`, 30000);
		const initial = await h.readSettings(),
			offset = (await h.ledger()).length;
		const mainTemplate = await readFile(
			new URL('../../fixtures/kanban/main-creation-template.md', import.meta.url),
			'utf8',
		);
		await h.evaluate(`(async()=>{
			await app.vault.create('Main creation template.md',${JSON.stringify(mainTemplate)});
			await ${plugin}.saveSettings(()=>({global:{...${plugin}.settings.global,templatePath:'Main creation template.md'}}));
			return null;
		})()`);
		const folder = 'jira-create-cards/Created cards',
			path = 'Jira creation.base';
		const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
		const config = {
			schemaVersion: 2,
			viewId: 'jira-create-review',
			mode: 'jira',
			columnsByProperty: {
				'note.status': [
					{ id: 'todo', label: 'To Do', representedValues: ['To Do'], collapsed: false },
					{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
				],
			},
			unlistedPolicy: 'column',
			presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
			creation: { folder },
			columnPresentation: {},
			cardPlacement: {},
			filters: legacy.filters,
			jira: {
				fields: legacy.fields,
				connectionBindings: [],
				meBindings: [],
				fieldTargets: [],
				routing: [],
				statusBindings: initial.connections.slice(0, 2).flatMap((connection) => [
					{ connectionId: connection.connectionId, localValue: 'To Do', statusId: '1' },
					{ connectionId: connection.connectionId, localValue: 'Done', statusId: '4' },
				]),
				creationInitialStatuses: [
					{
						connectionId: initial.connections[0].connectionId,
						projectId: '100',
						issueTypeId: '200',
						statusId: '1',
					},
				],
			},
		};
		const base = {
			filters: { and: ['file.inFolder("jira-create-cards")'] },
			views: [
				{
					type: 'jira-kanban',
					name: 'jira-create-review',
					groupBy: { property: 'status', direction: 'ASC' },
					order: ['summary', 'status'],
					jiraKanban: JSON.stringify(config),
				},
			],
		};
		await h.evaluate(`(async()=>{
		await app.vault.createFolder('jira-create-cards');
		await app.vault.create('jira-create-cards/Seed.md','---\\nsummary: Ordinary seed\\nstatus: To Do\\n---\\n');
		await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});
		await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;
	})()`);
		const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
			modal = '.jira-kanban-jira-create-modal';
		const shot = async (name) => {
			const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
		};
		const input = async (selector, value) =>
			h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
		const select = async (selector, value) =>
			h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('change',{bubbles:true}));return null;
	})()`);
		const open = async (index = 0, column = 'todo') => {
			await h.waitFor(`!!${view}.v2.saveHost.readOrigin()`);
			await h.click(surface + ` [data-column-id="${column}"] [data-action="add-card"]`);
			await h.waitFor(`!!document.querySelector('.jira-kanban-create-modal')`);
			await select('[data-creation-mode]', 'jira-create');
			await h.waitFor(`!!document.querySelector(${JSON.stringify(modal)})`);
			await select('[data-create-connection]', initial.connections[index].connectionId);
			await h.waitFor(`document.querySelector('[data-create-project] option[value="100"]')`);
			await select('[data-create-project]', '100');
			await h.waitFor(`document.querySelector('[data-create-issue-type] option[value="200"]')`);
			await select('[data-create-issue-type]', '200');
			await h.waitFor(`document.querySelector(${JSON.stringify(modal)})?.getAttribute('aria-busy')==='false'`);
		};
		await h.waitFor(`!!${view}.v2?.snapshot&&!!${view}.v2.saveHost.readOrigin()`);
		await h.click(surface + ' [data-column-id="todo"] [data-action="add-card"]');
		await h.waitFor(`!!document.querySelector('[data-creation-name]')`);
		await input('[data-creation-name]', 'Ordinary main-template card');
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Ordinary main-template card.md')})`);
		const ordinary = await h.readVault(folder + '/Ordinary main-template card.md');
		assert(
			ordinary.includes('summary: Ordinary main-template card') &&
				ordinary.includes('jira-sync-section-comments'),
		);
		assert(
			ordinary.includes('```timekeep  \n{"entries":[]}  \n```  ') &&
				/^key:/m.test(ordinary) &&
				/^status:/m.test(ordinary),
		);
		assert.equal((await h.ledger()).length, offset);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'ordinary creation uses the actual inherited main template with comments/description markers and empty tracker, without Jira requests',
			true,
		);
		await open(0, 'done');
		assert(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(modal)}).textContent.includes('Jira assigns the initial status')`,
			),
		);
		assert(await h.evaluate(`!!document.querySelector('[data-action="create-jira-card"]')`));
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'creation from any configured column explains actual initial-status placement, with no create-then-transition; Cancel makes no mutation',
			true,
		);
		await open();
		assert.equal(await h.evaluate(`!!app.vault.getFolderByPath(${JSON.stringify(folder)})`), true);
		assert(
			await h.evaluate(
				`![...document.querySelectorAll('.jira-kanban-jira-create-modal .setting-item-name')].some(el=>el.textContent==='Destination folder')`,
			),
		);
		await h.waitFor(`!!document.querySelector('[data-create-field="summary"] input')`);
		await input('[data-jira-create-name]', 'Cloud created');
		await input('[data-create-field-search]', 'smoke');
		assert.equal(
			await h.evaluate(`getComputedStyle(document.querySelector('[data-create-field="summary"]')).display`),
			'none',
		);
		const before = (await h.ledger()).length;
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(`document.querySelector('.notice-container')?.textContent.includes('required Jira field')`);
		assert.equal((await h.ledger()).slice(before).filter((row) => row.method === 'POST').length, 0);
		await input('[data-create-field-search]', '');
		await input('[data-create-field="summary"] input', 'Cloud creation fixture');
		await input('[data-create-field="description"] textarea', 'Cloud **description**');
		await input('[data-create-field="customfield_1"] input', '42');
		await shot('v2-jira-create-cloud-en-dark');
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Cloud created.md')})&&${runtime}.creations.read().length===0`,
			30000,
		);
		const ledger = (await h.ledger()).slice(offset),
			writes = ledger.filter((row) => row.method === 'POST' && row.path.endsWith('/issue'));
		assert.equal(writes.length, 1);
		assert(writes[0].path.startsWith('/jira-a/'));
		assert(writes[0].fields.includes('summary') && !writes[0].fields.includes('status'));
		assert.equal(ledger.filter((row) => row.path.endsWith('/transitions') && row.method === 'POST').length, 0);
		const cloud = await h.readVault(folder + '/Cloud created.md');
		assert(cloud.includes('```timekeep  \n{"entries":[]}  \n```  '));
		assert(cloud.includes('key: CREATE-') && cloud.includes('status: To Do') && cloud.includes('/browse/CREATE-'));
		assert(await h.evaluate(`!!app.vault.getFolderByPath(${JSON.stringify(folder)})`));
		assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
		await h.clearExternalDestinations();
		await h.click('[data-action="open-created-jira"]');
		const createdKey = /key: (CREATE-\d+)/.exec(cloud)[1];
		assert((await h.externalDestinations()).some((item) => item.destination.endsWith('/browse/' + createdKey)));
		await shot('v2-jira-create-confirmed-en-dark');
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		const saved = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
		assert(
			saved.jira.connectionBindings.some(
				(binding) =>
					binding.path === folder + '/Cloud created.md' &&
					binding.connectionId === initial.connections[0].connectionId,
			),
		);
		h.check(
			'Cloud native form consumes paginated metadata, validates required fields, sends one scoped POST without status/transition, reads canonical scope/status and durably binds the exact new note',
			true,
		);
		// No reviewed Server policy: Jira chooses status; canonical GET supplies placement.
		await open(1);
		assert(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(modal)}).textContent.includes('Jira assigns the initial status')`,
			),
		);
		assert(await h.evaluate(`!!document.querySelector('[data-action="create-jira-card"]')`));
		await h.waitFor(`!!document.querySelector('[data-create-field="priority"] select')`);
		assert.equal(await h.evaluate(`document.querySelector('[data-create-field="reporter"]')`), null);
		assert.equal(
			await h.evaluate(
				`document.querySelectorAll('.jira-kanban-jira-create-modal [data-creation-folder]').length`,
			),
			0,
		);
		await input('[data-jira-create-name]', 'Server created');
		await input('[data-create-field="summary"] input', 'Server creation fixture');
		assert(
			await h.evaluate(`(()=>{
			const el=document.querySelector('[data-create-issue-type]'),row=el.closest('.setting-item');
			return el.getBoundingClientRect().top-row.getBoundingClientRect().top>=10&&row.getBoundingClientRect().bottom-el.getBoundingClientRect().bottom>=10;
		})()`),
		);
		await h.evaluate(`document.querySelector('[data-create-field="priority"]').scrollIntoView({block:'end'})`);
		assert(
			await h.evaluate(`(()=>{
			const row=document.querySelector('[data-create-field="priority"]'),el=row.querySelector('select');
			return el.getBoundingClientRect().top-row.getBoundingClientRect().top>=10&&row.getBoundingClientRect().bottom-el.getBoundingClientRect().bottom>=10;
		})()`),
		);
		await shot('v2-jira-create-server-en-dark');
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Server created.md')})&&${runtime}.creations.read().length===0`,
			30000,
		);
		assert((await h.readVault(folder + '/Server created.md')).includes('status: To Do'));
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'Server Reporter is omitted even when required in metadata; Jira assigns it, while Issue type and final Priority retain at least 10px edge-row spacing',
			true,
		);
		await open(1);
		await input('[data-jira-create-name]', 'Rejected create');
		await input('[data-create-field="summary"] input', 'Server creation fixture');
		const beforeHttpRejection = (await h.ledger()).filter((row) => row.method === 'POST').length;
		await h.injectJiraFault({
			contextPath: '/jira-b',
			connectionId: initial.connections[1].connectionId,
			kind: 'reject-write',
		});
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`document.querySelector('.notice-container')?.textContent.includes('400')&&!document.querySelector('[data-action="create-jira-card"]').disabled`,
		);
		assert.equal((await h.ledger()).filter((row) => row.method === 'POST').length, beforeHttpRejection + 1);
		assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
		assert(
			await h.evaluate(
				`!document.querySelector('[data-create-field="summary"] input').closest('fieldset').disabled`,
			),
		);
		assert(
			!(await h.evaluate(
				`document.querySelector(${JSON.stringify(modal)}).textContent.includes('Fixture rejected create')`,
			)),
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'a definite Jira HTTP 400 sends once, clears only the rejected intent and leaves all fields editable without an unresolved-creation softlock',
			true,
		);
		await open(1);
		await input('[data-jira-create-name]', 'Server created');
		await input('[data-create-field="summary"] input', 'Server creation fixture');
		const beforeRejected = (await h.ledger()).filter((row) => row.method === 'POST').length;
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(`!document.querySelector('[data-action="create-jira-card"]').disabled`);
		assert.equal((await h.ledger()).filter((row) => row.method === 'POST').length, beforeRejected);
		assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
		assert(
			await h.evaluate(
				`!document.querySelector('[data-create-field="summary"] input').closest('fieldset').disabled`,
			),
		);
		await input('[data-jira-create-name]', 'Template retry');
		await h.evaluate(
			`(async()=>{await app.vault.modify(app.vault.getFileByPath('Main creation template.md'),'---\\nkey: [\\n---\\n');return null})()`,
		);
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`document.querySelector('.notice-container')?.textContent.includes('creation template cannot be used safely')`,
		);
		assert.equal((await h.ledger()).filter((row) => row.method === 'POST').length, beforeRejected);
		assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
		assert(await h.evaluate(`!document.querySelector('[data-action="create-jira-card"]').disabled`));
		await h.evaluate(
			`(async()=>{await app.vault.modify(app.vault.getFileByPath('Main creation template.md'),${JSON.stringify(mainTemplate)});return null})()`,
		);
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Template retry.md')})&&${runtime}.creations.read().length===0`,
			30000,
		);
		assert.equal((await h.ledger()).filter((row) => row.method === 'POST').length, beforeRejected + 1);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'existing local name and invalid template fail before POST without freezing fields or creating a journal; same-summary edited retry succeeds exactly once',
			true,
		);
		await open(1);
		await input('[data-jira-create-name]', 'Partial local failure');
		await input('[data-create-field="summary"] input', 'Server creation fixture');
		await h.evaluate(`(()=>{
			const original=app.vault.create;
			app.vault.create=function(path,...args){
				if(path===${JSON.stringify(folder + '/Partial local failure.md')}){
					app.vault.create=original;return Promise.reject(new Error('creation-folder-missing'));
				}
				return original.call(this,path,...args);
			};
			return null;
		})()`);
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(`!!document.querySelector('[data-action="recover-jira-creation"]')`, 30000);
		const partialRecord = await h.evaluate(`${runtime}.creations.read()[0]`);
		assert.equal(partialRecord.state, 'created');
		assert(partialRecord.issueKey && !partialRecord.noteCtime);
		assert(await h.evaluate(`!document.querySelector('[data-create-connection]').closest('fieldset').disabled`));
		assert(await h.evaluate(`document.querySelector('[data-action="create-jira-card"]').hidden`));
		const partialPosts = (await h.ledger()).filter((row) => row.method === 'POST').length;
		await h.evaluate(`(()=>{
			const shell=require('electron').shell,original=shell.openExternal;
			globalThis.__creationOpen={urls:[],restore:()=>{shell.openExternal=original}};
			shell.openExternal=async url=>{globalThis.__creationOpen.urls.push(url)};
			return null;
		})()`);
		await h.click('[data-action="open-created-jira"]');
		assert.deepEqual(await h.evaluate(`globalThis.__creationOpen.urls`), [
			initial.connections[1].jiraUrl.replace(/\/$/, '') + '/browse/' + partialRecord.issueKey,
		]);
		await h.evaluate(`(()=>{
			const p=${plugin},original=p.settings.connections[1];
			globalThis.__creationOpen.connection=original;
			p.settings.connections[1]={...original,jiraUrl:'http://127.0.0.1:1/untrusted'};
			return null;
		})()`);
		await h.click('[data-action="open-created-jira"]');
		assert.equal(await h.evaluate(`globalThis.__creationOpen.urls.length`), 1);
		await h.evaluate(`${plugin}.settings.connections[1]=globalThis.__creationOpen.connection`);
		await h.evaluate(`globalThis.__creationOpen.restore();delete globalThis.__creationOpen`);
		await h.waitFor(`!document.querySelector('.notice')`, 15000);
		await shot('v2-jira-partial-recovery-en-dark');
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		await h.evaluate(
			`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 700,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await open(1);
		await h.bounds('[data-action="recover-jira-creation"]');
		await shot('v2-jira-partial-recovery-ru-light-520');
		assert(
			await h.evaluate(`(()=>{
			const root=document.querySelector(${JSON.stringify(modal)}),list=root.querySelector('.jira-kanban-inspector-list');
			return root.scrollWidth<=root.clientWidth+2&&list.scrollWidth<=list.clientWidth+2&&list.clientHeight>48;
		})()`),
			'narrow recovery must remain readable and scrollable without horizontal overflow',
		);
		await h.evaluate(
			`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click();localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1920,
			height: 1080,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await open(1);
		await h.click('[data-action="recover-jira-creation"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Partial local failure.md')})&&${runtime}.creations.read().length===0`,
			30000,
		);
		assert.equal((await h.ledger()).filter((row) => row.method === 'POST').length, partialPosts);
		assert((await h.readVault(folder + '/Partial local failure.md')).includes('key: ' + partialRecord.issueKey));
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'known-key partial local failure offers immediate recovery and a working host Jira opener; reopen then GET-only repair creates the note/binding without another POST',
			true,
		);
		// A lost key response must survive restart and block a fresh POST from this board.
		await open();
		await input('[data-jira-create-name]', 'Unknown outcome');
		await input('[data-create-field="summary"] input', 'Unknown creation fixture');
		await h.injectJiraFault({
			contextPath: '/jira-a',
			connectionId: initial.connections[0].connectionId,
			kind: 'committed-then-drop',
		});
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`document.querySelector(${JSON.stringify(modal + ' [data-jira-create-message]')}).textContent.includes('outcome is unknown')`,
			30000,
		);
		assert.equal(await h.evaluate(`${runtime}.creations.read()[0].state`), 'unknown');
		assert.equal(
			await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(folder + '/Unknown outcome.md')})`),
			null,
		);
		const mutations = (await h.ledger()).filter(
			(row) => row.method === 'POST' && row.path.endsWith('/issue'),
		).length;
		await h.restart();
		await h.waitFor(`!!${runtime}`, 30000);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
		);
		await h.waitFor(`!!${view}.v2?.snapshot`);
		assert.equal(await h.evaluate(`${runtime}.creations.read()[0].state`), 'unknown');
		await open();
		await h.waitFor(`!!document.querySelector('[data-action="recover-jira-creation"]')`);
		assert.equal(await h.evaluate(`document.querySelector('[data-action="create-jira-card"]')`), null);
		assert.equal(
			(await h.ledger()).filter((row) => row.method === 'POST' && row.path.endsWith('/issue')).length,
			mutations,
		);
		await shot('v2-jira-create-pending-restart-en-dark');
		h.check(
			'lost creation response retains an unknown-key durable journal across physical restart, creates no fake note and blocks a second POST rather than replaying',
			true,
		);
		const originalKey = /key: (CREATE-\d+)/.exec(cloud)[1];
		const recoveredKey = 'CREATE-' + (Number(originalKey.slice(7)) + 1);
		await input('[data-creation-recovery-key]', recoveredKey);
		await h.evaluate(`document.querySelector(${JSON.stringify(modal + ' .checkbox-container')}).click()`);
		await h.click('[data-action="recover-jira-creation"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Unknown outcome.md')})&&${runtime}.creations.read().length===0`,
			30000,
		);
		assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
		assert((await h.readVault(folder + '/Unknown outcome.md')).includes('key: ' + recoveredKey));
		assert.equal(
			(await h.ledger()).filter((row) => row.method === 'POST' && row.path.endsWith('/issue')).length,
			mutations,
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'explicitly associated lost-key recovery performs GET-only canonical scope/status checks and finishes exact local creation/binding without another POST',
			true,
		);
		const partialPath = folder + '/Mapped retry.md';
		const tracker = '~~~simple-time-tracker\nnot-json\n~~~\n';
		const filled = mainTemplate.replace('key:', 'key:\nparent: OLD-1\nself:\nopenlink:') + '\n' + tracker;
		await h.evaluate(
			`(async()=>{await app.vault.modify(app.vault.getFileByPath('Main creation template.md'),${JSON.stringify(filled)});return null})()`,
		);
		const mapping = (broken) =>
			h.evaluate(`(()=>{
			const rows=${plugin}.settings.fieldMapping.fieldMappings;
			rows.first={fromJira:issue=>'first-'+issue.key,toJira:()=>null};
			if(${broken})rows.key={fromJira:()=>{throw Error('invalid key')},toJira:()=>null};
			rows.problem={fromJira:issue=>${broken ? 'issue.fields.nonexistent.value' : "'fixed-'+issue.key"},toJira:()=>null};
			rows.last={fromJira:issue=>'last-'+issue.key,toJira:()=>null};
			return null;
		})()`);
		await mapping(true);
		await open(1);
		await input('[data-jira-create-name]', 'Mapped retry');
		await input('[data-create-field="summary"] input', 'Mapping fixture');
		const beforeRetry = (await h.ledger()).length;
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`${runtime}.creations.read()[0]?.state==='note-created'&&document.querySelector('.notice-container')?.textContent.includes('problem')`,
			30000,
		);
		const pending = await h.evaluate(`${runtime}.creations.read()[0]`);
		const partial = await h.readVault(partialPath);
		assert.equal(parse(partial.split('---')[1]).key, null);
		assert(
			!JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).jira.connectionBindings.some(
				(b) => b.path === partialPath,
			),
		);
		assert(
			partial.includes('first-' + pending.issueKey) &&
				partial.includes('last-' + pending.issueKey) &&
				!partial.includes('problem:'),
		);
		await shot('mapping-partial-en-dark');
		await h.restart();
		await h.waitFor(`!!${runtime}`, 30000);
		await h.evaluate(`(async()=>{
			await app.workspace.openLinkText(${JSON.stringify(path)},'',false);
			await app.vault.append(app.vault.getFileByPath(${JSON.stringify(partialPath)}),'\\nUser addition\\n');return null;
		})()`);
		await h.waitFor(`!!${view}.v2?.snapshot`);
		await mapping(false);
		const changeStatus = (id, name) => h.patchJiraFixture('/jira-b', pending.issueKey, { status: { id, name } });
		await changeStatus('99', 'Outside board');
		await open(1);
		await h.evaluate(`document.querySelector('${modal} .checkbox-container').click()`);
		await h.click('[data-action="recover-jira-creation"]');
		await h.waitFor(
			`document.querySelector('${modal}').textContent.includes('Add the current Jira status')`,
			30000,
		);
		assert.equal(await h.readVault(partialPath), partial + '\nUser addition\n');
		await shot('mapping-retry-unlisted');
		await changeStatus('4', 'Done');
		await h.evaluate(`(async()=>{
			const vault=app.vault,path=${JSON.stringify(partialPath)};
			await vault.rename(vault.getFileByPath(path),'Original held.md');
			await vault.create(path,'Replacement note');return null;
		})()`);
		await h.click('[data-action="recover-jira-creation"]');
		await h.waitFor(
			`document.querySelector('${modal}').textContent.includes('missing or has been replaced')`,
			30000,
		);
		assert.equal(await h.readVault(partialPath), 'Replacement note');
		await h.evaluate(`(async()=>{
			const vault=app.vault,path=${JSON.stringify(partialPath)};
			await vault.delete(vault.getFileByPath(path));
			await vault.rename(vault.getFileByPath('Original held.md'),path);return null;
		})()`);
		await h.evaluate(`(()=>{
			const vault=app.vault, process=vault.process;
			vault.process=async function(file,...args){
				if(file.path===${JSON.stringify(partialPath)}){
					vault.process=process;
					await vault.append(file,'Concurrent edit\\n');
				}
				return process.call(this,file,...args);
			};
		})()`);
		await h.click('[data-action="recover-jira-creation"]');
		await h.waitFor(
			`document.querySelector('${modal}').textContent.includes('note key or field roles changed')`,
			30000,
		);
		assert.equal(await h.readVault(partialPath), partial + '\nUser addition\nConcurrent edit\n');
		await h.click('[data-action="recover-jira-creation"]');
		await h.waitFor(`${runtime}.creations.read().length===0`, 30000);
		const final = await h.readVault(partialPath);
		assert(
			final.includes('Concurrent edit') &&
				final.includes(tracker) &&
				final.includes(mainTemplate.split('### Time spent')[1].split('### Description')[0]),
		);
		const projected = parse(final.split('---')[1]);
		assert.equal(projected.key, pending.issueKey);
		assert.equal(projected.parent, '');
		assert(projected.self.includes('/jira-b/rest/api/'));
		assert.equal(projected.openlink, `[${pending.issueKey}](${projected.link})`);
		assert(
			final.includes('fixed-' + pending.issueKey) &&
				final.includes('User addition') &&
				final.includes('status: Done'),
		);
		assert.equal((await h.ledger()).slice(beforeRetry).filter((r) => r.method === 'POST').length, 1);
		assert.equal(
			JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).jira.connectionBindings.filter(
				(b) => b.path === partialPath,
			).length,
			1,
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'partial projection survives restart, rejects unlisted status and repairs the edited file with one POST total',
			true,
		);
		const identityKey = 'LOCAL-901',
			localPath = folder + '/Local identity.md',
			renamed = folder + '/Renamed local.md';
		await h.seedJiraFixture('/jira-a', identityKey);
		const baseUrl = initial.connections[0].jiraUrl.replace(/\/$/, '');
		const localTemplate = `---\nkey: ${identityKey}\nparent: OLD-1\nstatus: To Do\nlink: ${baseUrl}/browse/${identityKey}\nself: ${baseUrl}/rest/api/3/issue/${identityKey}\nopenlink: old\n---\n~~~simple-time-tracker\nnot-json\n~~~\n`;
		await h.evaluate(`(async()=>{
			await app.vault.modify(app.vault.getFileByPath('Main creation template.md'),${JSON.stringify(localTemplate)});
			await ${plugin}.saveSettings(s=>({global:{...s.global,issuesFolder:${JSON.stringify(folder)}}}));return null;
		})()`);
		const localOffset = (await h.ledger()).length;
		await h.click(surface + ' [data-column-id="todo"] [data-action="add-card"]');
		await input('[data-creation-name]', 'Local identity');
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(
			`typeof ${plugin}.settings.localCardOrigins?.[${JSON.stringify(localPath)}]==='number'&&document.querySelector('.notice-container').textContent.includes('Local identity')`,
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		const localBytes = await h.readVault(localPath);
		assert(
			localBytes.includes('parent: OLD-1') &&
				localBytes.includes('openlink: old') &&
				localBytes.includes('~~~simple-time-tracker\nnot-json\n~~~'),
		);
		await h.evaluate(
			`(async()=>{await app.fileManager.renameFile(app.vault.getFileByPath(${JSON.stringify(localPath)}),${JSON.stringify(renamed)});return null})()`,
		);
		await h.waitFor(
			`${plugin}.settings.localCardOrigins?.[${JSON.stringify(renamed)}]===app.vault.getFileByPath(${JSON.stringify(renamed)}).stat.ctime`,
		);
		await h.restart();
		await h.waitFor(`!!${runtime}`, 30000);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(path)},'',false);await ${plugin}.rebuildCache();return null})()`,
		);
		await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
		assert.equal(
			await h.evaluate(
				`Object.values(${plugin}.settings.issueKeyToFilePathCache).some(v=>v.path===${JSON.stringify(renamed)})`,
			),
			false,
		);
		assert.equal((await h.ledger()).length, localOffset);
		await h.click(surface + ' [data-column-id="todo"] [data-action="add-card"]');
		await select('[data-creation-mode]', 'jira-import');
		await select('[data-import-connection]', initial.connections[0].connectionId);
		await input('[data-import-key]', identityKey);
		await input('[data-import-name]', 'Separate issue');
		await h.click('[data-action="import-jira-card"]');
		await h.waitFor(`document.querySelector('[data-action="import-jira-card"]')?.hidden===true`, 30000);
		assert((await h.readVault(folder + '/Separate issue.md')).includes('key: ' + identityKey));
		await h.assertVaultUnchanged(renamed, localBytes);
		await h.assertVaultUnchanged('Main creation template.md', localTemplate);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'local template identity survives rename, restart and cache rebuild; importing the same key creates a separate note',
			true,
		);
		for (const apply of [false, true]) {
			await h.click(surface + ' [data-action="board-menu"]');
			await h.waitFor(
				`(()=>{const el=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!el)return false;el.dataset.localSettings='';return true;})()`,
			);
			await h.click('[data-local-settings]');
			await h.click('[data-section="jira-bindings"] > .jira-collapsible-header');
			await input('[data-action="binding-search"]', renamed);
			const row = `[data-binding-path="${renamed}"]`;
			await h.waitFor(`!!document.querySelector(${JSON.stringify(row)})`);
			assert.equal(await h.evaluate(`document.querySelector(${JSON.stringify(row + ' select')}).value`), '');
			await select(row + ' select', 'fixture-b');
			await h.click(row + ' [data-action="confirm-binding"]');
			await h.click(`[data-action="${apply ? 'apply' : 'cancel'}-board-settings"]`);
			await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
			if (apply) await h.waitFor(`${plugin}.settings.localCardOrigins[${JSON.stringify(renamed)}]===undefined`);
			assert.equal(
				await h.evaluate(`typeof ${plugin}.settings.localCardOrigins[${JSON.stringify(renamed)}]==='number'`),
				!apply,
			);
			await h.assertVaultUnchanged(renamed, localBytes);
		}
		h.check('local identity has no automatic suggestion; only saved explicit binding releases it', true);
		await h.evaluate(
			`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 700,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse()`);
		await open(1);
		await h.waitFor(`!!document.querySelector('[data-create-field="priority"] select')`);
		await shot('v2-jira-create-server-ru-light-520');
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 540,
			deviceScaleFactor: 1,
			mobile: false,
		});
		assert(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(modal + ' .jira-kanban-inspector-list')}).clientHeight>48`,
			),
		);
		await shot('v2-jira-create-server-ru-light-short');
		await h.evaluate(
			`document.querySelector('[data-create-field="priority"]').scrollIntoView({block:'end',behavior:'instant'})`,
		);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		const priorityBounds = await h.evaluate(`(()=>{
			const row=document.querySelector('[data-create-field="priority"]'),list=row.closest('.jira-kanban-inspector-list');
			const bounds=row.getBoundingClientRect(),viewport=list.getBoundingClientRect();
			return {top:bounds.top,bottom:bounds.bottom,listTop:viewport.top,listBottom:viewport.bottom,
				border:getComputedStyle(row).borderTopWidth,controlsHeight:document.querySelector('.jira-kanban-inspector-controls').clientHeight};
		})()`);
		await shot('v2-jira-create-priority-ru-light-short');
		assert(
			priorityBounds.top >= priorityBounds.listTop - 1 &&
				priorityBounds.bottom <= priorityBounds.listBottom + 1 &&
				priorityBounds.border === '0px',
			'short modal must show the whole final Priority row: ' + JSON.stringify(priorityBounds),
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
	} finally {
		await h.evaluate(`(()=>{
			localStorage.setItem('language','en');
			document.body.classList.remove('theme-light');document.body.classList.add('theme-dark');
			document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)')?.click();
			return null;
		})()`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1920,
			height: 1000,
			deviceScaleFactor: 1,
			mobile: false,
		});
	}
}
