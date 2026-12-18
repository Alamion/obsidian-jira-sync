import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { runImportMatrix } from './issue-import-matrix.mjs';

export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	const view = 'app.workspace.activeLeaf.view.controller.view';
	const board = '.workspace-leaf.mod-active .jira-kanban-v2';
	const basePath = 'Issue import.base',
		folder = 'import-cards',
		key = 'IMPORT-701';
	const initial = await h.readSettings();
	const timers =
		'```timekeep\r\n{"entries":[]}\r\n```\r\n~~~simple-time-tracker\n`jira-sync-line-key`unchanged\n~~~\n';
	const template = '---\nkey:\nparent: OLD-1\nself:\nlink:\nopenlink:\nformula: "{{keep}}"\n---\n' + timers;
	await h.seedJiraFixture('/jira-a', key);
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'issue-import',
		mode: 'jira',
		columnsByProperty: {
			'note.status': [
				{ id: 'todo', label: 'To Do', representedValues: ['To Do'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		presentation: {},
		creation: { folder, templatePath: 'Import board template.md' },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			routing: [],
			statusBindings: initial.connections.map((c) => ({
				connectionId: c.connectionId,
				localValue: 'To Do',
				statusId: '1',
			})),
		},
	};
	const base = {
		filters: { and: [`file.inFolder("${folder}")`] },
		views: [
			{
				type: 'jira-kanban',
				name: 'issue-import',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'key', 'status'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	await h.evaluate(`(async()=>{
		localStorage.setItem('language','en');
		const p=${plugin};
		await p.saveSettings(()=>({fetchIssue:{...p.settings.fetchIssue,filenameTemplate:'{summary} ({key})',fields:['*all']}}));
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create('Import board template.md',${JSON.stringify(template)});
		await app.vault.create(${JSON.stringify(folder + '/Seed.md')},'---\\nsummary: Local seed\\nstatus: To Do\\n---\\n');
		await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(stringify(base))});
		await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);return null;
	})()`);
	const change = (selector, value, event = 'change') =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing input');
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return null;
	})()`);
	const close = () =>
		h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
	const open = async (column = 'done') => {
		await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
		await h.click(board + ` [data-column-id="${column}"] [data-action="add-card"]`);
		await h.waitFor(`!!document.querySelector('[data-creation-mode]')`);
		await change('[data-creation-mode]', 'jira-import');
		await h.waitFor(`document.querySelector('[data-import-key]')?.getBoundingClientRect().width>0`);
	};
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await h.waitFor(`!!${view}.v2?.snapshot&&!!${view}.v2.saveHost.readOrigin()`);
	const offset = (await h.ledger()).length;
	await open();
	assert.equal(
		await h.evaluate(`document.querySelector('[data-import-connection]').value`),
		initial.connections[0].connectionId,
	);
	assert.equal(await h.evaluate(`document.querySelectorAll('.modal').length`), 1);
	await change('[data-import-key]', key, 'input');
	// Keyboard access uses real CDP Tab; values above use native input/change events.
	await h.evaluate(`document.querySelector('[data-import-key]').focus()`);
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyDown',
		key: 'Tab',
		code: 'Tab',
		windowsVirtualKeyCode: 9,
	});
	await h.client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
	assert.equal(await h.evaluate(`document.activeElement?.hasAttribute('data-import-name')`), true);
	await shot('004-import-en-dark-normal');
	await h.click('[data-action="import-jira-card"]');
	const path = folder + `/Fixture ${key} (${key}).md`;
	await h.waitFor(`!!app.vault.getFileByPath(${JSON.stringify(path)})`, 20000);
	await h.waitFor(`document.querySelector('.jira-kanban-create-modal')?.textContent.includes('Open note')`, 20000);
	const bytes = await h.readVault(path);
	const fm = parse(bytes.split('---')[1]);
	assert.equal(fm.parent, '');
	assert.equal(fm.formula, '{{keep}}');
	assert.equal(fm.link, initial.connections[0].jiraUrl.replace(/\/$/, '') + '/browse/' + key);
	assert.equal(fm.openlink, `[${key}](${fm.link})`);
	assert(fm.self.includes('/jira-a/rest/api/'));
	assert(bytes.includes(timers));
	assert(bytes.includes(`key: ${key}`) && bytes.includes('status: To Do'));
	const saved = JSON.parse(parse(await h.readVault(basePath)).views[0].jiraKanban);
	assert.equal(saved.jira.connectionBindings.length, 1);
	assert.equal(saved.jira.connectionBindings[0].path, path);
	assert.equal(saved.jira.connectionBindings[0].connectionId, initial.connections[0].connectionId);
	const settings = await h.readSettings();
	const stamps = Object.values(settings.issueKeyToFilePathCache).filter((v) => v?.path === path);
	assert.equal(stamps.length, 1);
	assert.equal(stamps[0].ctime, saved.jira.connectionBindings[0].fileCtime);
	const requests = (await h.ledger()).slice(offset);
	assert.equal(requests.length, 1);
	assert.equal(requests[0].method.toLowerCase(), 'get');
	assert(requests[0].path.includes('/jira-a/'));
	h.check(
		'one key input imports through production GET/mapper/write and confirms the captured account stamp and board binding',
		true,
	);
	await shot('004-import-success-en-dark');
	await close();
	await h.waitFor(`!!document.querySelector(${JSON.stringify(board + ` [data-path="${path}"]`)})`);
	h.check('import from Done keeps the actual To Do status and displays the card without a transition', true);
	await h.seedJiraFixture('/jira-a', 'IMPORT-702');
	await h.patchJiraFixture('/jira-a', 'IMPORT-702', { assignee: null });
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await p.saveSettings(()=>({fieldMapping:{...p.settings.fieldMapping,fieldMappingsStrings:{
			...p.settings.fieldMapping.fieldMappingsStrings,
			assignee:{toJira:'null',fromJira:'issue.fields.assignee.displayName'}
		}}}));
		return null;
	})()`);
	await h.saveLayout();
	for (const language of ['en', 'ru']) {
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(language)})`);
		await h.reload(
			`!!${plugin}?.kanbanRuntime && !!app.workspace.activeLeaf?.view?.controller?.view?.v2?.saveHost.readOrigin()`,
		);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();return null;})()`,
		);
		for (const theme of ['dark', 'light'])
			for (const width of [1440, 520]) {
				await h.evaluate(
					`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}')`,
				);
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height: 900,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await open();
				assert.equal(
					await h.evaluate(`document.querySelector('[data-import-connection]').value`),
					initial.connections[0].connectionId,
				);
				await change('[data-import-key]', 'IMPORT-702', 'input');
				assert(
					await h.evaluate(
						`(()=>{const modal=document.querySelector('.jira-kanban-create-modal');return modal.scrollWidth<=modal.clientWidth+1&&!!document.querySelector('[data-action="import-jira-card"]')})()`,
					),
				);
				await shot(`004-import-${language}-${theme}-${width}`);
				await h.waitFor(`document.querySelectorAll('.notice').length===0`, 15000);
				await h.click('[data-action="import-jira-card"]');
				await h.waitFor(
					`document.querySelector('.notice-container')?.textContent.includes('assignee') && !document.querySelector('[data-action="import-jira-card"]').disabled`,
				);
				assert.equal(
					await h.evaluate(`!!app.vault.getFileByPath('import-cards/Fixture IMPORT-702 (IMPORT-702).md')`),
					false,
				);
				assert(await h.evaluate(`!document.querySelector('[data-action="import-jira-card"]').disabled`));
				await shot(`004-import-mapping-${language}-${theme}-${width}`);
				await close();
			}
	}
	h.check(
		'single modal import form, persisted prefill, keyboard focus and layout checked across EN/RU normal/narrow light/dark',
		true,
	);
	h.check(
		'unsafe null-assignee custom conversion names the field, leaves no partial note and permits correction',
		true,
	);
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await p.saveSettings(()=>({fieldMapping:{...p.settings.fieldMapping,fieldMappingsStrings:{
			...p.settings.fieldMapping.fieldMappingsStrings,
			assignee:{toJira:'null',fromJira:'issue.fields.assignee?.displayName ?? ""'}
		}}}));
		return null;
	})()`);
	await h.reload(
		`!!${plugin}?.kanbanRuntime && !!app.workspace.activeLeaf?.view?.controller?.view?.v2?.saveHost.readOrigin()`,
	);
	await open();
	await change('[data-import-key]', 'IMPORT-702', 'input');
	await h.click('[data-action="import-jira-card"]');
	await h.waitFor(`document.querySelector('.jira-kanban-create-modal')?.textContent.includes('Open note')`, 20000);
	assert((await h.readVault('import-cards/Fixture IMPORT-702 (IMPORT-702).md')).includes('assignee: ""'));
	h.check(
		'the same issue imports successfully with a null-safe custom mapping, without weakening strict projection',
		true,
	);
	await shot('004-import-mapping-corrected-en-dark');
	await close();
	const reimportPath = 'import-cards/Fixture IMPORT-702 (IMPORT-702).md';
	await h.evaluate(`app.vault.delete(app.vault.getFileByPath(${JSON.stringify(reimportPath)}))`);
	await h.waitFor(`!${view}.v2.model.sourcePaths.has(${JSON.stringify(reimportPath)})`);
	await open();
	await change('[data-import-key]', 'IMPORT-702', 'input');
	await h.click('[data-action="import-jira-card"]');
	await h.waitFor(`document.querySelector('.jira-kanban-create-modal')?.textContent.includes('Open note')`, 20000);
	const reimported = JSON.parse(parse(await h.readVault(basePath)).views[0].jiraKanban);
	const reimportCtime = await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(reimportPath)}).stat.ctime`);
	assert.equal(
		reimported.jira.connectionBindings.find((binding) => binding.path === reimportPath)?.fileCtime,
		reimportCtime,
	);
	h.check('delete then reimport with a valid mapping confirms the replacement exact-file binding', true);
	await close();
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await p.saveSettings(()=>({collapsedSections:{...p.settings.collapsedSections,fieldMappings:true}}));
		app.setting.open();app.setting.openTabById('jira-sync');return null;
	})()`);
	await h.click('[data-mapping="catalog"]');
	await h.waitFor(`!!document.querySelector('.jira-mapping-catalog')`);
	await change('[data-mapping="catalog-select"]', 'parent_key');
	await change('[data-mapping="catalog-name"]', 'parent_key', 'input');
	await h.click('[data-mapping="catalog-copy"]');
	await h.waitFor(`!!document.querySelector('.jira-mapping-authoring')`);
	await shot('004-parent-key-default-settings-en-dark');
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	const parentMapping = (await h.readSettings()).fieldMapping.fieldMappingsStrings.parent_key;
	assert.equal(parentMapping.jiraFieldName, 'parent');
	assert(parentMapping.fromJira.includes('parent'));
	assert(parentMapping.toJira.includes('null'));
	await h.evaluate(`app.setting.close()`);
	await h.reload(`!!${plugin}?.kanbanRuntime`);
	assert(
		await h.evaluate(`(()=>{
		const mapping=${plugin}.settings.fieldMapping.fieldMappings.parent_key;
		return ['2','3'].every(version=>mapping.fromJira({fields:{parent:null}},version)==='' &&
			mapping.fromJira({fields:{parent:{key:'PARENT-1'}}},version)==='PARENT-1' &&
			mapping.toJira('PARENT-2',version)===null);
	})()`),
	);
	h.check('catalog copy persists null-safe read-only parent_key through the current mapping editor', true);
	await runImportMatrix(h, { plugin, basePath, folder, board, view, open, close, change, shot });
}
