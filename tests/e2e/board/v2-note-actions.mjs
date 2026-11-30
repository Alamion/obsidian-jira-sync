import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const path = 'V2 note actions.base',
		note = 'v2-mixed-cards/Action original.md',
		copy = 'v2-mixed-cards/Action copy.md',
		renamed = 'v2-mixed-cards/Action renamed.md';
	const legacy = JSON.parse(parse(await h.readVault(manifest.datasets['v2-mixed'].base)).views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'note-actions',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': [{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false }],
		},
		unlistedPolicy: 'column',
		presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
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
		views: [
			{
				type: 'jira-kanban',
				name: 'Note actions',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'stage', 'key'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	const original =
		'---\nkey: ACTION-1\nsummary: Action original\nstage: Inbox\nself: https://jira.invalid/ACTION-1\n---\n\nBody\n```timekeep\n{"entries":[{"name":"Running","startTime":"2026-11-17T10:00:00Z","endTime":null,"subEntries":null}]}\n```\n';
	const ledger = (await h.ledger()).length;
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(note)},${JSON.stringify(original)});await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});return null;})()`,
	);
	await h.waitFor(`app.metadataCache.getCache(${JSON.stringify(note)})?.frontmatter?.stage==='Inbox'`, 30000);
	await h.evaluate(`app.workspace.openLinkText(${JSON.stringify(path)},'',false).then(()=>null)`);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		card = (p) => surface + ' .jira-kanban-card[data-path="' + p + '"]',
		button = (p) => card(p) + ' [data-action="note-menu"]';
	await h.waitFor(`document.querySelector(${JSON.stringify(button(note))})`, 30000);
	const open = async (p, label) => {
		await h.click(button(p));
		await h.waitFor(
			`(()=>{const el=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!el)return false;el.dataset.noteActionChoice='true';return true;})()`,
		);
		await h.click('[data-note-action-choice="true"]');
	};
	const name = async (value) =>
		h.evaluate(
			`(()=>{const input=document.querySelector('.jira-kanban-note-action [data-note-name]');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
		);
	const confirm = async () => h.click('.jira-kanban-note-action [data-action="confirm-note-action"]');
	const cancel = async () =>
		h.evaluate(
			`(()=>{document.querySelector('.jira-kanban-note-action').closest('.modal').querySelector(':is(.modal-close-button,.modal-header-button)').click();return null;})()`,
		);
	const shot = async (label) => {
		const result = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), label + '.png'), Buffer.from(result.data, 'base64'));
	};
	await h.click(button(note));
	await shot('note-actions-native-menu-dark');
	assert.equal(await h.evaluate(`document.querySelectorAll('.menu .menu-item').length`), 11);
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyDown',
		key: 'Escape',
		code: 'Escape',
		windowsVirtualKeyCode: 27,
	});
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyUp',
		key: 'Escape',
		code: 'Escape',
		windowsVirtualKeyCode: 27,
	});
	await h.waitFor(`!document.querySelector('.menu')`);
	assert.equal(
		await h.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(button(note))})`),
		true,
	);
	h.check(
		'native note menu includes ordinary placement, stays compact on Jira-looking notes and Escape returns focus to its trigger',
		true,
	);
	await h.click(button(note));
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.waitFor(`!document.querySelector('.menu')`);
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await h.click(button(note));
	const bounds = await h.evaluate(
		`(()=>{const rect=document.querySelector('.menu').getBoundingClientRect();return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:innerWidth,height:innerHeight};})()`,
	);
	assert(
		bounds.left >= 0 && bounds.right <= bounds.width && bounds.top >= 0 && bounds.bottom <= bounds.height,
		JSON.stringify(bounds),
	);
	await shot('note-actions-native-menu-narrow-light');
	await h.click(surface + ' .jira-kanban-warning');
	await h.waitFor(`!document.querySelector('.menu')`);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`);
	await h.evaluate(
		`(()=>{globalThis.__noteClipboardOriginal=navigator.clipboard.writeText; navigator.clipboard.writeText=async text=>{globalThis.__noteClipboardValue=text;};return null;})()`,
	);
	try {
		await open(note, 'Copy note link');
		await h.waitFor(`typeof globalThis.__noteClipboardValue==='string'`);
		assert((await h.evaluate(`globalThis.__noteClipboardValue`)).includes('Action original'));
	} finally {
		await h.evaluate(
			`(()=>{navigator.clipboard.writeText=globalThis.__noteClipboardOriginal;delete globalThis.__noteClipboardOriginal;delete globalThis.__noteClipboardValue;return null;})()`,
		);
	}
	h.check(
		'resize dismisses the owned menu, native clamping fits narrow/light UI, outside click dismisses it, and copy-link delegates the native note link without touching the system clipboard',
		true,
	);
	await open(note, 'Duplicate as local note');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await name('Action copy');
	await cancel();
	await h.assertVaultUnchanged(note, original);
	assert.equal(await h.evaluate(`!!app.vault.getAbstractFileByPath(${JSON.stringify(copy)})`), false);
	await open(note, 'Duplicate as local note');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await name('Action copy');
	await confirm();
	await h.waitFor(`!document.querySelector('.jira-kanban-note-action')`, 15000);
	const copied = await h.readVault(copy);
	assert(!/key:|self:|timekeep|Running/.test(copied));
	assert(copied.includes('Body'));
	assert(copied.includes('stage: Inbox'));
	await h.assertVaultUnchanged(note, original);
	assert.deepEqual(JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).jira.connectionBindings, []);
	h.check(
		'Cancel is non-writing; explicit duplicate strips identity and running/completed tracking without binding a copy or changing the source',
		true,
	);
	await h.waitFor(`document.querySelector(${JSON.stringify(button(copy))})`);
	await open(copy, 'Rename note');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await name('Action renamed');
	await confirm();
	await h.waitFor(`!document.querySelector('.jira-kanban-note-action')`, 15000);
	await h.waitFor(`document.querySelector(${JSON.stringify(button(renamed))})`);
	assert.equal(await h.readVault(renamed), copied);
	assert.equal(await h.evaluate(`!!app.vault.getAbstractFileByPath(${JSON.stringify(copy)})`), false);
	h.check('native rename preserves exact local-note contents and updates its current card', true);
	await open(renamed, 'Move to trash');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await shot('note-actions-trash-confirm-dark');
	await cancel();
	assert.equal(await h.readVault(renamed), copied);
	const originalTrashOption = await h.evaluate(`app.vault.getConfig('trashOption')`);
	await h.evaluate(`(()=>{
		app.vault.setConfig('trashOption','system');
		const adapter=app.vault.adapter, manager=app.fileManager;
		const owner=require('electron').ipcRenderer.sendSync('version').startsWith('1.10.')?manager:adapter;
		const key=owner===manager?'trashFile':'trashSystem', original=owner[key];
		window.__boardTrashAttempts=0;
		owner[key]=async()=>{window.__boardTrashAttempts++;return false;};
		window.__boardRestoreTrash=()=>{owner[key]=original;delete window.__boardRestoreTrash;};
	})()`);
	try {
		await open(renamed, 'Move to trash');
		await confirm();
		await h.waitFor(
			`document.querySelector('.jira-kanban-note-action [role="alert"]')?.textContent.includes('The note is unchanged')`,
		);
		await shot('note-actions-trash-refused-dark');
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 760,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`document.body.classList.replace('theme-dark','theme-light')`);
		await h.waitFor('innerWidth === 520');
		await shot('note-actions-trash-refused-narrow-light');
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1920,
			height: 1080,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`document.body.classList.replace('theme-light','theme-dark')`);
		assert.equal(await h.evaluate(`window.__boardTrashAttempts`), 1);
		assert.equal(await h.readVault(renamed), copied);
		await cancel();
	} finally {
		await h.evaluate(`window.__boardRestoreTrash();app.vault.setConfig('trashOption','local');null`);
	}
	await open(renamed, 'Move to trash');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await confirm();
	await h.waitFor(`!document.querySelector('.jira-kanban-note-action')`, 15000);
	assert.equal(await h.evaluate(`!!app.vault.getAbstractFileByPath(${JSON.stringify(renamed)})`), false);
	assert(await h.evaluate(`app.vault.adapter.exists(${JSON.stringify('.trash/Action renamed.md')})`));
	h.check(
		'Cancel and refused system trash preserve the note; a new explicit action sends only the selected copy to Obsidian trash',
		true,
	);
	await open(note, 'Rename note');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await name('Must not exist');
	await h.evaluate(
		`(async()=>{const file=app.vault.getAbstractFileByPath(${JSON.stringify(note)});await app.vault.modify(file,${JSON.stringify(original + 'Edited while dialog open\n')});return null;})()`,
	);
	await confirm();
	await h.waitFor(
		`document.querySelector('.jira-kanban-note-action [role="alert"]')?.textContent.includes('changed')`,
	);
	assert.equal(await h.evaluate(`!!app.vault.getAbstractFileByPath('v2-mixed-cards/Must not exist.md')`), false);
	await cancel();
	h.check('changed note contents after opening a dialog fail closed without a rename or a retry', true);
	const settings = await h.evaluate(
		`(()=>{const plugin=app.plugins.plugins['jira-sync'];const previous=structuredClone(plugin.settings.pendingKanbanSync);plugin.settings.pendingKanbanSync={schemaVersion:999,entries:[]};return previous??null;})()`,
	);
	try {
		await open(note, 'Rename note');
		await h.waitFor(
			`document.querySelector('.notice-container')?.textContent.includes('could not be safely validated')`,
		);
		assert.equal(await h.evaluate(`!!document.querySelector('.jira-kanban-note-action')`), false);
	} finally {
		await h.evaluate(
			`(()=>{const settings=app.plugins.plugins['jira-sync'].settings;${settings === null ? 'delete settings.pendingKanbanSync;' : `settings.pendingKanbanSync=${JSON.stringify(settings)};`}return null;})()`,
		);
	}
	await open(note, 'Move to trash');
	await h.waitFor(`document.querySelector('.jira-kanban-note-action')`);
	await confirm();
	await h.waitFor(`!document.querySelector('.jira-kanban-note-action')`);
	await h.evaluate(`app.vault.setConfig('trashOption',${JSON.stringify(originalTrashOption ?? 'system')});null`);
	assert.equal((await h.ledger()).length, ledger);
	h.check(
		'unknown pending-store versions block note mutations with an explanation; the entire local-action journey sends zero Jira requests',
		true,
	);
}
