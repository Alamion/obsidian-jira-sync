import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { dragEditor } from './editor-drag.mjs';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const dataset = manifest.datasets['v2-mixed'],
		legacy = JSON.parse(parse(await h.readVault(dataset.base)).views[0].jiraKanban);
	const a = 'V2 inherited appearance.base',
		b = 'V2 independent appearance.base';
	const config = {
		schemaVersion: 2,
		viewId: 'global-inherited',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': [{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false }],
		},
		unlistedPolicy: 'column',
		presentation: {},
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const independent = {
		...structuredClone(config),
		viewId: 'global-independent',
		presentation: {
			columnWidth: 360,
			cardLayout: {
				titleProperty: 'note.summary',
				blocks: [{ id: 'own-status', property: 'note.status', kind: 'text', showLabel: true, empty: 'omit' }],
			},
		},
	};
	const base = (value) => ({
		filters: { and: ['file.inFolder("v2-mixed-cards")'] },
		views: [
			{
				type: 'jira-kanban',
				name: value.viewId,
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'status'],
				jiraKanban: JSON.stringify(value),
			},
		],
	});
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(a)},${JSON.stringify(stringify(base(config)))});await app.vault.create(${JSON.stringify(b)},${JSON.stringify(stringify(base(independent)))});await app.workspace.openLinkText(${JSON.stringify(a)},'',false);return null;})()`,
	);
	const active = '.workspace-leaf.mod-active .jira-kanban-v2',
		one = '.jira-kanban-v2[data-defaults-board="inherited"]',
		two = '.jira-kanban-v2[data-defaults-board="independent"]',
		global = '.jira-kanban-global-settings';
	await h.waitSourceCount(active, 429);
	await h.evaluate(`document.querySelector(${JSON.stringify(active)}).dataset.defaultsBoard='inherited'`);
	await h.evaluate(`(async()=>{await app.workspace.openLinkText(${JSON.stringify(b)},'','split');return null;})()`);
	await h.waitSourceCount(active, 429);
	await h.evaluate(`document.querySelector(${JSON.stringify(active)}).dataset.defaultsBoard='independent'`);
	// The host may expose file rows before its initial frontmatter index is ready.
	// Start layout assertions only once the fixture's configured property is rendered.
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(two + ' [data-block-id="own-status"]')}).length>0`,
		30000,
	);
	const width = async (selector) =>
		h.evaluate(
			`document.querySelector(${JSON.stringify(selector + ' [data-column-id="inbox"]')}).getBoundingClientRect().width`,
		);
	assert.equal(await width(one), 280);
	assert.equal(await width(two), 360);
	const settings = await h.readSettings(),
		aBytes = await h.readVault(a),
		bBytes = await h.readVault(b),
		ledger = (await h.ledger()).length;
	const notes = dataset.paths.slice(0, 5),
		noteBytes = await Promise.all(notes.map((path) => h.readVault(path)));
	let sectionOrderChecked = false;
	const openGlobal = async () => {
		await h.evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null;})()`);
		assert.equal(
			await h.evaluate(
				`(()=>{const section=document.querySelector('[data-section="kanban-defaults"]');
					const automation=section?.nextElementSibling;
					return automation?.dataset.section==='automation'&&
						section.parentElement.lastElementChild===automation;})()`,
			),
			true,
		);
		if (!sectionOrderChecked) {
			await h.evaluate(
				`(async()=>{const section=document.querySelector('[data-section="kanban-defaults"]');for(const sibling of section.parentElement.children){if(sibling===section||!sibling.classList.contains('jira-collapsible-section'))continue;const header=sibling.querySelector(':scope > .jira-collapsible-header');if(header?.getAttribute('aria-expanded')==='true')header.click();}await app.plugins.plugins['jira-sync'].saveSettings();section.scrollIntoView({block:'nearest',behavior:'instant'});return null;})()`,
			);
			await shot('global-defaults-section-order-dark');
			sectionOrderChecked = true;
		}
		if (
			!(await h.evaluate(
				`document.querySelector('[data-section="kanban-defaults"] > .jira-collapsible-header')?.getAttribute('aria-expanded')==='true'`,
			))
		)
			await h.click('[data-section="kanban-defaults"] > .jira-collapsible-header');
		await h.waitFor(`document.querySelector(${JSON.stringify(global)})`);
	};
	const expand = async (section, scope = global) =>
		h.click(scope + ' [data-section="' + section + '"] > .jira-collapsible-header');
	const setWidth = async (value, scope = global) =>
		h.evaluate(
			`(()=>{const input=document.querySelector(${JSON.stringify(scope + ' [data-presentation-width]')});input.value=${JSON.stringify(String(value))};input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
		);
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const assertLayoutActionGap = async () =>
		assert(
			await h.evaluate(`(()=>{
				const row=document.querySelector(${JSON.stringify(global + ' .jira-kanban-layout-actions')});
				return row.getBoundingClientRect().top-row.previousElementSibling.getBoundingClientRect().bottom>=15;
			})()`),
			'layout action panel has an external gap from the editor above',
		);
	const assertTitleRowGap = async (scope, screenshot) => {
		const gap = await h.evaluate(`(()=>{
			const editor=document.querySelector(${JSON.stringify(scope + ' .jira-kanban-layout-editor')});
			const title=editor.querySelector('.jira-kanban-layout-title-row');
			const row=editor.querySelector('.jira-kanban-layout-editor-row');
			row.scrollIntoView({block:'nearest'});
			return row.getBoundingClientRect().top-title.getBoundingClientRect().bottom;
		})()`);
		assert(gap >= 15, `Title to first editor row should have at least 15px of space, got ${gap}`);
		await shot(screenshot);
	};
	await openGlobal();
	await expand('presentation');
	await setWidth(320);
	await h.waitFor(`app.plugins.plugins['jira-sync'].settings.kanbanDefaults.presentation.columnWidth===320`);
	await expand('card-layout');
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(global + ' [data-action="layout-new-property"]')});input.value='note.summary';input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click(global + ' [data-action="add-layout-field"]');
	await assertTitleRowGap(global, 'card-layout-title-gap-global-dark');
	await expand('creation');
	const inheritedTemplate = await h.evaluate(`app.plugins.plugins['jira-sync'].settings.global.templatePath`);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(global + ' [data-creation-setting="templatePath"]')}).value`,
		),
		inheritedTemplate,
	);
	await h.evaluate(`(()=>{
		const input=document.querySelector(${JSON.stringify(global + ' [data-creation-setting="folder"]')});
		input.value='v2-mixed-cards';input.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
	await h.waitFor(`app.plugins.plugins['jira-sync'].settings.kanbanDefaults.creation.folder==='v2-mixed-cards'`);
	assert.equal(
		(await h.readSettings()).kanbanDefaults.presentation.cardLayout,
		settings.kanbanDefaults?.presentation?.cardLayout,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(global + ' [data-action="apply-global-layout"]')}).closest('[data-section]').dataset.section`,
		),
		'card-layout',
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(global + ' [data-action="apply-global-defaults"]')})`,
		),
		null,
	);
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(global + ' [data-action="layout-new-property"]')});input.value='note.status';input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click(global + ' [data-action="add-layout-field"]');
	await dragEditor(
		h,
		global + ' [data-layout-handle="field-2"]',
		global + ' [data-layout-cell="field-1"]',
		async () => {
			assert.equal(
				await h.evaluate(
					`!!document.querySelector(${JSON.stringify(global + ' .jira-kanban-editor-placeholder')})`,
				),
				true,
			);
		},
	);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(global + ' [data-row-sort]')}).length`),
		1,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(global + ' .jira-kanban-layout-preview .jira-kanban-card')}).inert`,
		),
		true,
	);
	assert.equal((await h.readSettings()).kanbanDefaults.presentation.columnWidth, 320);
	assert.deepEqual(
		(await h.readSettings()).kanbanDefaults.presentation.cardLayout,
		settings.kanbanDefaults?.presentation?.cardLayout,
	);
	await h.assertVaultUnchanged(a, aBytes);
	await h.assertVaultUnchanged(b, bBytes);
	await shot('global-defaults-layout-dark');
	await assertLayoutActionGap();
	await h.click(global + ' [data-action="discard-global-layout"]');
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(global + ' [data-presentation-width]')}).value`),
		'320',
	);
	h.check(
		'global appearance autosaves while card layout remains an isolated draft; discarding the layout retains the autosaved width and leaves both Base files unchanged',
		true,
	);
	await setWidth(320);
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(global + ' [data-action="layout-new-property"]')});input.value='note.summary';input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
	);
	await h.click(global + ' [data-action="add-layout-field"]');
	await h.click(global + ' [data-action="apply-global-layout"]');
	await h.waitFor(`document.querySelector('.notice-container')?.textContent.includes('Default card layout saved')`);
	assert.equal((await h.readSettings()).kanbanDefaults.creation.folder, 'v2-mixed-cards');
	assert(
		!(await h.evaluate(
			`document.querySelector(${JSON.stringify(global)}).textContent.includes('Default card layout saved')`,
		)),
	);
	await h.evaluate(`app.setting.close()`);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(one + ' [data-column-id="inbox"]')}).getBoundingClientRect().width===320`,
	);
	assert.equal(await width(two), 360);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(one + ' .jira-kanban-card:first-child [data-block-id="field-1"]')}).length>0`,
		),
		true,
		'inherited board renders the newly applied summary block',
	);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(two + ' [data-block-id="own-status"]')}).length>0`,
		),
		true,
		'independent board retains its own status block',
	);
	await h.assertVaultUnchanged(a, aBytes);
	await h.assertVaultUnchanged(b, bBytes);
	h.check(
		'Apply updates inherited width/layout in an already-open view, preserves independent view overrides and never materializes globals into base files',
		true,
	);
	const boardSettings = async () => {
		await h.click(active + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const el=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!el)return false;el.dataset.globalLocalSettings='true';return true;})()`,
		);
		await h.click('[data-global-local-settings="true"]');
	};
	await boardSettings();
	const modal = '.jira-kanban-settings-v2';
	await expand('presentation', modal);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(modal + ' [data-presentation="columnWidth"]')}).textContent.includes('This view')`,
		),
		true,
	);
	await h.click(modal + ' [data-presentation-reset="columnWidth"]');
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(modal + ' [data-presentation-width]')}).value`),
		'320',
	);
	await expand('card-layout', modal);
	await assertTitleRowGap(modal, 'card-layout-title-gap-board-dark');
	await h.evaluate(
		`(()=>{const button=[...document.querySelectorAll(${JSON.stringify(modal + ' .jira-kanban-layout-editor button')})].find(el=>el.textContent.trim()==='Reset to inherited layout');button.click();return null;})()`,
	);
	await h.click('[data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(two + ' [data-column-id="inbox"]')}).getBoundingClientRect().width===320`,
	);
	const saved = JSON.parse(parse(await h.readVault(b)).views[0].jiraKanban);
	assert.equal(saved.presentation.columnWidth, undefined);
	assert.equal(saved.presentation.cardLayout, undefined);
	assert.deepEqual(saved.jira, independent.jira);
	assert.deepEqual(saved.columnsByProperty, independent.columnsByProperty);
	h.check(
		'local reset removes only sparse width/whole-layout overrides, restores current global values and leaves columns/Jira authorization untouched',
		true,
	);
	await openGlobal();
	await expand('presentation');
	await setWidth(159);
	assert.equal((await h.readSettings()).kanbanDefaults.presentation.columnWidth, 320);
	await setWidth(335);
	await h.waitFor(`app.plugins.plugins['jira-sync'].settings.kanbanDefaults.presentation.columnWidth===335`);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await shot('global-defaults-narrow-light');
	const bounds = await h.evaluate(
		`(()=>{const root=document.querySelector(${JSON.stringify(global)});return {width:root.clientWidth,scroll:root.scrollWidth};})()`,
	);
	assert(bounds.scroll <= bounds.width + 2, JSON.stringify(bounds));
	await expand('card-layout');
	await assertTitleRowGap(global, 'card-layout-title-gap-global-narrow-light');
	await h.evaluate(`(async()=>{
		const p=app.plugins.plugins['jira-sync'],next=structuredClone(p.settings.kanbanDefaults);
		next.presentation.cardLayout={...next.presentation.cardLayout,titleProperty:'file.name'};
		await p.kanbanDefaultsStore.save(p.kanbanDefaultsStore.capture(),next);
		return null;
	})()`);
	await h.click(global + ' [data-action="apply-global-layout"]');
	await h.waitFor(`document.querySelector('.notice-container')?.textContent.includes('The settings changed')`);
	assert.equal((await h.readSettings()).kanbanDefaults.presentation.cardLayout.titleProperty, 'file.name');
	h.check(
		'layout Apply rejects an external layout change without overwriting it; unrelated autosaved keys remain independent',
		true,
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(
		`(()=>{const plugin=app.plugins.plugins['jira-sync'];globalThis.__globalDefaultsIO={save:plugin.saveData,load:plugin.loadData,writes:0};plugin.saveData=async function(data){globalThis.__globalDefaultsIO.writes++;await globalThis.__globalDefaultsIO.save.call(this,data);throw new Error('fixture lost acknowledgement');};plugin.loadData=async()=>{throw new Error('fixture read unavailable');};return null;})()`,
	);
	await setWidth(340);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(global)}).textContent.includes('Saving could not be verified')`,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(global + ' .jira-kanban-defaults-controls')}).disabled`,
		),
		true,
	);
	assert.equal(
		await h.evaluate(
			`(async()=>{try{await app.plugins.plugins['jira-sync'].saveSettings();return false;}catch(error){return error.message==='defaults-save-unconfirmed';}})()`,
		),
		true,
	);
	assert.equal(await h.evaluate(`globalThis.__globalDefaultsIO.writes`), 1);
	await h.bounds(global + ' [data-action="refresh-global-defaults"]');
	await shot('global-defaults-unconfirmed-recovery');
	await h.evaluate(
		`(()=>{const plugin=app.plugins.plugins['jira-sync'];plugin.saveData=globalThis.__globalDefaultsIO.save;plugin.loadData=globalThis.__globalDefaultsIO.load;return null;})()`,
	);
	await h.click(global + ' [data-action="refresh-global-defaults"]');
	await h.waitFor(`!app.plugins.plugins['jira-sync'].kanbanDefaultsStore.unconfirmed`);
	assert.equal(await h.evaluate(`globalThis.__globalDefaultsIO.writes`), 1);
	await h.evaluate(`delete globalThis.__globalDefaultsIO`);
	h.check(
		'lost save acknowledgement and failed read retain a settings-write barrier; Refresh verifies the actual native persisted value without replay or rollback',
		true,
	);
	await h.evaluate(`app.setting.close()`);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(
		`document.querySelector(${JSON.stringify(active + ' [data-column-id="inbox"]')})?.getBoundingClientRect().width===340`,
		30000,
	);
	assert.equal((await h.readSettings()).kanbanDefaults.presentation.columnWidth, 340);
	assert.equal((await h.readSettings()).kanbanDefaults.presentation.cardLayout.titleProperty, 'file.name');
	const after = await h.readSettings();
	for (const key of [
		'connections',
		'pendingKanbanSync',
		'outdatedKanbanStatus',
		'localStageProperties',
		'kanbanViewBackups',
	])
		assert.deepEqual(after[key], settings[key]);
	for (let index = 0; index < notes.length; index++) await h.assertVaultUnchanged(notes[index], noteBytes[index]);
	assert.equal((await h.ledger()).length, ledger);
	h.check(
		'width validation, light/narrow global controls, a second inherited update and physical restart preserve note bytes, credentials and durable stores with zero Jira requests',
		true,
	);
	await h.evaluate(
		`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`,
	);
	await openGlobal();
	await expand('creation');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.bounds(global + ' [data-creation-setting="templatePath"]');
	await h.evaluate(
		`document.querySelector(${JSON.stringify(global + ' [data-creation-setting="templatePath"]')}).closest('.setting-item').scrollIntoView({block:'center'})`,
	);
	assert(
		await h.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(global + ' .jira-kanban-creation-setting')})).every(row=>{
		const info=row.querySelector('.setting-item-info');
		return [...info.children].every(el=>getComputedStyle(el).whiteSpace==='normal'&&el.scrollWidth<=info.clientWidth+2);
	})`),
	);
	assert(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(global)}).textContent.includes('Наследуется из основных настроек плагина')`,
		),
	);
	await shot('global-creation-ru-light-760');
	await expand('card-layout');
	await h.bounds(global + ' [data-action="apply-global-layout"]');
	assert(
		await h.evaluate(`(()=>{
		const row=document.querySelector(${JSON.stringify(global + ' .jira-kanban-layout-title-row')});
		const name=row.querySelector('.setting-item-name'),info=row.querySelector('.setting-item-info');
		return getComputedStyle(name).whiteSpace==='normal'&&name.scrollWidth<=info.clientWidth+2;
	})()`),
	);
	await shot('global-layout-ru-light-760');
	await assertLayoutActionGap();
	assert(
		await h.evaluate(
			`(()=>{const root=document.querySelector(${JSON.stringify(global)});return root.scrollWidth<=root.clientWidth+2})()`,
		),
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.bounds(global + ' [data-creation-setting="templatePath"]');
	await shot('global-creation-ru-light-normal');
	await h.evaluate(
		`app.setting.close();localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	h.check(
		'RU light normal/narrow global creation inheritance and layout-only actions fit the native settings pane without overflow',
		true,
	);
	await h.evaluate(
		`(async()=>{const plugin=app.plugins.plugins['jira-sync'];const result=await plugin.kanbanDefaultsStore.save(plugin.kanbanDefaultsStore.capture(),${JSON.stringify(settings.kanbanDefaults)});if(result.kind!=='confirmed')throw new Error('fixture cleanup not confirmed');return null;})()`,
	);
	await h.evaluate(
		`(()=>{const leaves=[];app.workspace.iterateAllLeaves(leaf=>{if(leaf.view.file?.path===${JSON.stringify(a)})leaves.push(leaf);});leaves.forEach(leaf=>leaf.detach());return null;})()`,
	);
}
