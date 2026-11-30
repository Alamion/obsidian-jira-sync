import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse, stringify } from 'yaml';

export async function run(h) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	const runtime = `${plugin}.kanbanRuntime`;
	const view = 'app.workspace.activeLeaf.view.controller.view';
	const initial = await h.readSettings();
	const template = await readFile(
		new URL('../../fixtures/kanban/main-creation-template.md', import.meta.url),
		'utf8',
	);
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	await h.evaluate(`(async()=>{
		await app.vault.create('Review main template.md',${JSON.stringify(template)});
		await ${plugin}.saveSettings(()=>({global:{...${plugin}.settings.global,templatePath:'Review main template.md'}}));
		return null;
	})()`);
	const input = (selector, value) =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
	const select = (selector, value) =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event('change',{bubbles:true}));return null;
	})()`);
	const paths = [];
	for (const [account, index] of [
		['Server', 1],
		['Cloud', 0],
	]) {
		const folder = `Review Cards/${account}`,
			basePath = `Review ${account}.base`;
		const config = {
			schemaVersion: 2,
			viewId: `review-${account}`,
			mode: 'jira',
			columnsByProperty: {
				'note.status': [
					{ id: 'todo', label: 'To Do', representedValues: ['To Do'], collapsed: false },
					{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
				],
			},
			unlistedPolicy: 'column',
			presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
			columnPresentation: {},
			cardPlacement: {},
			filters: legacy.filters,
			creation: { folder },
			jira: {
				fields: legacy.fields,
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
					name: `Review ${account}`,
					groupBy: { property: 'status', direction: 'ASC' },
					order: ['summary', 'status'],
					jiraKanban: JSON.stringify(config),
				},
			],
		};
		await h.evaluate(`(async()=>{
			await app.vault.create(${JSON.stringify(basePath)},${JSON.stringify(stringify(base))});
			await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);return null;
		})()`);
		const add = '.workspace-leaf.mod-active .jira-kanban-v2 [data-column-id="done"] [data-action="add-card"]';
		await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
		const beforeLocal = (await h.ledger()).length;
		await h.click(add);
		await h.waitFor(`!!document.querySelector('[data-creation-name]')`);
		await input('[data-creation-name]', `${account} ordinary`);
		await h.click('[data-action="create-local-card"]');
		const localPath = `${folder}/${account} ordinary.md`;
		await h.waitFor(`!!app.vault.getFileByPath(${JSON.stringify(localPath)})`);
		assert.equal((await h.ledger()).length, beforeLocal);
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		await h.waitFor(`!!${view}.v2.saveHost.readOrigin()&&!${view}.v2.placementQueue.active`);
		await h.click(add);
		await h.click('[data-action="open-jira-creation"]');
		await select('[data-create-connection]', initial.connections[index].connectionId);
		await h.waitFor(`!!document.querySelector('[data-create-project] option[value="100"]')`);
		await select('[data-create-project]', '100');
		await h.waitFor(`!!document.querySelector('[data-create-issue-type] option[value="200"]')`);
		await select('[data-create-issue-type]', '200');
		await h.waitFor(`!!document.querySelector('[data-create-field="summary"] input')`);
		const summary = `${account} release 1.2`;
		await input('[data-create-field="summary"] input', summary);
		const beforeJira = (await h.ledger()).filter((r) => r.method === 'POST').length;
		await input('[data-jira-create-name]', 'invalid.txt');
		await h.click('[data-action="create-jira-card"]');
		await h.waitFor(
			`document.querySelector('.notice-container')?.textContent.includes('valid Markdown note name')`,
		);
		assert.equal((await h.ledger()).filter((r) => r.method === 'POST').length, beforeJira);
		assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
		assert(await h.evaluate(`!document.querySelector('[data-create-field="summary"] input').matches(':disabled')`));
		await input('[data-jira-create-name]', '');
		await h.click('[data-action="create-jira-card"]');
		const jiraPath = `${folder}/${summary}.md`;
		await h.waitFor(
			`!!app.vault.getFileByPath(${JSON.stringify(jiraPath)})&&${runtime}.creations.read().length===0`,
			30000,
		);
		assert.equal((await h.ledger()).filter((r) => r.method === 'POST').length, beforeJira + 1);
		const updated = JSON.parse(parse(await h.readVault(basePath)).views[0].jiraKanban);
		assert.equal(updated.creation.folder, folder);
		assert.equal(updated.creation.templatePath, undefined);
		assert(
			updated.jira.connectionBindings.some(
				(binding) =>
					binding.path === jiraPath && binding.connectionId === initial.connections[index].connectionId,
			),
		);
		assert(!updated.jira.connectionBindings.some((binding) => binding.path === localPath));
		assert((await h.readVault(jiraPath)).includes('jira-sync-section-comments'));
		assert(!(await h.readVault(jiraPath)).includes('timekeep'));
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		paths.push(localPath, jiraPath);
		h.check(
			`${account} folder-based review Base rejects an invalid name without POST, then creates a Jira card from a dotted Summary and the inherited template`,
			true,
		);
	}
	await h.saveLayout();
	await h.restart();
	for (const notePath of paths) assert(await h.evaluate(`!!app.vault.getFileByPath(${JSON.stringify(notePath)})`));
	assert.equal(await h.evaluate(`${runtime}.creations.read().length`), 0);
	await h.evaluate(`(async()=>{
		await ${plugin}.saveSettings(()=>({global:{...${plugin}.settings.global,templatePath:${JSON.stringify(initial.global.templatePath)}}}));
		return null;
	})()`);
	h.check('both account creation paths survive a physical host restart with no unresolved creation journal', true);
}
