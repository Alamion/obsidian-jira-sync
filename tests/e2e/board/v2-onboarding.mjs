import assert from 'node:assert/strict';
import { stringify, parse } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// No jiraKanban config, policy, status binding, issue binding, or template is seeded.
export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	const view = 'app.workspace.activeLeaf.view.controller.view';
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	const folder = 'Onboarding cards',
		path = 'Onboarding.base';
	await h.waitFor(`!!${plugin}?.kanbanRuntime`, 30000);
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null;})()`);
	const original = await h.evaluate(`JSON.parse(JSON.stringify(${plugin}.settings))`);
	const connection = original.connections[0];
	const input = async (selector, value, event = 'input') =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});
		if(!el)throw new Error('Missing onboarding control '+${JSON.stringify(selector)});
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));
		return null;})()`);
	const clickText = async (root, text) => {
		await h.waitFor(`(()=>{
			const el=[...document.querySelectorAll(${JSON.stringify(root)})].find(el=>el.textContent.trim()===${JSON.stringify(text)});
			if(!el)return false;el.dataset.onboardingAction='';return true;})()`);
		await h.click('[data-onboarding-action]');
		await h.evaluate(
			`document.querySelector('[data-onboarding-action]')?.removeAttribute('data-onboarding-action')`,
		);
	};
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	try {
		// Isolated profile only: erase the prepared account fields, then enter them through settings.
		await h.evaluate(`(async()=>{
			const p=${plugin},c=p.settings.connections[0];
			p.settings.connections=[{...c,jiraUrl:'',apiToken:'',email:'',username:'',password:'',authMethod:'bearer',apiVersion:'2'}];
			p.settings.currentConnectionIndex=0;
			p.settings.collapsedSections.connection=false;
			p.settings.global.issuesFolder=${JSON.stringify(folder)};
			delete p.settings.kanbanDefaults;await p.saveSettings();
			app.setting.open();app.setting.openTabById('jira-sync');return null;
		})()`);
		await h.waitFor(`!!document.querySelector('.connection-fields-container')`);
		const fields = '.connection-fields-container';
		// Controls are native Setting rows; derive selectors from their existing ordered owner.
		await input(fields + ' .setting-item:nth-child(2) input', connection.jiraUrl);
		await input(fields + ' .setting-item:nth-child(3) select', connection.apiVersion, 'change');
		await input(fields + ' .setting-item:nth-child(4) select', connection.authMethod, 'change');
		await input(fields + ' .setting-item:nth-child(5) input', connection.apiToken);
		if (connection.authMethod === 'basic')
			await input(fields + ' .setting-item:nth-child(7) input', connection.email);
		await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;app.setting.close();return null;})()`);
		await h.waitFor(`(async()=>{try{
			const saved=JSON.parse(await app.vault.adapter.read('.obsidian/plugins/jira-sync/data.json'));
			return saved.connections[0].jiraUrl===${JSON.stringify(connection.jiraUrl)};
		}catch{return false;}})()`);
		h.check(
			'blank isolated Jira account is configured through native plugin settings, without prepared Kanban defaults',
			true,
		);
		await h.evaluate(`(async()=>{
			await app.vault.create(${JSON.stringify(path)},${JSON.stringify(
				stringify({
					filters: { and: [`file.inFolder("${folder}")`] },
					views: [{ type: 'table', name: 'My cards', groupBy: { property: 'status', direction: 'ASC' } }],
				}),
			)});
			await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`);
		await h.waitFor(
			`app.workspace.activeLeaf.view.file?.path===${JSON.stringify(path)}&&!!document.querySelector('.workspace-leaf.mod-active .bases-toolbar-views-menu')`,
		);
		await h.click('.workspace-leaf.mod-active .bases-toolbar-views-menu .text-icon-button');
		await h.click(
			'.menu.bases-toolbar-views-menu .bases-toolbar-menu-item.mod-active .bases-toolbar-menu-item-icon',
		);
		await h.click('.menu.bases-toolbar-views-menu .view-config-menu .combobox-button');
		await clickText('.combobox .suggestion-title', 'Jira Kanban');
		await h.click('.menu.bases-toolbar-views-menu .close-icon');
		await h.waitFor(`!!document.querySelector(${JSON.stringify(surface)})&&!!${view}.v2.saveHost.readOrigin()`);
		assert.equal(parse(await h.readVault(path)).views[0].jiraKanban, undefined);
		await h.click(surface + ' [data-action="board-menu"]');
		await clickText('.menu-item', 'Board settings');
		await input('select[aria-label="Workflow mode"]', 'jira', 'change');
		await h.click('[data-section="columns"] > .jira-collapsible-header');
		for (const [index, value] of ['To Do', 'Done'].entries()) {
			await h.click('[data-action="add-column"]');
			const column = `.jira-kanban-column-editor-v2 [data-column-id="column-${index + 1}"]`;
			await input(column + ' input[aria-label="Column name"]', value);
			await input(column + ' input[aria-label="New value"]', value);
			await clickText(column + ' button', 'Add value');
		}
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')&&!!${view}.v2.saveHost.readOrigin()`);
		const saved = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
		assert.deepEqual(saved.jira.connectionBindings, []);
		assert.deepEqual(saved.jira.creationInitialStatuses ?? [], []);
		h.check(
			'native Table → Kanban and one settings Apply creates an empty board without editing plugin JSON, policies or issue bindings',
			true,
		);
		assert.equal(await h.evaluate(`app.vault.getFolderByPath(${JSON.stringify(folder)})`), null);
		await h.click(surface + ' [data-column-id="column-1"] [data-action="add-card"]');
		await input('[data-creation-name]', 'My local card');
		assert.equal(await h.evaluate(`document.querySelector('[data-creation-mode]').value`), 'local');
		assert.equal(
			await h.evaluate(`[...document.querySelectorAll('.jira-kanban-create-modal input')]
				.filter(input=>input.getBoundingClientRect().width>0).length`),
			1,
			'local mode exposes exactly one input; retained hidden import controls are not another visible form',
		);
		await h.click('[data-action="create-local-card"]');
		await h.waitFor(`!!app.vault.getFileByPath(${JSON.stringify(folder + '/My local card.md')})`);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		const ordinary = folder + '/My local card.md';
		const bytes = await h.readVault(ordinary);
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(surface + ` .jira-kanban-card[data-path="${ordinary}"]`)})`,
		);
		const offset = (await h.ledger()).length;
		await h.gesture(
			surface + ` .jira-kanban-card[data-path="${ordinary}"]`,
			surface + ' [data-column-id="column-2"] .jira-kanban-column-body',
			{ bodyDrag: true, holdMs: 0, steps: 3 },
		);
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(surface + ` [data-column-id="column-2"] .jira-kanban-card[data-path="${ordinary}"]`)})`,
		);
		await h.assertVaultUnchanged(ordinary, bytes);
		assert.equal((await h.ledger()).length, offset);
		h.check(
			'first ordinary card needs only a name, inherits Issues folder and creates it when absent, then moves without note/Jira writes',
			true,
		);
		await h.waitFor(`!${view}.v2.placementQueue.active&&!!${view}.v2.saveHost.readOrigin()`);
		const ordinarySelector = surface + ` .jira-kanban-card[data-path="${ordinary}"]`;
		const column = (id) => surface + ` [data-column-id="${id}"]`;
		for (const [id, suffix, edge] of [
			['column-1', ' > header'],
			['column-2', ' .jira-kanban-add-card'],
			['column-1', '', 'below'],
			['column-2', '', 'left'],
			['column-1', '', 'right'],
		]) {
			await h.gesture(ordinarySelector, column(id) + suffix, {
				bodyDrag: true,
				holdMs: 0,
				steps: 6,
				targetEdge: edge,
				beforeRelease: async () => {
					assert(
						await h.evaluate(
							`document.querySelector(${JSON.stringify(column(id))}).classList.contains('is-drag-target')`,
						),
					);
					await shot('v2-drop-' + (edge ?? (suffix.includes('header') ? 'header' : 'footer')) + '-en-dark');
				},
			});
			await h.waitFor(
				`!!document.querySelector(${JSON.stringify(column(id) + ` .jira-kanban-card[data-path="${ordinary}"]`)})`,
			);
			await h.waitFor(`!${view}.v2.placementQueue.active&&!!${view}.v2.saveHost.readOrigin()`);
			assert.equal(
				await h.evaluate(`document.querySelectorAll('.is-drag-target').length`),
				0,
				`${id}:${suffix}:${edge} after release`,
			);
		}
		for (const [destination, edge] of [
			[column('column-2'), 'gap'],
			[surface + ' input[type="search"]', undefined],
		]) {
			await h.gesture(ordinarySelector, destination, {
				bodyDrag: true,
				holdMs: 0,
				steps: 6,
				targetEdge: edge,
				beforeRelease: async () =>
					assert.equal(
						await h.evaluate(`document.querySelectorAll('.is-drag-target').length`),
						0,
						`outside target: ${destination}:${edge}`,
					),
			});
			assert(
				await h.evaluate(
					`!!document.querySelector(${JSON.stringify(column('column-1') + ` .jira-kanban-card[data-path="${ordinary}"]`)})`,
				),
			);
		}
		await h.assertVaultUnchanged(ordinary, bytes);
		assert.equal((await h.ledger()).length, offset);
		await h.click(column('column-2') + ' [data-action="toggle-column"]');
		await h.waitFor(
			`document.querySelector(${JSON.stringify(column('column-2'))}).classList.contains('is-collapsed')&&!!${view}.v2.saveHost.readOrigin()&&!${view}.v2.collapseSaving`,
		);
		await h.gesture(ordinarySelector, column('column-2') + ' > header', {
			bodyDrag: true,
			holdMs: 0,
			steps: 6,
			beforeRelease: async () =>
				assert(
					await h.evaluate(
						`document.querySelector(${JSON.stringify(column('column-2'))}).classList.contains('is-drag-target')`,
					),
				),
		});
		await h.waitFor(
			`${view}.v2.model.columns.find(column=>column.id==='column-2').cardIds.includes(${JSON.stringify(ordinary)})&&!${view}.v2.placementQueue.active`,
		);
		assert(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(column('column-2'))}).classList.contains('is-collapsed')`,
			),
		);
		await h.assertVaultUnchanged(ordinary, bytes);
		assert.equal((await h.ledger()).length, offset);
		await h.click(column('column-2') + ' [data-action="toggle-column"]');
		await h.waitFor(
			`!document.querySelector(${JSON.stringify(column('column-2'))}).classList.contains('is-collapsed')&&!!${view}.v2.saveHost.readOrigin()&&!${view}.v2.collapseSaving`,
		);
		h.check(
			'physical header/footer/short-column lane drops share hover and dispatch targets; gaps, collapsed columns and outside-board releases cancel without note/Jira writes',
			true,
		);
		await h.click(surface + ' [data-column-id="column-2"] [data-action="add-card"]');
		await h.evaluate(
			`(()=>{const el=document.querySelector('[data-creation-mode]');el.value='jira-create';el.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
		await input('[data-create-connection]', connection.connectionId, 'change');
		await h.waitFor(`!!document.querySelector('[data-create-project] option[value="100"]')`);
		await input('[data-create-project]', '100', 'change');
		await h.waitFor(`!!document.querySelector('[data-create-issue-type] option[value="200"]')`);
		await input('[data-create-issue-type]', '200', 'change');
		await h.waitFor(`!!document.querySelector('[data-action="create-jira-card"]')`);
		await input('[data-create-field="summary"] input', 'My first Jira task');
		await shot('v2-onboarding-first-jira-en-dark');
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(folder + '/My first Jira task.md')})&&${plugin}.kanbanRuntime.creations.read().length===0`,
			30000,
		);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		const created = folder + '/My first Jira task.md';
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(surface + ` [data-column-id="column-1"] .jira-kanban-card[data-path="${created}"]`)})`,
		);
		const writes = (await h.ledger()).slice(offset).filter((row) => row.method === 'POST');
		assert((await h.ledger()).slice(offset).some((row) => row.path.endsWith('/workflow/search')));
		assert.equal(writes.length, 1);
		assert(writes[0].path.endsWith('/issue'));
		assert(!writes[0].fields.includes('status'));
		await shot('v2-onboarding-first-cards-en-dark');
		h.check(
			'first Jira card needs no manual initial status or bindings; one POST and canonical readback place it in actual To Do despite creation from Done',
			true,
		);
		const afterCreate = (await h.ledger()).length,
			jiraBytes = await h.readVault(created);
		await h.gesture(ordinarySelector, column('column-2') + ' > header', { bodyDrag: true, holdMs: 0, steps: 3 });
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(column('column-2') + ` .jira-kanban-card[data-path="${ordinary}"]`)})&&!${view}.v2.placementQueue.active&&!!${view}.v2.saveHost.readOrigin()`,
		);
		await h.gesture(ordinarySelector, surface + ` .jira-kanban-card[data-path="${created}"] .jira-kanban-summary`, {
			bodyDrag: true,
			holdMs: 0,
			steps: 3,
			beforeRelease: async () =>
				assert(
					await h.evaluate(
						`document.querySelector(${JSON.stringify(column('column-1'))}).classList.contains('is-drag-target')`,
					),
				),
		});
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(column('column-1') + ` .jira-kanban-card[data-path="${ordinary}"]`)})&&!${view}.v2.placementQueue.active`,
		);
		await h.assertVaultUnchanged(ordinary, bytes);
		await h.assertVaultUnchanged(created, jiraBytes);
		assert.equal((await h.ledger()).length, afterCreate);
		h.check(
			'dropping an ordinary card onto another column’s Jira title targets the column, never opens/edits the target note or sends a request',
			true,
		);
	} finally {
		await h.evaluate(`(()=>{
			document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)')?.click();
			app.setting.close();localStorage.setItem('language','en');
			return null;})()`);
	}
}
