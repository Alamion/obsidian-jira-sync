import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest }) {
	const path = 'Native V2 acceptance.base',
		fixture = parse(await h.readVault(manifest.datasets['v2-mixed'].base));
	fixture.filters = { and: ['file.inFolder("v2-mixed-cards")'] };
	fixture.formulas = { caption: '"Formula: " + file.name' };
	fixture.views = [
		{
			type: 'table',
			name: 'Native V2 acceptance',
			groupBy: { property: 'status', direction: 'ASC' },
			order: ['summary', 'stage', 'formula.caption'],
			sort: [{ property: 'file.name', direction: 'ASC' }],
		},
	];
	const offset = (await h.ledger()).length,
		notes = manifest.datasets['v2-mixed'].paths.slice(0, 5),
		before = await Promise.all(notes.map((note) => h.readVault(note)));
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(fixture))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	await h.waitFor(`document.querySelector('.workspace-leaf.mod-active .bases-table')`);
	await h.click('.workspace-leaf.mod-active .bases-toolbar-views-menu .text-icon-button');
	await h.click('.menu.bases-toolbar-views-menu .bases-toolbar-menu-item.mod-active .bases-toolbar-menu-item-icon');
	await h.click('.menu.bases-toolbar-views-menu .view-config-menu .combobox-button');
	await h.waitFor(
		`(()=>{const item=[...document.querySelectorAll('.combobox .suggestion-title')].find(el=>el.textContent.trim()==='Jira Kanban');if(!item)return false;item.dataset.v2Choice='true';return true;})()`,
	);
	await h.click('[data-v2-choice="true"]');
	await h.click('.menu.bases-toolbar-views-menu .close-icon');
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	await h.waitSourceCount(surface, 429, 0);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(surface + ' [data-column-id="__jira_unlisted"] .jira-kanban-count')}).textContent`,
		),
		'429',
	);
	assert.equal(parse(await h.readVault(path)).views[0].jiraKanban, undefined);
	h.check(
		'native selector retains all 429 source notes with bounded rendering, no wizard or automatic config save',
		true,
	);
	assert.equal(await h.evaluate(`Boolean(app.commands.commands['jira-sync:create-kanban-board'])`), false);
	h.check('the retired create-board wizard is absent from the command registry', true);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(surface + ' [data-action="move-to"]')}).length`),
		0,
	);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-readonly')}).length`),
		0,
	);
	h.check('ordinary notes have no mandatory Jira-key error or disabled Jira action clutter', true);
	const menu = async () => {
		await h.waitFor(`document.querySelector(${JSON.stringify(surface)}).dataset.configSaving!=='true'`);
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.v2Settings='true';return true;})()`,
		);
		await h.click('[data-v2-settings="true"]');
		await h.waitFor(`document.querySelector('.jira-kanban-settings-v2')`);
	};
	await h.waitFor(
		`(()=>{const v=app.workspace.activeLeaf.view.controller.view;return !!app.plugins.plugins['jira-sync'].kanbanRuntime.captureBoardOrigin(v.sourceView,v.config.get('jiraKanban'));})()`,
	);
	await menu();
	await h.evaluate(
		`(()=>{const select=document.querySelector('.jira-kanban-settings-v2 select[aria-label="Workflow mode"]');select.value='jira';select.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click('.jira-kanban-settings-v2 [data-action="cancel-board-settings"]');
	assert.equal(parse(await h.readVault(path)).views[0].jiraKanban, undefined);
	h.check('editing and cancelling a draft leaves saved view and notes unchanged', true);
	await menu();
	await h.evaluate(
		`(()=>{const select=document.querySelector('.jira-kanban-settings-v2 select[aria-label="Workflow mode"]');select.value='jira';select.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click('.jira-kanban-settings-v2 [data-section="columns"] > .jira-collapsible-header');
	await h.click('.jira-kanban-settings-v2 [data-action="add-column"]');
	await h.click('.jira-kanban-settings-v2 [data-action="add-column"]');
	await h.click('.jira-kanban-settings-v2 [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`, 15000);
	const saved = parse(await h.readVault(path)),
		config = JSON.parse(saved.views[0].jiraKanban);
	assert.equal(config.schemaVersion, 2);
	assert(config.viewId);
	assert.equal(config.mode, 'jira');
	assert.equal(config.columnsByProperty['note.status'].length, 2);
	assert.deepEqual(config.jira.connectionBindings, []);
	assert.deepEqual(saved.filters, fixture.filters);
	assert.deepEqual(saved.formulas, fixture.formulas);
	assert.deepEqual(saved.views[0].sort, fixture.views[0].sort);
	h.check(
		'explicit Apply persists V2 identity/columns without rewriting native source/formula/sort or inferring bindings',
		true,
	);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-column')}).length===4`);
	// Fallback columns are intentionally closed by default; expand explicitly
	// only after the user has applied configuration, then inspect rendered Values.
	await h.click(surface + ' [data-column-id="__jira_unlisted"] [data-action="toggle-column"]');
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length>=3`);
	const formulas = await h.evaluate(
		`Array.from(document.querySelectorAll(${JSON.stringify(surface + ' [data-property="formula.caption"]')})).slice(0,3).map(el=>el.textContent)`,
	);
	assert.equal(new Set(formulas).size, 3);
	assert(formulas.every((value) => value.includes('Formula:')));
	h.check('card formulas read current per-entry native Values', true);
	const firstColumn = surface + ' .jira-kanban-column[data-column-id="column-1"]';
	await h.click(firstColumn + ' [data-action="toggle-column"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(firstColumn)})?.classList.contains('is-collapsed')`);
	await h.waitFor(
		`JSON.parse(app.plugins.plugins['jira-sync'].kanbanRuntime.documents.get(${JSON.stringify(path)})?.value.views[0].jiraKanban ?? '{}').columnsByProperty?.['note.status']?.[0]?.collapsed === true`,
	);
	assert.equal(
		JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).columnsByProperty['note.status'][0].collapsed,
		true,
	);
	await h.click(firstColumn + ' [data-action="toggle-column"]');
	await h.waitFor(`!document.querySelector(${JSON.stringify(firstColumn)})?.classList.contains('is-collapsed')`);
	await h.waitFor(
		`JSON.parse(app.plugins.plugins['jira-sync'].kanbanRuntime.documents.get(${JSON.stringify(path)})?.value.views[0].jiraKanban ?? '{}').columnsByProperty?.['note.status']?.[0]?.collapsed === false`,
	);
	h.check(
		'board chevrons persist manual collapse with a full-size expand target',
		await h.evaluate(
			`(()=>{const el=document.querySelector(${JSON.stringify(firstColumn + ' [data-action="toggle-column"]')}),r=el.getBoundingClientRect(),s=getComputedStyle(el);return parseFloat(s.minWidth)>=44&&parseFloat(s.minHeight)>=44&&r.width>=43&&r.height>=43;})()`,
		),
	);
	const search = surface + ' input[type="search"]';
	await h.click(search);
	await h.client.send('Input.insertText', { text: 'card-001' });
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===1`);
	await h.evaluate(
		`(()=>{const search=document.querySelector(${JSON.stringify(search)});search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
	);
	await h.waitSourceCount(surface, 429, 0);
	h.check('search filters and clearing restores every note without saving transient collapse', true);
	const unlisted = surface + ' .jira-kanban-column[data-column-id="__jira_unlisted"] .jira-kanban-column-body';
	if (await h.evaluate(`document.querySelector(${JSON.stringify(unlisted)}).hidden`)) {
		await h.click(surface + ' [data-column-id="__jira_unlisted"] [data-action="toggle-column"]');
		await h.waitFor(`!document.querySelector(${JSON.stringify(unlisted)}).hidden`);
	}
	const scrollBefore = await h.evaluate(
		`Array.from(document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-column-body')})).map(el=>el.scrollTop)`,
	);
	const bounds = await h.bounds(unlisted);
	await h.client.send('Input.dispatchMouseEvent', {
		type: 'mouseWheel',
		x: bounds.x,
		y: bounds.y,
		deltaY: 600,
		deltaX: 0,
	});
	await h.waitFor(`document.querySelector(${JSON.stringify(unlisted)}).scrollTop>0`);
	const scrollAfter = await h.evaluate(
		`Array.from(document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-column-body')})).map(el=>el.scrollTop)`,
	);
	assert.equal(scrollAfter.filter((value, index) => value !== scrollBefore[index]).length, 1);
	h.check('actual wheel input scrolls one column independently', true);
	await menu();
	await h.click('[data-section="presentation"] > .jira-collapsible-header');
	await h.evaluate(
		`(()=>{const select=document.querySelector('.jira-kanban-settings-v2 select[aria-label="Unlisted notes"]');select.value='hidden';select.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click('.jira-kanban-settings-v2 [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
	await h.waitFor(
		`!document.querySelector(${JSON.stringify(surface + ' .jira-kanban-column[data-column-id="__jira_unlisted"]')})`,
	);
	assert(
		await h.evaluate(
			`!document.querySelector(${JSON.stringify(surface + ' [data-action="inspect-hidden"]')}).hidden`,
		),
	);
	await h.click(surface + ' [data-action="inspect-hidden"]');
	await h.waitFor(`document.querySelector('.jira-kanban-hidden-notes')`);
	assert(await h.evaluate(`document.querySelectorAll('.modal-content button').length>0`));
	await h.client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
	await h.client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
	h.check('hidden policy exposes a visible count and exact current-query note inspector', true);
	await menu();
	await h.click('[data-section="presentation"] > .jira-collapsible-header');
	await h.evaluate(
		`(()=>{const select=document.querySelector('.jira-kanban-settings-v2 select[aria-label="Unlisted notes"]');select.value='column';select.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click('.jira-kanban-settings-v2 [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
	await menu();
	await h.click('.jira-kanban-settings-v2 [data-section="jira-bindings"] > .jira-collapsible-header');
	const boundNote = notes[0];
	const selectBinding =
		'.jira-kanban-settings-v2 select[aria-label=' + JSON.stringify('Jira connection for ' + boundNote) + ']';
	await h.evaluate(
		`(()=>{const select=document.querySelector(${JSON.stringify(selectBinding)});select.value='fixture-a';select.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click(
		'.jira-kanban-settings-v2 [data-action="confirm-binding"][aria-label=' +
			JSON.stringify('Confirm Jira binding for ' + boundNote) +
			']',
	);
	await h.click('.jira-kanban-settings-v2 [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
	const boundConfig = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
	assert.equal(boundConfig.jira.connectionBindings.length, 1);
	assert.equal(boundConfig.jira.connectionBindings[0].path, boundNote);
	const renamed = 'v2-mixed-cards/renamed-v2-note.md';
	await h.evaluate(
		`(async()=>{await app.vault.rename(app.vault.getFileByPath(${JSON.stringify(boundNote)}),${JSON.stringify(renamed)});return null;})()`,
	);
	await h.waitFor(
		`JSON.parse(app.plugins.plugins['jira-sync'].kanbanRuntime.documents.get(${JSON.stringify(path)})?.value.views[0].jiraKanban ?? '{}').jira?.connectionBindings[0]?.path === ${JSON.stringify(renamed)}`,
	);
	await h.evaluate(
		`(async()=>{await app.vault.rename(app.vault.getFileByPath(${JSON.stringify(renamed)}),${JSON.stringify(boundNote)});return null;})()`,
	);
	await h.waitFor(
		`JSON.parse(app.plugins.plugins['jira-sync'].kanbanRuntime.documents.get(${JSON.stringify(path)})?.value.views[0].jiraKanban ?? '{}').jira?.connectionBindings[0]?.path === ${JSON.stringify(boundNote)}`,
	);
	h.check('reviewed binding is explicit and follows owned rename by the same note creation stamp', true);
	await h.saveLayout();
	await h.restart();
	await h.waitSourceCount(surface, 429);
	assert.equal(JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).viewId, config.viewId);
	h.check('physical restart restores the saved native V2 view and its independent configuration', true);
	assert.equal((await h.ledger()).slice(offset).length, 0);
	for (const [index, note] of notes.entries()) await h.assertVaultUnchanged(note, before[index]);
	h.check(
		'the full read-only/native/settings journey makes zero Jira requests and leaves note bytes unchanged',
		true,
	);
}
