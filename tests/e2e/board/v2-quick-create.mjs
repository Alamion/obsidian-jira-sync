import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	const folder = 'Quick boards';
	const initial = await h.evaluate(`({
		locale:localStorage.getItem('language'),
		dark:document.body.classList.contains('theme-dark'),
		width:innerWidth,height:innerHeight
	})`);
	try {
		const key = async (key, code, modifiers = 0) => {
			for (const type of ['keyDown', 'keyUp'])
				await h.client.send('Input.dispatchKeyEvent', {
					type,
					key,
					code: key === 'Enter' ? 'Enter' : key === 'Escape' ? 'Escape' : 'KeyP',
					windowsVirtualKeyCode: code,
					modifiers,
				});
		};
		const shot = async (name) => {
			await h.waitFor(
				`![...document.querySelectorAll('.notice')].some(el=>/индексир|indexing/i.test(el.textContent))`,
				30000,
			);
			const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
		};
		const ready = async (path) => {
			await h
				.waitFor(
					`app.workspace.activeLeaf.view.file?.path===${JSON.stringify(path)}&&!!document.querySelector('.jira-kanban-settings-v2')`,
					15000,
				)
				.catch(async (error) => {
					await shot('quick-create-failure');
					const state = await h.evaluate(`({
				path:app.workspace.activeLeaf.view.file?.path,
				warnings:[...document.querySelectorAll('.jira-kanban-warning')].map(el=>el.textContent),
				notices:[...document.querySelectorAll('.notice')].map(el=>el.textContent),
				settingsOpen:!!document.querySelector('.jira-kanban-settings-v2')
			})`);
					throw new Error(error.message + ' ' + JSON.stringify(state), { cause: error });
				});
			assert.equal(
				await h.evaluate(
					`document.querySelector('select[aria-label="Workflow mode"], select[aria-label="Режим работы"]')?.value`,
				),
				'unconfigured',
			);
			const doc = parse(await h.readVault(path));
			assert.equal(doc.views[0].type, 'jira-kanban');
			assert.equal(JSON.parse(doc.views[0].jiraKanban).mode, 'unconfigured');
			assert.deepEqual(JSON.parse(doc.views[0].jiraKanban).jira.connectionBindings, []);
			return doc;
		};
		await h.waitFor(`${plugin}?.kanbanAvailability.available===true`);
		await h.evaluate(`(async()=>{
		await ${plugin}.settingsSaveChain;
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(folder + '/Existing.md')},'---\\nstatus: Inbox\\n---\\nKeep this note.\\n');
		app.vault.setConfig('newFileLocation','folder');
		app.vault.setConfig('newFileFolderPath',${JSON.stringify(folder)});
		return null;
	})()`);
		const originalSettings = await h.readSettings();
		const originalNote = await h.readVault(folder + '/Existing.md');
		const offset = (await h.ledger()).length;
		await h.click('.side-dock-ribbon-action[aria-label="Create Jira Kanban"]');
		const first = folder + '/Jira Kanban.base';
		const doc = await ready(first);
		assert.deepEqual(doc.filters.and, ['file.ext == "md"', `file.inFolder("${folder}")`]);
		await shot('quick-create-settings-en-dark');
		await key('Escape', 27);
		await h.waitFor(
			`!document.querySelector('.jira-kanban-settings-v2')&&!!document.querySelector(${JSON.stringify(surface)})`,
		);
		assert.deepEqual(parse(await h.readVault(first)), doc);
		await shot('quick-create-board-en-dark');
		h.check(
			'native ribbon creates a scoped .base in the configured new-file folder, opens existing settings, and Cancel leaves workflow unconfigured',
			true,
		);

		await key('p', 80, 2);
		await h.waitFor(`!!document.querySelector('.prompt-input')`);
		await h.client.send('Input.insertText', { text: 'Create Jira Kanban' });
		await h.waitFor(`document.querySelector('.suggestion-item')?.textContent.includes('Create Jira Kanban')`);
		await shot('quick-create-command-en-dark');
		await key('Enter', 13);
		const second = folder + '/Jira Kanban 1.base';
		const secondInitial = await ready(second);
		assert.notEqual(
			JSON.parse(secondInitial.views[0].jiraKanban).viewId,
			JSON.parse(doc.views[0].jiraKanban).viewId,
		);
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
		await h.waitFor(
			`(async()=> (await app.vault.read(app.vault.getFileByPath(${JSON.stringify(second)}))).includes('jiraKanban:'))()`,
		);
		const saved = parse(await h.readVault(second));
		assert.equal(JSON.parse(saved.views[0].jiraKanban).mode, 'unconfigured');
		assert.deepEqual(parse(await h.readVault(first)), doc);
		h.check(
			'keyboard command-palette action creates a unique sibling without overwriting, and settings Apply persists the existing native board config',
			true,
		);

		const contextFolder = 'Context folder';
		await h.evaluate(
			`(async()=>{
				await app.vault.createFolder(${JSON.stringify(contextFolder)});
				app.workspace.leftSplit.expand();
				const explorer=app.workspace.getLeavesOfType('file-explorer')[0];
				if(explorer)await app.workspace.revealLeaf(explorer);
				return null;
			})()`,
		);
		const folderSelector = `.nav-folder-title[data-path="${contextFolder}"]`;
		const point = await h.bounds(folderSelector);
		for (const type of ['mousePressed', 'mouseReleased'])
			await h.client.send('Input.dispatchMouseEvent', {
				type,
				x: point.x,
				y: point.y,
				button: 'right',
				clickCount: 1,
			});
		await h.waitFor(`(()=>{
		const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Create Jira Kanban');
		if(!item)return false;item.dataset.quickCreate='';return true;
	})()`);
		assert(await h.evaluate(`!!document.querySelector('[data-quick-create] svg.lucide-columns-3')`));
		await shot('quick-create-folder-menu-en-dark');
		await h.click('[data-quick-create]');
		const third = contextFolder + '/Jira Kanban.base';
		assert.deepEqual((await ready(third)).filters.and, ['file.ext == "md"', `file.inFolder("${contextFolder}")`]);
		await key('Escape', 27);
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
		h.check(
			'physical folder context menu exposes the native Lucide action and creates its board in that folder',
			true,
		);

		await h.evaluate(`localStorage.setItem('language','ru')`);
		await h.reload(`${plugin}?.kanbanAvailability.available===true&&app.workspace.layoutReady`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 820,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit?.collapse();app.workspace.rightSplit?.collapse()`,
		);
		await h.click('.side-dock-ribbon-action[aria-label="Создать Jira Kanban"]');
		const fourth = folder + '/Jira Kanban 2.base';
		await ready(fourth);
		const narrow = await h.evaluate(`(()=>{
			const row=document.querySelector('.jira-kanban-settings-v2 > .setting-item');
			const info=row.querySelector('.setting-item-info').getBoundingClientRect();
			const control=row.querySelector('select').getBoundingClientRect();
			const modal=document.querySelector('.jira-kanban-settings-modal').getBoundingClientRect();
			return {width:info.width,stacked:control.top>=info.bottom,contained:control.right<=modal.right};
		})()`);
		assert(
			narrow.width >= 250 && narrow.stacked && narrow.contained,
			'narrow native setting labels must remain readable above their controls',
		);
		await shot('quick-create-settings-ru-light-narrow');
		await key('Escape', 27);
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
		await shot('quick-create-board-ru-light-narrow');
		assert.equal((await h.ledger()).slice(offset).length, 0);
		assert.deepEqual(await h.readSettings(), originalSettings);
		await h.assertVaultUnchanged(folder + '/Existing.md', originalNote);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(second)},'',false);return null})()`,
		);
		await h.waitFor(
			`app.workspace.activeLeaf.view.file?.path===${JSON.stringify(second)}&&!!document.querySelector(${JSON.stringify(surface)})`,
		);
		assert.equal(await h.evaluate(`!!document.querySelector('.jira-kanban-settings-v2')`), false);
		assert.deepEqual(parse(await h.readVault(second)), saved);
		h.check(
			'RU light narrow creation and reopened board retain settings without auto-reopening setup, and create zero Jira requests or existing-note/plugin-settings writes',
			true,
		);
	} finally {
		await h.evaluate(`(()=>{
			const locale=${JSON.stringify(initial.locale)};
			if(locale===null)localStorage.removeItem('language');else localStorage.setItem('language',locale);
			document.body.classList.toggle('theme-dark',${initial.dark});
			document.body.classList.toggle('theme-light',${!initial.dark});
		})()`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: initial.width,
			height: initial.height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.reload(`${plugin}?.kanbanAvailability.available===true&&app.workspace.layoutReady`);
	}
}
