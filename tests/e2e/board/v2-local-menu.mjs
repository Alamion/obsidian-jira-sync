import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		view = `app.workspace.activeLeaf.view.controller.view`,
		folder = 'local-menu-cards';
	await h.waitFor(`!!${plugin}?.localMoves`, 30000);
	const initial = await h.readSettings(),
		offset = (await h.ledger()).length;
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const note = `${folder}/Ordinary.md`,
		path = 'Local menu.base',
		other = 'Local menu other.base';
	const config = {
		schemaVersion: 2,
		viewId: 'local-menu',
		mode: 'local',
		columnsByProperty: {
			'note.stage': [
				{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
				{
					id: 'aggregate',
					label: 'Review or Blocked',
					representedValues: ['Review', 'Blocked'],
					collapsed: false,
				},
			],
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
	const makeBase = (config) =>
		stringify({
			filters: { and: [`file.inFolder("${folder}")`] },
			views: [
				{
					type: 'jira-kanban',
					name: config.viewId,
					groupBy: { property: 'stage', direction: 'ASC' },
					order: ['summary', 'stage'],
					jiraKanban: JSON.stringify(config),
				},
			],
		});
	const base = makeBase(config),
		otherConfig = { ...structuredClone(config), viewId: 'local-menu-other' },
		otherBase = makeBase(otherConfig);
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(note)},'---\\nsummary: Ordinary local note\\nstage: Todo\\nkeep: preserved\\n---\\nBody remains.\\n');
		await app.vault.create(${JSON.stringify(path)},${JSON.stringify(base)});
		await app.vault.create(${JSON.stringify(other)},${JSON.stringify(otherBase)});
		return null;
	})()`);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		card = surface + ` .jira-kanban-card[data-path="${note}"]`;
	const open = async (base) => {
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(base)},'',false);return null;})()`,
		);
		await h.waitFor(
			`(()=>{const v=${view},button=document.querySelector(${JSON.stringify(card + ' [data-action="note-menu"]')});return v?.v2?.snapshot.property==='note.stage'&&button?.getBoundingClientRect().width>0&&v.v2.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(note)}));})()`,
			30000,
		);
	};
	const choose = async (label) => {
		try {
			await h.waitFor(
				`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!item)return false;item.dataset.localChoice='true';return true;})()`,
			);
		} catch (error) {
			await writeFile(
				join(dirname(vaultPath), 'local-menu-event-trace.json'),
				JSON.stringify(await h.evaluate(`window.__localMenuTrace`), null, 2),
			);
			throw error;
		}
		await h.click('[data-local-choice="true"]');
	};
	const board = async (label) => {
		await h.click(surface + ' [data-action="board-menu"]');
		await choose(label);
	};
	const noteMenu = async (label) => {
		// Native Notices animate over the card's menu between hit-test and dispatch.
		// Preserve their assertions, then wait for expiry as ordinary-review/import do.
		await h.waitFor(`document.querySelectorAll('.notice').length===0`, 15000);
		await h.click(card + ' [data-action="note-menu"]');
		await choose(label);
	};
	const reserve = 'Reserve grouping property for local moves',
		release = "Release this view's local-property reservation";
	const move = 'Move locally…',
		refresh = 'Refresh local value';
	const confirm = async () => {
		await h.click('[data-action="confirm-local-property"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-local-property')`, 20000);
	};
	const closeMove = async () => {
		await h.click('.modal > :is(.modal-close-button,.modal-header-button)');
		await h.waitFor(`!document.querySelector('.jira-kanban-move')`);
	};
	const target = async (id, keyboard = false) => {
		const selector = `.jira-kanban-move [data-column-id="${id}"] [data-action="select-target"]`;
		await h.waitFor(`document.querySelector(${JSON.stringify(selector)})?.disabled===false`, 15000);
		if (keyboard) {
			await h.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
			for (const type of ['keyDown', 'keyUp'])
				await h.client.send('Input.dispatchKeyEvent', {
					type,
					key: 'Enter',
					code: 'Enter',
					windowsVirtualKeyCode: 13,
				});
		} else await h.click(selector);
		await h.waitFor(`!document.querySelector('.jira-kanban-move')`, 15000);
	};
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await open(path);
	await h.evaluate(`(()=>{
		const actions=${view}.v2.noteActions,trace=window.__localMenuTrace=[];
		const record=(kind,detail)=>{trace.push({time:performance.now(),kind,detail});if(trace.length>120)trace.shift();};
		for(const method of ['open','dismiss']){
			const original=actions[method];
			actions[method]=function(...args){
				record(method,{path:args[0],stack:new Error().stack});
				return original.apply(this,args);
			};
		}
		for(const type of ['scroll','resize','click'])
			window.addEventListener(type,event=>record(type,{target:event.target?.className,
				menu:!!document.querySelector('.menu'),width:innerWidth}),true);
		return null;
	})()`);
	const original = await h.readVault(note);
	await noteMenu(move);
	await h.waitFor(
		`document.querySelector('.jira-kanban-move [data-column-id="done"]')?.dataset.permission==='blocked'`,
	);
	await closeMove();
	await h.assertVaultUnchanged(note, original);
	for (const [locale, theme, width, height] of [
		['en', 'dark', 1440, 1000],
		['ru', 'light', 520, 800],
	]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`localStorage.setItem('language',${JSON.stringify(locale)});document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}')`,
		);
		await board(locale === 'en' ? reserve : 'Зарезервировать свойство группировки для локальных перемещений');
		assert(
			(await h.evaluate(`document.querySelector('[data-local-property-section="scope"]').textContent`)).includes(
				locale === 'en' ? 'will stop changing' : 'перестанет изменять',
			),
		);
		await shot(`local-property-${locale}-${theme}-${width}`);
		assert(
			await h.evaluate(
				`(()=>{const r=document.querySelector('[data-action="confirm-local-property"]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})()`,
			),
		);
		await h.click('[data-action="cancel-local-property"]');
	}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	assert.deepEqual((await h.readSettings()).localStageProperties, initial.localStageProperties);
	await h.assertVaultUnchanged(note, original);
	h.check(
		'unreserved local destinations are blocked; EN/RU plugin-wide confirmation stays bounded and Cancel changes neither notes nor ownership',
		true,
	);

	await h.evaluate(`(()=>{
		window.__localLeaseEntered=false;
		window.__localLease=${plugin}.propertyOwnership.withProperties(['stage'],async()=>{
			window.__localLeaseEntered=true;await new Promise(resolve=>{window.__releaseLocalLease=resolve;});
		});return null;
	})()`);
	await h.waitFor(`window.__localLeaseEntered`);
	await h.evaluate(
		`(()=>{window.__localHeldTail=${plugin}.propertyOwnership.tails.get('note.stage');return null;})()`,
	);
	await board(reserve);
	await h.click('[data-action="confirm-local-property"]');
	await h.waitFor(`${plugin}.propertyOwnership.tails.get('note.stage')!==window.__localHeldTail`);
	await h.click('[data-action="cancel-local-property"]');
	await h.evaluate(`(async()=>{window.__releaseLocalLease();await window.__localLease;return null;})()`);
	assert.deepEqual((await h.readSettings()).localStageProperties, initial.localStageProperties);
	h.check(
		'closing confirmation while its property lease is queued cannot grant ownership after the dialog is gone',
		true,
	);
	await board(reserve);
	await h.evaluate(`(()=>{
		const p=${plugin},save=p.saveData;
		p.saveData=async function(data){p.saveData=save;throw new Error('fixture ownership save failure');};
		return null;
	})()`);
	await h.click('[data-action="confirm-local-property"]');
	await h.waitFor(`!!document.querySelector('.jira-kanban-local-property [role="alert"]')?.textContent`);
	assert.deepEqual((await h.readSettings()).localStageProperties, initial.localStageProperties);
	await h.assertVaultUnchanged(note, original);
	h.check('failed reservation persistence leaves the confirmation open and grants no local write permission', true);
	await confirm();
	assert(
		(await h.readSettings()).localStageProperties.properties['note.stage'].some(
			(owner) => owner.basePath === path && owner.viewId === config.viewId,
		),
	);
	await h.assertVaultUnchanged(note, original);
	await h.assertVaultUnchanged(path, base);
	await noteMenu(move);
	await h.waitFor(
		`document.querySelector('.jira-kanban-move [data-column-id="aggregate"]')?.dataset.permission==='blocked'`,
	);
	await shot('local-move-selection-en-dark');
	assert(!(await h.evaluate(`document.querySelector('.jira-kanban-move').textContent`)).includes('Allowed target'));
	assert(
		await h.evaluate(
			`(()=>{const button=document.querySelector('.jira-kanban-move [data-column-id="done"] [data-action="select-target"]'),list=button.closest('.jira-kanban-inspector-list');return button.getBoundingClientRect().width>=list.clientWidth-30;})()`,
		),
	);
	assert(
		await h.evaluate(
			`(()=>{const b=document.querySelector('.jira-kanban-move [data-column-id="done"] button'),icon=b.querySelector('.jira-kanban-move-choice-icon');return b.getBoundingClientRect().right-icon.getBoundingClientRect().right<=16;})()`,
		),
	);
	await h.evaluate(`document.querySelector('.jira-kanban-move [data-column-id="todo"] button').focus()`);
	for (const type of ['keyDown', 'keyUp'])
		await h.client.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
	assert(
		await h.evaluate(
			`document.activeElement===document.querySelector('.jira-kanban-move [data-column-id="done"] button')`,
		),
	);
	await shot('local-move-selection-en-dark-focus');
	await target('done', true);
	await h.waitFor(`document.querySelector('[data-column-id="done"] .jira-kanban-card[data-path="${note}"]')`, 30000);
	let bytes = await h.readVault(note);
	assert(bytes.includes('stage: Done'));
	assert(bytes.includes('keep: preserved'));
	assert(bytes.endsWith('Body remains.\n'));
	await noteMenu(move);
	await closeMove();
	await h.assertVaultUnchanged(note, bytes);
	h.check(
		'explicit confirmation saves only this owner; native keyboard target selection moves one scalar, blocks aggregated targets and Cancel is non-writing',
		true,
	);

	await noteMenu(move);
	await target('todo');
	await h.waitFor(`document.querySelector('[data-column-id="todo"] .jira-kanban-card[data-path="${note}"]')`, 30000);
	await h.evaluate(`(()=>{
		const manager=app.fileManager,original=manager.processFrontMatter;
		manager.processFrontMatter=async function(file,callback){manager.processFrontMatter=original;await original.call(this,file,callback);throw new Error('fixture lost acknowledgement');};return null;
	})()`);
	await noteMenu(move);
	await target('done');
	await h.waitFor(
		`document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`,
		15000,
	);
	await shot('local-move-unconfirmed-en-dark');
	await h.click(card + ' [data-action="note-menu"]');
	assert(
		await h.evaluate(
			`Array.from(document.querySelectorAll('.menu-item')).some(el=>el.textContent.trim()===${JSON.stringify(move)}&&el.classList.contains('is-disabled'))`,
		),
	);
	await choose('Rename note');
	await h.waitFor(
		`Array.from(document.querySelectorAll('.notice')).some(el=>el.textContent.includes('local write is unconfirmed'))`,
	);
	assert(!(await h.evaluate(`!!document.querySelector('.jira-kanban-note-action')`)));
	await h.evaluate(`(()=>{
		const vault=app.vault,read=vault.read;
		vault.read=async function(file){if(file.path===${JSON.stringify(note)}){vault.read=read;throw new Error('fixture local read failure');}return read.call(this,file);};
		return null;
	})()`);
	await h.click(card + ' [data-action="refresh-local-move"]');
	await h.waitFor(
		`Array.from(document.querySelectorAll('.jira-kanban-issue-notice')).some(el=>el.textContent.includes('could not be safely read'))`,
	);
	assert(
		await h.evaluate(
			`!!document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`,
		),
	);
	await shot('local-move-refresh-failed-en-dark');
	// Observe the real clicked handler through its final changed()/render call.
	// The uncertain marker disappears earlier, inside the coordinator's readback.
	await h.evaluate(`(()=>{
		const surface=${view}.v2,refresh=surface.refreshLocalFile;
		surface.refreshLocalFile=function(file){
			surface.refreshLocalFile=refresh;
			window.__localRefreshCompletion=refresh.call(this,file);
			return window.__localRefreshCompletion;
		};return null;
	})()`);
	await h.click(card + ' [data-action="refresh-local-move"]');
	await h.evaluate(`(async()=>{
		if(!window.__localRefreshCompletion)throw new Error('Refresh handler was not invoked');
		await window.__localRefreshCompletion;return null;
	})()`);
	await h.waitFor(`!document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`);
	assert((await h.readVault(note)).includes('stage: Done'));
	h.check(
		'lost acknowledgement shows distinct local-unconfirmed feedback, disables repeat moves, blocks rename and resolves only by persisted local Refresh',
		true,
	);

	await noteMenu(move);
	await target('todo');
	await h.waitFor(`${view}.v2.snapshot.cards.get(${JSON.stringify(note)})?.actualGroupValue.value==='Todo'`, 30000);
	await h.evaluate(`(()=>{
		const manager=app.fileManager,original=manager.processFrontMatter;
		manager.processFrontMatter=async function(file,callback){manager.processFrontMatter=original;await original.call(this,file,callback);throw new Error('fixture lost acknowledgement');};return null;
	})()`);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 520,
		height: 800,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(
		`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse()`,
	);
	await h.waitFor(`(()=>{
		const r=document.querySelector(${JSON.stringify(surface)}).getBoundingClientRect(),key=[r.left,r.width,innerWidth].join(':');
		const last=window.__localNarrowGeometry;
		window.__localNarrowGeometry={key,stable:last?.key===key?last.stable+1:0};
		return innerWidth===520&&r.width>450&&window.__localNarrowGeometry.stable>=3;
	})()`);
	await noteMenu('Переместить локально…');
	await shot('local-move-selection-ru-light-520');
	await target('done');
	await h.waitFor(`document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`);
	await h.evaluate(
		`document.querySelector(${JSON.stringify(card)}).scrollIntoView({block:'nearest',inline:'center'})`,
	);
	await shot('local-move-unconfirmed-ru-light-520');
	await h.evaluate(
		`(async()=>{await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(note)}),fm=>{fm.stage='Todo';});return null;})()`,
	);
	await h.waitFor(`!document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`);
	assert((await h.readVault(note)).includes('stage: Todo'));
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	h.check(
		'a later native note modify resolves uncertain state with a coalesced read, preserves the external value and never replays the old target',
		true,
	);

	await open(other);
	await board(reserve);
	await confirm();
	await open(path);
	await board(release);
	assert(
		(await h.evaluate(`document.querySelector('.jira-kanban-local-property').textContent`)).includes(
			'Other reservations remaining: 1',
		),
	);
	assert(
		(await h.evaluate(`document.querySelector('[data-local-property-section="scope"]').textContent`)).includes(
			'protection remains',
		),
	);
	await h.evaluate(
		`(async()=>{await ${plugin}.propertyOwnership.reserve('stage',{basePath:${JSON.stringify(other)},viewId:'review-concurrent'});return null;})()`,
	);
	await h.click('[data-action="confirm-local-property"]');
	await h.waitFor(
		`document.querySelector('.jira-kanban-local-property [role="alert"]')?.textContent.includes('Reservations changed')`,
	);
	assert(
		(await h.readSettings()).localStageProperties.properties['note.stage'].some((owner) => owner.basePath === path),
	);
	await h.click('[data-action="cancel-local-property"]');
	await h.evaluate(
		`(async()=>{await ${plugin}.propertyOwnership.release('stage',{basePath:${JSON.stringify(other)},viewId:'review-concurrent'});return null;})()`,
	);
	await board(release);
	await shot('local-property-release-en-dark');
	await confirm();
	assert.deepEqual((await h.readSettings()).localStageProperties.properties['note.stage'], [
		{ basePath: other, viewId: otherConfig.viewId },
	]);
	await noteMenu(move);
	await h.waitFor(
		`document.querySelector('.jira-kanban-move [data-column-id="done"]')?.dataset.permission==='blocked'`,
	);
	await closeMove();
	h.check(
		'releasing one view leaves the other owner durable and protected, but does not lend that other view permission to move this card',
		true,
	);
	await open(other);
	await board(release);
	assert(
		(await h.evaluate(`document.querySelector('[data-local-property-section="scope"]').textContent`)).includes(
			'last reservation',
		),
	);
	await shot('local-property-release-last-en-dark');
	await h.click('[data-action="cancel-local-property"]');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 520,
		height: 800,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(
		`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`,
	);
	await board('Снять резервирование локального свойства этого вида');
	assert(
		(await h.evaluate(`document.querySelector('[data-local-property-section="scope"]').textContent`)).includes(
			'последнее резервирование',
		),
	);
	await shot('local-property-release-last-ru-light-520');
	assert(
		await h.evaluate(
			`(()=>{const modal=document.querySelector('.jira-kanban-local-property-modal'),title=modal.querySelector('.modal-title'),close=modal.querySelector(':is(.modal-close-button,.modal-header-button)').getBoundingClientRect(),range=document.createRange();range.selectNodeContents(title);return [...range.getClientRects()].every(r=>r.right<=close.left-4||r.top>=close.bottom);})()`,
		),
	);
	await confirm();
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`,
	);
	const saved = await h.readVault(note);
	await h.restart();
	await open(path);
	assert(!(await h.readSettings()).localStageProperties.properties['note.stage']);
	await h.assertVaultUnchanged(note, saved);
	assert.deepEqual(parse(await h.readVault(path)), parse(base));
	assert.deepEqual(parse(await h.readVault(other)), parse(otherBase));
	assert.equal((await h.ledger()).length, offset);
	const final = await h.readSettings();
	for (const key of ['connections', 'pendingKanbanSync', 'outdatedKanbanStatus', 'kanbanDefaults'])
		assert.deepEqual(final[key], initial[key]);
	h.check(
		'reservation release and note values survive physical restart without note replay, base configuration changes, Jira requests, recovery journals or global/account changes',
		true,
	);
	h.check(
		'reservation, shared release and last-owner release have different consequences; a changed owner set requires fresh confirmation',
		true,
	);
}
