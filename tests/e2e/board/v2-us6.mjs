import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const source = manifest.datasets['v2-mixed'],
		path = 'V2 column appearance.base',
		legacy = JSON.parse(parse(await h.readVault(source.base)).views[0].jiraKanban);
	const columns = ['Inbox', 'Doing', 'Review', 'Done', 'Parked'].map((value, index) => ({
		id: `appearance-${index}`,
		label: ['Inbox', 'В работе', 'На проверке', 'Готово', 'Later'][index],
		representedValues: [value],
		collapsed: false,
	}));
	const config = {
		schemaVersion: 2,
		viewId: 'column-appearance',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': columns,
			'note.status': [{ id: 'appearance-3', label: 'Review', representedValues: ['Status 1'], collapsed: false }],
		},
		unlistedPolicy: 'column',
		presentation: {
			columnWidth: 240,
			cardLayout: {
				titleProperty: 'note.summary',
				blocks: [{ id: 'status', property: 'note.status', kind: 'text', showLabel: true, empty: 'omit' }],
			},
		},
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
	const independent = { ...structuredClone(config), viewId: 'independent-appearance' };
	const base = {
		filters: { and: ['file.inFolder("v2-mixed-cards")'] },
		views: [config, independent].map((value, index) => ({
			type: 'jira-kanban',
			name: index ? 'Independent appearance' : 'Column appearance',
			groupBy: { property: 'stage', direction: 'ASC' },
			order: ['summary', 'stage', 'key'],
			sort: [{ property: 'file.name', direction: 'ASC' }],
			jiraKanban: JSON.stringify(value),
		})),
	};
	const ledger = (await h.ledger()).length,
		notes = source.paths.slice(0, 5),
		noteBytes = await Promise.all(notes.map((path) => h.readVault(path)));
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		column = surface + ' [data-column-id="appearance-3"]',
		editor = '.jira-kanban-column-editor-v2 [data-column-id="appearance-3"] .jira-kanban-column-appearance';
	await h.waitSourceCount(surface, 429);
	const sourceBefore = await h.readVault(path);
	const dimensions = await h.evaluate(
		`(()=>{const board=document.querySelector(${JSON.stringify(surface + ' .jira-kanban-board')});return {width:board.clientWidth,scroll:board.scrollWidth,strips:[...board.querySelectorAll('.is-collapsed')].map(el=>({id:el.dataset.columnId,width:el.getBoundingClientRect().width}))};})()`,
	);
	assert.equal(dimensions.strips.length, 2);
	assert(
		dimensions.strips.every((strip) => Math.abs(strip.width - 64) <= 1),
		JSON.stringify(dimensions),
	);
	assert(dimensions.scroll <= dimensions.width + 2, JSON.stringify(dimensions));
	await h.assertVaultUnchanged(path, sourceBefore);
	h.check(
		'five 240px columns and two default-closed fallback strips fit the native 1920px viewport with 429 conserved notes and no render save',
		true,
		JSON.stringify(dimensions),
	);
	const shot = async (name) => {
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
		await h.evaluate(
			`document.getAnimations().forEach(animation=>{if(animation instanceof CSSTransition)animation.finish();})`,
		);
		const result = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(result.data, 'base64'));
	};
	let initialVisibilityChecked = false;
	const open = async () => {
		await h.waitFor(`document.querySelector(${JSON.stringify(surface)}).dataset.configSaving!=='true'`);
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.openAppearanceSettings='true';return true;})()`,
		);
		await h.click('[data-open-appearance-settings="true"]');
		if (!initialVisibilityChecked) {
			initialVisibilityChecked = true;
			h.check('board-settings recovery Refresh is not rendered before an unconfirmed save',
				await h.evaluate(`(()=>{
					const button=document.querySelector('.jira-kanban-settings-actions button:not([data-action])');
					return !!button && button.hidden && getComputedStyle(button).display==='none';
				})()`));
		}
		await h.click('[data-section="columns"] > .jira-collapsible-header');
		await h.click('.jira-kanban-column-editor-v2 [data-column-id="appearance-3"] > .jira-collapsible-header');
	};
	const width = async (value) =>
		h.evaluate(
			`(()=>{const input=document.querySelector(${JSON.stringify(editor + ' [data-column-width]')});input.value=${JSON.stringify(String(value))};input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
		);
	const color = async (key, value) =>
		h.evaluate(
			`(()=>{const input=document.querySelector(${JSON.stringify(editor + ' [data-column-color="' + key + '"]')});if(!input)throw new Error('native color control not found: '+${JSON.stringify(key)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
	const apply = async () => {
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`, 15000);
	};
	const read = async () => JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
	const style = async () =>
		h.evaluate(
			`(()=>{const el=document.querySelector(${JSON.stringify(column)}),header=el.querySelector('header');return {width:el.getBoundingClientRect().width,accent:el.style.getPropertyValue('--jira-kanban-accent'),background:getComputedStyle(el).backgroundColor,title:getComputedStyle(header).color,count:getComputedStyle(header.querySelector('.jira-kanban-count')).color,chevron:getComputedStyle(header.querySelector('button')).color};})()`,
		);
	await open();
	await width(100);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(editor + ' [data-column-width]')}).getAttribute('aria-invalid')`,
		),
		'true',
	);
	await width(320);
	await color('color', '#ca7ad0');
	await color('backgroundColor', '#112233');
	await color('titleColor', '#112233');
	assert(await h.evaluate(`document.querySelector(${JSON.stringify(editor)}).textContent.includes('low contrast')`));
	await color('titleColor', '#eeeeee');
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(editor)}).textContent.includes('low contrast')`),
		false,
	);
	await h.assertVaultUnchanged(path, sourceBefore);
	await shot('appearance-draft-dark');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await shot('appearance-draft-narrow-light');
	const bounds = await h.evaluate(
		`(()=>{const el=document.querySelector('.jira-kanban-settings-v2');return {width:el.clientWidth,scroll:el.scrollWidth};})()`,
	);
	assert(bounds.scroll <= bounds.width + 2, JSON.stringify(bounds));
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.click('[data-action="cancel-board-settings"]');
	await h.assertVaultUnchanged(path, sourceBefore);
	assert.equal((await style()).width, 240);
	h.check(
		'native width/color controls validate bounds and contrast, stay bounded in narrow/light UI, and Cancel discards the draft without board/note writes',
		true,
	);
	await open();
	await width(320);
	await color('color', '#ca7ad0');
	await color('backgroundColor', '#112233');
	await color('titleColor', '#eeeeee');
	await apply();
	await h.waitFor(`document.querySelector(${JSON.stringify(column)}).getBoundingClientRect().width===320`);
	let saved = await read();
	assert.deepEqual(saved.columnPresentation['note.stage']['appearance-3'], {
		width: 320,
		color: '#ca7ad0',
		backgroundColor: '#112233',
		titleColor: '#eeeeee',
	});
	assert.equal(saved.columnPresentation['note.status'], undefined);
	assert.equal(parse(await h.readVault(path)).views[1].jiraKanban, JSON.stringify(independent));
	const expanded = await style();
	assert.equal(expanded.accent, '#ca7ad0');
	assert.equal(expanded.background, 'rgb(17, 34, 51)');
	assert.equal(expanded.title, 'rgb(238, 238, 238)');
	assert.equal(expanded.title, expanded.count);
	assert.equal(expanded.title, expanded.chevron);
	await shot('appearance-board-expanded-light');
	await h.click(column + ' [data-action="toggle-column"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(column)}).classList.contains('is-collapsed')`);
	const collapsed = await style();
	assert(Math.abs(collapsed.width - 64) <= 1, JSON.stringify(collapsed));
	assert.equal(collapsed.title, expanded.title);
	assert.equal(collapsed.title, collapsed.count);
	assert.equal(collapsed.accent, expanded.accent);
	assert.equal(collapsed.title, collapsed.chevron);
	await shot('appearance-board-collapsed-light');
	h.check(
		'Apply saves independent accent/background/header colors and width only for the exact property/column/view; collapsed header/count/chevron retain identical text colors',
		true,
	);
	await open();
	await h.click(editor + ' [data-reset-appearance="color"]');
	await apply();
	await h.waitFor(
		`document.querySelector(${JSON.stringify(column)}).style.getPropertyValue('--jira-kanban-accent')==='#7abca0'`,
	);
	saved = await read();
	assert.equal(saved.columnPresentation['note.stage']['appearance-3'].color, undefined);
	assert.equal(saved.columnPresentation['note.stage']['appearance-3'].backgroundColor, '#112233');
	assert.equal(saved.columnPresentation['note.stage']['appearance-3'].titleColor, '#eeeeee');
	assert.equal(saved.columnPresentation['note.stage']['appearance-3'].width, 320);
	assert.equal(saved.columnsByProperty['note.stage'][3].collapsed, true);
	await open();
	await h.click(editor + ' [data-reset-appearance="width"]');
	await apply();
	saved = await read();
	assert.equal(saved.columnPresentation['note.stage']['appearance-3'].width, undefined);
	assert.equal(saved.columnsByProperty['note.stage'][3].collapsed, true);
	h.check(
		'independent resets delete only the chosen override, restore bilingual automatic green/inherited width and preserve manual collapse and other colors',
		true,
	);
	const noValue = surface + ' [data-column-id="__jira_no_value"]';
	await h.click(noValue + ' [data-action="toggle-column"]');
	await h.waitFor(`!document.querySelector(${JSON.stringify(noValue)}).classList.contains('is-collapsed')`);
	await h.waitFor(`document.querySelector(${JSON.stringify(surface)}).dataset.configSaving!=='true'`);
	assert.equal((await read()).fallbackCollapsed.noValue, false);
	await open();
	await width(300);
	await h.evaluate(`(()=>{
		const host=app.workspace.activeLeaf.view.controller.view.v2.saveHost;
		const verify=host.verify,set=host.setRaw;let fail=true;
		window.__appearanceSetCalls=0;
		host.setRaw=function(...args){window.__appearanceSetCalls++;return set.apply(this,args)};
		host.verify=async function(...args){if(fail){fail=false;return false}return verify.apply(this,args)};
		window.__restoreAppearanceSave=()=>{host.verify=verify;host.setRaw=set;delete window.__restoreAppearanceSave};
		return null;
	})()`);
	await h.click('[data-action="apply-board-settings"]');
	const recovery = '.jira-kanban-settings-actions button:not([data-action])';
	await h.waitFor(`(()=>{
		const button=document.querySelector(${JSON.stringify(recovery)});
		return button && !button.hidden && getComputedStyle(button).display!=='none';
	})()`);
	await h.bounds(recovery);
	await shot('appearance-unconfirmed-refresh');
	await h.click(recovery);
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`);
	h.check('board recovery Refresh is shown only after uncertain verification and confirms without replaying the save',
		await h.evaluate(`window.__appearanceSetCalls===1`) &&
		(await read()).columnPresentation['note.stage']['appearance-3'].width===300);
	await h.evaluate('window.__restoreAppearanceSave();delete window.__appearanceSetCalls;null');
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`document.querySelector(${JSON.stringify(column)})?.classList.contains('is-collapsed')`, 30000);
	assert.equal((await style()).accent, '#7abca0');
	assert.equal((await style()).background, 'rgb(17, 34, 51)');
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(noValue)}).classList.contains('is-collapsed')`),
		false,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(surface + ' [data-column-id="__jira_unlisted"]')}).classList.contains('is-collapsed')`,
		),
		true,
	);
	for (let index = 0; index < notes.length; index++) await h.assertVaultUnchanged(notes[index], noteBytes[index]);
	assert.equal((await h.ledger()).length, ledger);
	h.check(
		'appearance overrides/reset and explicit fallback expansion survive physical restart with no Jira requests and byte-identical sampled notes',
		true,
	);
}
