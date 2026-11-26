import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { dragEditor } from './editor-drag.mjs';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const source = manifest.datasets['v2-mixed'],
		path = 'Native layout review.base';
	const original = parse(await h.readVault(source.base)),
		legacy = JSON.parse(original.views[0].jiraKanban);
	const blocks = [
		['person', 'assignee', 'text'],
		['status', 'status', 'text'],
		['priority', 'priority', 'text'],
		['tags', 'labels', 'tags'],
		['docs', 'web', 'link'],
		['zero', 'zero', 'text'],
		['flag', 'flag', 'text'],
	].map(([id, property, kind]) => ({ id, property: `note.${property}`, kind, showLabel: true, empty: 'omit' }));
	const layout = {
		titleProperty: 'formula.caption',
		blocks,
		rows: [
			{ id: 'people', blockIds: ['person', 'status', 'priority'] },
			{ id: 'tags', blockIds: ['tags'] },
			{ id: 'links', blockIds: ['docs'] },
			{ id: 'typed', blockIds: ['zero', 'flag'] },
		],
	};
	const config = {
		schemaVersion: 2,
		viewId: 'native-layout-review',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': ['Inbox', 'Doing', 'Review', 'Done'].map((value, index) => ({
				id: `stage-${index}`,
				label: value,
				representedValues: [value],
				collapsed: false,
			})),
		},
		unlistedPolicy: 'column',
		presentation: { columnWidth: 300, cardLayout: layout },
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
	const base = {
		filters: { and: ['file.inFolder("v2-mixed-cards")'] },
		formulas: { caption: '"Note · " + file.name' },
		views: [
			{
				name: 'Native layout review',
				type: 'jira-kanban',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: [
					'summary',
					'assignee',
					'status',
					'priority',
					'labels',
					'web',
					'zero',
					'flag',
					'formula.caption',
				],
				sort: [{ property: 'file.name', direction: 'ASC' }],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	const note = source.paths[0];
	await h.evaluate(
		`(async()=>{const file=app.vault.getFileByPath(${JSON.stringify(note)});await app.fileManager.processFrontMatter(file,fm=>{fm.assignee='Alice';fm.priority='High';fm.labels=['customer','release'];fm.web='[Documentation](https://example.invalid/docs)';fm.zero=0;fm.flag=false;});await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	const noteBefore = await h.readVault(note),
		ledger = (await h.ledger()).length;
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		card = surface + ' .jira-kanban-card[data-path=' + JSON.stringify(note) + ']';
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===429`, 30000);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(card + ' [data-layout-row="people"] [data-block-id]')}).length`,
		),
		3,
	);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(card + ' .jira-kanban-summary')}).textContent`),
		'Note · card-001',
	);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(card + ' [data-block-id="zero"] dd')}).textContent`),
		'0',
	);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(card + ' [data-block-id="flag"] dd')}).textContent`),
		'false',
	);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(card + ' [data-block-id="docs"] a')}).href`),
		'https://example.invalid/docs',
	);
	h.check(
		'429-note native board renders per-note formula title, three independent cells, typed zero/false and safe links',
		true,
	);
	const menu = async () => {
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.layoutSettings='true';return true;})()`,
		);
		await h.click('[data-layout-settings="true"]');
		await h.click('.jira-kanban-settings-v2 [data-section="card-layout"] > .jira-collapsible-header');
		await h.waitFor(`document.querySelector('.jira-kanban-layout-editor')`);
		await h.evaluate(`document.querySelector('.jira-kanban-layout-editor').scrollIntoView({block:'start'})`);
	};
	const shot = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await shot('layout-board-dark');
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(surface + ' input[type="search"]')});for(const value of ['D','Doc','Documentation']){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}return null;})()`,
	);
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length`),
		429,
	);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===1`);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(surface + ' a mark.jira-kanban-search-match')})?.textContent`,
		),
		'Documentation',
	);
	await shot('layout-search-highlight');
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(surface + ' input[type="search"]')});input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
	);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===429`);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(surface + ' mark.jira-kanban-search-match')}).length`,
		),
		0,
	);
	h.check(
		'rapid search input is debounced and literal matches highlight inside native links without stale marks after clearing',
		true,
	);
	await menu();
	const savedBefore = await h.readVault(path);
	await h.click('[data-layout-cell="person"] summary');
	await h.click('.jira-kanban-layout-editor [data-layout-toggle="person"]');
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll('.jira-kanban-layout-preview [data-layout-row="people"] [data-block-id]').length`,
		),
		2,
	);
	assert.equal(
		await h.evaluate(`document.querySelector('.jira-kanban-layout-preview .jira-kanban-card').inert`),
		true,
	);
	await h.assertVaultUnchanged(path, savedBefore);
	await h.assertVaultUnchanged(note, noteBefore);
	h.check('assignee visibility changes only detached inert preview, never saved layout or source notes', true);
	await shot('layout-editor-dark');
	await h.click('[data-layout-cell="person"] summary');
	const dragField = async () => {
		await dragEditor(h, '[data-layout-handle="priority"]', '[data-layout-cell="docs"]');
	};
	await dragField();
	await h.waitFor(
		`document.querySelectorAll('.jira-kanban-layout-preview [data-layout-row="links"] [data-block-id]').length===2`,
	);
	await h.assertVaultUnchanged(path, savedBefore);
	h.check('physical pointer drag moves a field into an existing row without saving', true);
	await dragEditor(h, '[data-row-sort="tags"] [data-row-grip]', '[data-row-sort="people"]', async () => {
		assert.equal(
			await h.evaluate(
				`document.querySelector('.jira-kanban-layout-builder .jira-kanban-editor-placeholder')?.nextElementSibling?.dataset.rowSort`,
			),
			'people',
		);
	});
	assert.equal(await h.evaluate(`document.querySelector('[data-row-sort]').dataset.rowSort`), 'tags');
	await h.assertVaultUnchanged(path, savedBefore);
	h.check('row grips reorder whole rows independently of fields without up/down buttons or a placement menu', true);
	await h.click('[data-layout-cell="status"] summary');
	await h.evaluate(
		`(()=>{const cell=document.querySelector('[data-layout-cell="status"]'),input=cell.querySelector('input[aria-label="Label for status"]');input.focus();input.value='Workflow';input.dispatchEvent(new Event('input',{bubbles:true}));input.blur();[...cell.querySelectorAll('label')].find(label=>label.textContent==='Label and value on one line').querySelector('input').dataset.reviewHorizontal='true';return null;})()`,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector('[data-layout-cell="status"] .jira-kanban-editor-field-name').textContent`,
		),
		'Workflow',
	);
	await h.click('[data-review-horizontal="true"]');
	assert(
		await h.evaluate(
			`document.querySelector('.jira-kanban-layout-preview [data-block-id="status"]').classList.contains('is-horizontal')`,
		),
	);
	await h.evaluate(
		`(()=>{const input=document.querySelector('[data-layout-cell="status"] input[aria-label="Label for status"]');input.value='  ';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return null;})()`,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector('[data-layout-cell="status"] .jira-kanban-editor-field-name').textContent`,
		),
		'status',
	);
	await h.click('[data-layout-cell="status"] summary');
	h.check(
		'custom field labels rename on blur/Enter with blank fallback, and horizontal label/value affects only inert preview until Apply',
		true,
	);
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await shot('layout-editor-light');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await shot('layout-editor-narrow');
	const overflow = await h.evaluate(
		`(()=>{const el=document.querySelector('.jira-kanban-layout-editor');return {width:el.clientWidth,scroll:el.scrollWidth};})()`,
	);
	assert(overflow.scroll <= overflow.width + 2, JSON.stringify(overflow));
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.click('.jira-kanban-settings-v2 [data-action="cancel-board-settings"]');
	await h.assertVaultUnchanged(path, savedBefore);
	h.check('light/dark/narrow editor remains bounded and Cancel discards preview edits', true);
	await menu();
	assert.equal(await h.evaluate(`!!document.querySelector('.jira-kanban-layout-keyboard')`), false);
	await dragField();
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll('.jira-kanban-layout-preview [data-layout-row="links"] [data-block-id]').length`,
		),
		2,
	);
	await h.click('[data-layout-cell="status"] summary');
	await h.click('.jira-kanban-layout-editor [data-layout-toggle="status"]');
	await h.click('.jira-kanban-settings-v2 [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`, 15000);
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(card + ' [data-layout-row="links"] [data-block-id]')}).length===2`,
	);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(card + ' [data-block-id="status"]')})===null`),
		true,
	);
	const saved = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
	assert.equal(saved.presentation.cardLayout.blocks.find((block) => block.id === 'status').visible, false);
	assert.deepEqual(saved.presentation.cardLayout.rows.find((row) => row.id === 'people').blockIds, [
		'person',
		'status',
	]);
	h.check('field drag and independent in-settings visibility apply once while retaining hidden position', true);
	await shot('layout-board-light');
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===429`, 30000);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(card + ' [data-block-id="status"]')})===null`),
		true,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(card + ' [data-layout-row="links"] [data-block-id]')}).length`,
		),
		2,
	);
	await h.assertVaultUnchanged(note, noteBefore);
	assert.equal((await h.ledger()).length, ledger);
	h.check('native restart preserves row layout with zero Jira requests and byte-identical notes', true);
}
