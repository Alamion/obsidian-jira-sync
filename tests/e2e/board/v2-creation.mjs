import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	try {
		const plugin = `app.plugins.plugins['jira-sync']`,
			view = 'app.workspace.activeLeaf.view.controller.view';
		await h.waitFor(`!!${plugin}?.kanbanRuntime`, 30000);
		const offset = (await h.ledger()).length,
			initial = await h.readSettings();
		const folder = 'create-cards',
			basePath = 'Creation review.base',
			templatePath = 'Creation template.md';
		const config = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
		const v2 = {
			schemaVersion: 2,
			viewId: 'creation-review',
			mode: 'jira',
			columnsByProperty: {
				'note.stage': [
					{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
					{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
					{ id: 'mixed', label: 'Combined', representedValues: ['Review', 'Blocked'], collapsed: false },
				],
			},
			unlistedPolicy: 'column',
			presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
			columnPresentation: {},
			cardPlacement: {},
			filters: config.filters,
			jira: {
				fields: config.fields,
				connectionBindings: [],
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
					name: 'creation-review',
					groupBy: { property: 'stage', direction: 'ASC' },
					order: ['summary', 'stage'],
					jiraKanban: JSON.stringify(v2),
				},
			],
		};
		const shot = async (name) => {
			const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
		};
		const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
		const add = (id) => surface + ` [data-column-id="${id}"] [data-action="add-card"]`;
		const input = async (selector, value) =>
			h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
		const open = async (id) => {
			await h.waitFor(
				`!!${view}.v2?.saveHost.readOrigin()&&!${view}.v2.placementQueue.active&&!${view}.v2.collapseSaving`,
			);
			await h.evaluate(
				`new Promise(resolve=>{document.querySelector(${JSON.stringify(add(id))}).scrollIntoView({block:'nearest',inline:'center'});requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null)))})`,
			);
			await h.click(add(id));
			try {
				await h.waitFor(`!!document.querySelector('.jira-kanban-create-modal')`);
			} catch (error) {
				await shot('v2-creation-open-failure');
				const state = await h.evaluate(`(()=>{const s=${view}.v2;return {
					base:app.workspace.activeLeaf.view.file?.path,
					origin:!!s?.saveHost.readOrigin(),warning:s?.warning.textContent,
					active:s?.placementQueue.active,uncertain:s?.placementQueue.unconfirmed,
					buttonDisabled:document.querySelector(${JSON.stringify(add(id))})?.disabled,
					notices:document.querySelector('.notice-container')?.textContent,
				}})()`);
				throw new Error(error.message + '; state=' + JSON.stringify(state));
			}
		};
		await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(templatePath)},'---\\nkey: OLD-1\\nparent: OLD-2\\nself: ${initial.connections[0].jiraUrl}/rest/api/3/issue/OLD-1\\nlink: ${initial.connections[0].jiraUrl}/browse/OLD-1\\nopenlink: old\\nkeep: template-value\\n---\\n\\nTemplate body\\n\`jira-sync-line-summary\`old\\n~~~timekeep\\n{"entries":[]}\\n~~~\\n~~~simple-time-tracker\\ninvalid\\n~~~\\n');
		await app.vault.create(${JSON.stringify(folder + '/Seed.md')},'---\\nsummary: Seed\\nstage: Todo\\n---\\nSeed body');
		await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(stringify(base))});
		await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);
		return null;
	})()`);
		await h.waitFor(
			`${view}.v2?.snapshot.property==='note.stage'&&!!document.querySelector(${JSON.stringify(add('todo'))})`,
		);
		await open('done');
		assert(await h.evaluate(`document.querySelector('[data-action="create-local-card"]').disabled`));
		assert(
			await h.evaluate(
				`document.querySelector('.jira-kanban-create-modal [role="status"]').textContent.includes("outside this Base")`,
			),
		);
		assert(
			await h.evaluate(
				`document.querySelector('.jira-kanban-create-modal').textContent.includes(${JSON.stringify(initial.global.issuesFolder)})`,
			),
		);
		await shot('v2-create-folder-conflict-en-dark');
		assert.equal((await h.ledger()).length, offset);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'inherited Issues folder outside the Base source is shown explicitly and creation is disabled before any write',
			true,
		);
		// Global defaults and a native board override use the same separate editor.
		await h.evaluate(`(async()=>{
		const p=${plugin}; const expected=p.kanbanDefaultsStore.capture();
		const value=structuredClone(p.settings.kanbanDefaults??{schemaVersion:1,presentation:{}});
		value.creation={templatePath:${JSON.stringify(templatePath)},folder:${JSON.stringify(folder)}};
		await p.kanbanDefaultsStore.save(expected,value);return null;
	})()`);
		await open('done');
		assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-create-modal input').length`), 1);
		await input('[data-creation-name]', 'Ordinary created');
		assert(
			await h.evaluate(`(()=>{
			const el=document.querySelector('[data-creation-name]'),row=el.closest('.setting-item');
			const list=el.closest('.jira-kanban-inspector-list');
			return el.getBoundingClientRect().top-row.getBoundingClientRect().top>=10&&row.getBoundingClientRect().bottom-el.getBoundingClientRect().bottom>=10
				&&el.getBoundingClientRect().top-list.getBoundingClientRect().top>=10
				&&list.getBoundingClientRect().bottom-el.getBoundingClientRect().bottom>=10
				&&getComputedStyle(row).borderTopWidth==='0px'&&getComputedStyle(list).borderBottomWidth==='0px';
		})()`),
		);
		await shot('v2-create-en-dark');
		const originalTemplate = await h.readVault(templatePath);
		for (const replace of [false, true]) {
			await h.evaluate(`(()=>{
				const read=app.vault.read;
				app.vault.read=async function(file,...args){
					const text=await read.call(this,file,...args);
					if(file.path===${JSON.stringify(templatePath)}){
						this.read=read;
						if(${replace}){await this.delete(file);await this.create(${JSON.stringify(templatePath)},text);}
						else await this.modify(file,text+'Edited');
					}
					return text;
				};
			})()`);
			await h.click('[data-action="create-local-card"]');
			await h.waitFor(
				`!!document.querySelector('.notice-container .notice')&&!document.querySelector('[data-action="create-local-card"]').disabled`,
			);
			assert.equal(await h.evaluate(`!!app.vault.getFileByPath('create-cards/Ordinary created.md')`), false);
			await h.evaluate(
				`(async()=>{await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(templatePath)}),${JSON.stringify(originalTemplate)});return null})()`,
			);
		}
		h.check('editing or replacing a template after read cancels local creation', true);
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Ordinary created.md')})&&document.querySelector('.notice-container')?.textContent.includes('Created:')`,
		);
		const ordinary = folder + '/Ordinary created.md',
			content = await h.readVault(ordinary);
		assert(content.includes('keep: template-value') && content.includes('Template body'));
		assert(content.includes('`jira-sync-line-summary`Ordinary created'));
		assert(
			content.includes('key: OLD-1') &&
				content.includes('parent: OLD-2') &&
				!content.includes('stage:') &&
				!content.includes('status:'),
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(surface + ` [data-column-id="done"] .jira-kanban-card[data-path="${ordinary}"]`)})`,
		);
		assert.equal((await h.ledger()).length, offset);
		h.check(
			'Jira-mode Add a card creates an ordinary note from independent inherited template and persists board-only placement without Jira/status writes',
			true,
		);
		// Existing names fail before any creation.
		await open('todo');
		await input('[data-creation-name]', 'Ordinary created');
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(`document.querySelector('.notice-container')?.textContent.includes('already exists')`);
		await h.assertVaultUnchanged(ordinary, content);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check('existing note paths fail closed without overwrites', true);
		// Native settings form: view override/reset independent from inbound settings.
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const el=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!el)return false;el.dataset.creationSettingsMenu='';return true;})()`,
		);
		await h.click('[data-creation-settings-menu]');
		await h.waitFor(`!!document.querySelector('.jira-kanban-settings-v2')`);
		await h.click('[data-section="creation"] .jira-collapsible-header');
		await h.waitFor(`!!document.querySelector('[data-creation-setting="templatePath"]')`);
		await h.click('[data-creation-setting="folder"]');
		await h.waitFor(`!!document.querySelector('.suggestion-container .suggestion-item')`);
		assert(
			await h.evaluate(
				`document.querySelector('.suggestion-container').textContent.includes(${JSON.stringify(folder)})`,
			),
		);
		await h.client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
		await h.client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
		await input('[data-creation-setting="templatePath"]', '');
		await shot('v2-creation-settings-en-dark');
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
		await open('todo');
		assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-create-modal input').length`), 1);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		assert.equal((await h.readSettings()).global.templatePath, initial.global.templatePath);
		h.check(
			'native per-board creation-template blank override does not alter global creation defaults or inbound Jira template',
			true,
		);
		// Switch to local mode; the new note must use the existing property reservation.
		await h.evaluate(`(()=>{
		const v=${view},config=JSON.parse(v.config.get('jiraKanban'));
		config.mode='local';v.config.set('jiraKanban',JSON.stringify(config));return null;
	})()`);
		await h.waitFor(`${view}.v2?.currentConfig().mode==='local'&&!!${view}.v2.saveHost.readOrigin()`);
		await open('mixed');
		await h.evaluate(`(()=>{const mode=document.querySelector('[data-creation-mode]');
			mode.value='jira-import';mode.dispatchEvent(new Event('change',{bubbles:true}));return null})()`);
		assert.equal(await h.evaluate(`!!document.querySelector('[data-action="import-jira-card"]')`), false);
		assert(
			(await h.evaluate(`document.querySelector('.jira-kanban-create-modal').textContent`)).includes(
				'requires a Jira board grouped by its status',
			),
		);
		await h.evaluate(`(()=>{const mode=document.querySelector('[data-creation-mode]');
			mode.value='jira-create';mode.dispatchEvent(new Event('change',{bubbles:true}));return null})()`);
		assert.equal(await h.evaluate(`!!document.querySelector('[data-action="create-jira-card"]')`), false);
		await h.evaluate(`(()=>{const mode=document.querySelector('[data-creation-mode]');
			mode.value='local';mode.dispatchEvent(new Event('change',{bubbles:true}));return null})()`);
		h.check(
			'local-board shell explains unsupported Jira create/import panels and exposes no submission action while preserving local creation',
			true,
		);
		await input('[data-creation-name]', 'Local created');
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(`document.querySelector('.notice-container')?.textContent.includes('reservation')`);
		assert.equal(
			await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(folder + '/Local created.md')})`),
			null,
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const el=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Reserve grouping property for local moves');if(!el)return false;el.dataset.reserveCreation='';return true;})()`,
		);
		await h.click('[data-reserve-creation]');
		await h.click('[data-action="confirm-local-property"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-local-property')`);
		await open('mixed');
		await input('[data-creation-name]', 'Local created');
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Local created.md')})&&document.querySelector('.notice-container')?.textContent.includes('Created:')`,
		);
		const local = await h.readVault(folder + '/Local created.md');
		assert(local.includes('stage: Review') && !local.includes('template-value'));
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(surface + ` [data-column-id="mixed"] .jira-kanban-card[data-path="${folder}/Local created.md"]`)})`,
		);
		h.check(
			'name-only local creation refuses an unreserved grouping property; reserved aggregate creation uses its first configured scalar without Jira',
			true,
		);
		assert.equal((await h.ledger()).length, offset);
		await shot('v2-creation-columns-en-dark');
		assert(
			await h.evaluate(`(()=>{
		const board=document.querySelector(${JSON.stringify(surface + ' .jira-kanban-board')});
		const columns=[...board.querySelectorAll(':scope > .jira-kanban-column')];
		return columns.every(el=>el.getBoundingClientRect().height<board.getBoundingClientRect().height);
	})()`),
		);
		await h.evaluate(`(async()=>{
		for(let i=0;i<18;i++)await app.vault.create(${JSON.stringify(folder + '/Tall ')}+i+'.md','---\\nsummary: Tall '+i+'\\nstage: Done\\n---\\n');
		return null;
	})()`);
		await h.waitFor(
			`document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="done"] .jira-kanban-card')}).length>=18`,
		);
		assert(
			await h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(surface + ' [data-column-id="done"]')});
		const body=el.querySelector('.jira-kanban-column-body');
		return body.scrollHeight>body.clientHeight&&el.getBoundingClientRect().bottom<=document.querySelector(${JSON.stringify(surface)}).getBoundingClientRect().bottom+1;
	})()`),
		);
		await shot('v2-creation-columns-tall-en-dark');
		await h.evaluate(`localStorage.setItem('language','ru');app.changeTheme('moonstone')`);
		await h.restart();
		await h.waitFor(`!!${plugin}?.kanbanRuntime`, 30000);
		await h.evaluate(
			`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 760,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse()`);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);return null;})()`,
		);
		await h.waitFor(`!!document.querySelector(${JSON.stringify(add('mixed'))})`);
		await open('mixed');
		assert(
			await h.evaluate(
				`document.querySelector('.jira-kanban-create-modal').textContent.includes('Создать локальную карточку')`,
			),
		);
		await shot('v2-create-ru-light-520');
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		const restarted = parse(await h.readVault(basePath));
		assert.equal(JSON.parse(restarted.views[0].jiraKanban).creation.templatePath, '');
		assert.equal((await h.ledger()).length, offset);
		h.check(
			'content-height columns cap tall lists with internal scrolling and a fixed footer; independent settings persist across physical restart with RU light narrow creation form',
			true,
		);
		await h.evaluate(`(async()=>{
			localStorage.setItem('language','en');
			const p=${plugin};
			await p.saveSettings(()=>({
				global:{...p.settings.global,templatePath:${JSON.stringify(templatePath)}},
				kanbanDefaults:{...p.settings.kanbanDefaults,creation:{folder:${JSON.stringify(folder)}}},
			}));
			const v=${view},config=JSON.parse(v.config.get('jiraKanban'));
			delete config.creation;
			v.config.set('jiraKanban',JSON.stringify(config));
			return null;
		})()`);
		await h.waitFor(`!!${view}.v2.saveHost.readOrigin()&&!${view}.v2.currentConfig().creation`);
		await open('mixed');
		await input('[data-creation-name]', 'Inherited main template');
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/Inherited main template.md')})&&document.querySelector('.notice-container')?.textContent.includes('Inherited main template')`,
		);
		const inherited = await h.readVault(folder + '/Inherited main template.md');
		assert(inherited.includes('Template body') && inherited.includes('keep: template-value'));
		assert(inherited.includes('`jira-sync-line-summary`Inherited main template'));
		assert(inherited.includes('key: OLD-1') && inherited.includes('parent: OLD-2'));
		assert(
			inherited.includes('openlink: old') &&
				inherited.includes('/browse/OLD-1') &&
				inherited.includes('/rest/api/3/issue/OLD-1'),
		);
		assert(inherited.includes('~~~timekeep\n{"entries":[]}\n~~~\n~~~simple-time-tracker\ninvalid\n~~~\n'));
		assert.equal((await h.ledger()).length, offset);
		assert(
			await h.evaluate(`document.querySelector('.jira-kanban-create-modal [role="status"]').textContent===''`),
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'local creation inherits the main plugin template when both Kanban overrides are absent; success uses a native toast, not inline result text',
			true,
		);
		const inheritedPath = folder + '/Inherited main template.md';
		const result = await h.evaluate(`(async()=>{
			const scheduler=${plugin}.automation.scheduler;
			const result=await scheduler.run({id:'local-origin',folder:${JSON.stringify(folder)}},{runId:'local-origin',slotUtc:Date.now()},()=>true);
			scheduler.progress=undefined;
			return result.counts;
		})()`);
		assert(result.skipped > 0);
		assert.equal((await h.ledger()).length, offset);
		await h.assertVaultUnchanged(inheritedPath, inherited);
		await h.evaluate(
			`(async()=>{const path=${JSON.stringify(inheritedPath)};await app.vault.delete(app.vault.getFileByPath(path));await app.vault.create(path,'Independent replacement');return null})()`,
		);
		await h.waitFor(`${plugin}.settings.localCardOrigins[${JSON.stringify(inheritedPath)}]===undefined`);
		await h.assertVaultUnchanged(inheritedPath, 'Independent replacement');
		h.check('folder refresh leaves local identities untouched and deletion clears the path for reuse', true);
		await h.evaluate(`(async()=>{
		localStorage.setItem('language','en');
		await ${plugin}.saveSettings(()=>({global:{...${plugin}.settings.global,templatePath:${JSON.stringify(initial.global.templatePath)}},kanbanDefaults:${JSON.stringify(initial.kanbanDefaults ?? { schemaVersion: 1, presentation: {} })},localStageProperties:${JSON.stringify(initial.localStageProperties ?? { schemaVersion: 1, properties: {} })}}));
		return null;
	})()`);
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
