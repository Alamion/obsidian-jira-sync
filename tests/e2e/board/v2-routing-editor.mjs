import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createSuite } from './us3-common.mjs';
import { setTimeout as wait } from 'node:timers/promises';

export const fixtures = ['us3-service'];
export async function run(h, context) {
	const s = await createSuite(h, context, 'v2-routing-editor', 'us3-service');
	const a = s.cards[0],
		b = s.cards.find((card) => card.account.connectionId !== a.account.connectionId);
	assert(b);
	const cards = [a, b],
		path = 'V2 routing editor.base';
	const template = parse(await h.readVault('moves.base')),
		legacy = JSON.parse(template.views[0].jiraKanban);
	const stamps = await h.evaluate(
		`${JSON.stringify(cards)}.map(note=>app.vault.getFileByPath(note.path).stat.ctime)`,
	);
	const config = {
		schemaVersion: 2,
		viewId: 'routing-editor-acceptance',
		mode: 'jira',
		columnsByProperty: {
			'note.status': ['To Do', 'In Progress', 'Review', 'Done'].map((value, index) => ({
				id: `route-${index}`,
				label: value,
				representedValues: [value],
				collapsed: false,
			})),
		},
		unlistedPolicy: 'column',
		presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: cards.map((note, index) => ({
				path: note.path,
				fileCtime: stamps[index],
				issueKey: note.key,
				connectionId: note.account.connectionId,
			})),
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const base = {
		filters: { and: ['file.inFolder("v2-routing-editor-cards")'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Routing editor',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'status', 'key'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		modal = '.jira-kanban-settings-v2',
		editor = '.jira-kanban-routing-editor';
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===${s.cards.length}`,
		30000,
	);
	const original = await h.readVault(path),
		bytes = await Promise.all(cards.map((note) => h.readVault(note.path)));
	const settings = await h.readSettings(),
		ledgerOffset = (await h.ledger()).length;
	const change = async (selector, value) =>
		h.evaluate(
			`(()=>{const el=document.querySelector(${JSON.stringify(editor + ' ' + selector)});if(!el)throw new Error('Missing routing control '+${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));return null;})()`,
		);
	const open = async (locale = 'en', collapsedShot) => {
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.openRoutingSettings='true';return true;})()`,
		);
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await h.click('[data-open-routing-settings]');
		await h.waitFor(`document.querySelector(${JSON.stringify(modal)})`);
		const header = modal + ' [data-section="routing"] > .jira-collapsible-header';
		await h.waitFor(`document.querySelector('${header}')?.getAttribute('aria-expanded')==='false'`);
		if (collapsedShot) {
			await h.evaluate(`document.querySelector('${header}').scrollIntoView({block:'center'})`);
			await shot(collapsedShot);
		}
		await h.click(header);
	};
	const cancel = async () => {
		await h.click(modal + ' [data-action="cancel-board-settings"]');
		await h.waitFor(`!document.querySelector(${JSON.stringify(modal)})`);
		await h.evaluate(`localStorage.setItem('language','en')`);
	};
	const expand = async (id) => {
		const selector = editor + ` [data-routing-section="${id}"] > .jira-collapsible-header`;
		if (
			await h.evaluate(
				`document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-expanded')==='false'`,
			)
		)
			await h.click(selector);
	};
	const load = async (account) => {
		await change('[data-routing-account]', account);
		await h.click(editor + ' [data-action="load-routing-metadata"]');
		await h.waitFor(`document.querySelectorAll(${JSON.stringify(editor + ' datalist option')}).length>0`, 20000);
		return h.evaluate(
			`(()=>{const lists=[...document.querySelectorAll(${JSON.stringify(editor + ' datalist')})];return {status:lists.find(el=>el.id.endsWith('-statuses')).querySelector('option[label="Done"]')?.value,transition:[...lists.find(el=>el.id.endsWith('-transitions')).querySelectorAll('option')].find(el=>el.label.includes('Done'))?.value,type:lists.find(el=>el.id.endsWith('-types')).querySelector('option')?.value};})()`,
		);
	};
	const bind = async (id) => {
		await expand('bindings');
		await expand('add-binding');
		const value = await h.evaluate(
			`[...document.querySelector(${JSON.stringify(editor + ' [data-routing-value]')}).options].find(option=>option.textContent.startsWith('Done ·')).value`,
		);
		await change('[data-routing-value]', value);
		await change('[data-routing-field="status-id"]', id);
		await h.click(editor + ' [data-action="add-status-binding"]');
	};
	const addRule = async ({ status = '', type = '', transition = '' } = {}) => {
		await expand('rules');
		await expand('add-rule');
		await change('[data-new-routing-rule] [data-routing-column]', 'route-3');
		for (const [field, value] of [
			['destination-id', status],
			['issue-type-id', type],
			['transition-id', transition],
		])
			await change(`[data-new-routing-rule] [data-routing-field="${field}"]`, value);
		await h.click(editor + ' [data-action="add-routing-rule"]');
	};
	const count = (selector) =>
		h.evaluate(`document.querySelectorAll(${JSON.stringify(editor + ' ' + selector)}).length`);
	const shot = async (name) => {
		const result = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(context.vaultPath), name + '.png'), Buffer.from(result.data, 'base64'));
	};
	await open();
	await change('[data-routing-account]', a.account.connectionId);
	assert.equal((await h.ledger()).length, ledgerOffset);
	const hints = await load(a.account.connectionId);
	assert(hints.status && hints.transition && hints.type);
	assert.equal((await h.ledger()).length - ledgerOffset, 2);
	await bind(hints.status);
	await bind(hints.status);
	assert.equal(await count('[data-status-binding]'), 1);
	assert(
		(await h.evaluate(`document.querySelector(${JSON.stringify(editor)}).textContent`)).includes(
			'already have a binding',
		),
	);
	await addRule({ status: hints.status });
	await addRule({ status: hints.status });
	assert.equal(await count('[data-routing-rule]'), 1);
	assert(
		(await h.evaluate(`document.querySelector(${JSON.stringify(editor)}).textContent`)).includes('Only one rule'),
	);
	await addRule({ type: hints.type, transition: hints.transition });
	assert.equal(await count('[data-routing-rule]'), 2);
	await expand('bindings');
	await h.click(editor + ' [data-status-binding] .extra-setting-button');
	assert.equal(await count('[data-status-binding]'), 1);
	assert(
		await h.evaluate(`document.querySelector('${editor}').textContent.includes('Change or remove the rule first')`),
	);
	await shot('routing-dependency');
	await h.assertVaultUnchanged(path, original);
	h.check(
		'explicit GET-only reference metadata supplies canonical IDs; draft add rejects duplicates and permits exact-type precedence without persisting or inferring bindings',
		true,
	);
	await h.click(editor + ' [data-routing-rule="0"] > .jira-collapsible-header');
	await change('[data-routing-rule="0"] [data-routing-field="destination-id"]', 'not-a-member');
	await h.click(modal + ' [data-action="apply-board-settings"]');
	assert(await h.evaluate(`!!document.querySelector(${JSON.stringify(modal)})`));
	await h.assertVaultUnchanged(path, original);
	assert(
		(await h.evaluate(`document.querySelector(${JSON.stringify(modal)}).textContent`)).includes(
			'target status must belong',
		),
	);
	await change('[data-routing-rule="0"] [data-routing-field="destination-id"]', hints.status);
	await shot('routing-editor-invalid-corrected-dark');
	await change('[data-routing-account]', b.account.connectionId);
	assert.equal(await count('datalist option'), 0);
	const hintsB = await load(b.account.connectionId);
	await bind(hintsB.status);
	await addRule({ status: hintsB.status });
	await cancel();
	await h.assertVaultUnchanged(path, original);
	h.check(
		'invalid target membership blocks Apply; account changes discard prior hints, and cancelling both accounts leaves saved view bytes untouched',
		true,
	);
	await open();
	const hintsSaved = await load(a.account.connectionId);
	await bind(hintsSaved.status);
	await addRule({ status: hintsSaved.status });
	await h.click(modal + ' [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector(${JSON.stringify(modal)})`, 20000);
	const saved = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
	assert.deepEqual(saved.jira.statusBindings, [
		{ connectionId: a.account.connectionId, localValue: 'Done', statusId: hintsSaved.status },
	]);
	assert.deepEqual(saved.jira.routing, [
		{ columnId: 'route-3', connectionId: a.account.connectionId, statusId: hintsSaved.status },
	]);
	const protectedBase = parse(original),
		actual = parse(await h.readVault(path));
	protectedBase.views[0].jiraKanban = actual.views[0].jiraKanban;
	assert.deepEqual(actual, protectedBase);
	await h.restart();
	await h.evaluate(`(async()=>{await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`);
	await h.waitFor(`document.querySelector(${JSON.stringify(surface)})`, 30000);
	assert.deepEqual(JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).jira.routing, saved.jira.routing);
	h.check(
		'only verified Apply saves routing to the exact view, preserves native source configuration and survives a physical restart',
		true,
	);
	await open();
	await load(a.account.connectionId);
	assert((await count('datalist option')) > 0);
	const beforeFailure = await h.readVault(path);
	const readOffset = (await h.ledger()).length;
	await h.click(editor + ' [data-action="load-routing-metadata"]');
	const deadline = Date.now() + 5000;
	while ((await h.ledger()).length === readOffset) {
		if (Date.now() > deadline) throw new Error('Reference GET never reached fixture ledger');
		await wait(20);
	}
	const oldUsername = await h.evaluate(
		`(()=>{const connection=app.plugins.plugins['jira-sync'].settings.connections.find(connection=>connection.connectionId===${JSON.stringify(a.account.connectionId)});const name=connection.username;connection.username=name+'-changed';return name;})()`,
	);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(editor)})?.textContent.includes('could not be safely loaded')`,
		20000,
	);
	assert.equal(await count('datalist option'), 0);
	await h.evaluate(
		`app.plugins.plugins['jira-sync'].settings.connections.find(connection=>connection.connectionId===${JSON.stringify(a.account.connectionId)}).username=${JSON.stringify(oldUsername)}`,
	);
	await cancel();
	await h.assertVaultUnchanged(path, beforeFailure);
	assert((await h.ledger()).slice(readOffset).every((row) => row.method === 'GET'));
	h.check(
		'an account identity edit during GET rejects stale metadata without publishing suggestions or changing the saved draft',
		true,
	);
	await open();
	await h.click(modal + ' [data-section="columns"] > .jira-collapsible-header');
	await h.click(modal + ' [data-column-id="route-3"] [data-action="edit-column-routing"]');
	await change('[data-routing-account]', a.account.connectionId);
	assert.equal(
		await h.evaluate(`document.querySelector(${JSON.stringify(editor + ' [data-routing-column]')}).value`),
		'route-3',
	);
	await h.click(modal + ' [data-column-id="route-3"] [data-action="remove-column"]');
	assert.equal(await count('[data-routing-rule]'), 0);
	await cancel();
	await h.assertVaultUnchanged(path, beforeFailure);
	h.check(
		'column shortcut reuses the same routing form; removing a status column cleans only draft rules and cancellation restores the saved configuration',
		true,
	);
	for (const [locale, theme, width, height] of [
		['en', 'dark', 1440, 1000],
		['ru', 'dark', 1440, 1000],
		['en', 'light', 520, 800],
		['ru', 'light', 520, 800],
	]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}')`,
		);
		await open(locale, `routing-collapsed-${locale}-${theme}-${width}`);
		await change('[data-routing-account]', a.account.connectionId);
		await expand('bindings');
		await expand('rules');
		await h.evaluate(
			`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}');document.querySelector('[data-section="routing"]').scrollIntoView({block:'start'})`,
		);
		await h.waitFor(
			`document.querySelector('.jira-kanban-settings-modal').getBoundingClientRect().bottom<=innerHeight`,
		);
		const fit = await h.evaluate(
			`(()=>{const modal=document.querySelector('.jira-kanban-settings-modal'),content=modal.querySelector('.modal-content');return {client:content.clientWidth,scroll:content.scrollWidth};})()`,
		);
		assert(fit.scroll <= fit.client + 1, JSON.stringify(fit));
		await shot(`routing-editor-${locale}-${theme}-${width}`);
		await expand('add-rule');
		await h.evaluate(`document.querySelector('[data-routing-section="add-rule"]').scrollIntoView({block:'start'})`);
		await shot(`routing-editor-${locale}-${theme}-${width}-rule-form`);
		await h.evaluate(
			`document.querySelector('[data-action="apply-board-settings"]').scrollIntoView({block:'end'})`,
		);
		assert(
			await h.evaluate(
				`(()=>{const button=document.querySelector('[data-action="apply-board-settings"]'),rect=button.getBoundingClientRect();return rect.top>=0&&rect.bottom<=innerHeight;})()`,
			),
		);
		await cancel();
		await h.client.send('Emulation.clearDeviceMetricsOverride');
		await h.evaluate(`document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`);
	}
	await open();
	await change('[data-routing-account]', a.account.connectionId);
	await expand('rules');
	await h.click(editor + ' [data-action="remove-routing-rule"]');
	await expand('bindings');
	await h.click(editor + ' [data-status-binding] .extra-setting-button');
	await h.click(modal + ' [data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('${modal}')`, 20000);
	const automatic = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
	assert.deepEqual(automatic.jira.statusBindings, []);
	assert.deepEqual(automatic.jira.routing, []);
	h.check(
		'dependent binding deletion is blocked until its rule is removed; Apply returns to automatic matching',
		true,
	);
	const noColumns = structuredClone(base),
		emptyConfig = structuredClone(config),
		emptyPath = 'V2 routing no columns.base';
	emptyConfig.viewId = 'routing-empty-columns';
	emptyConfig.columnsByProperty = {};
	noColumns.views[0].name = 'No status columns';
	noColumns.views[0].jiraKanban = JSON.stringify(emptyConfig);
	const emptyOffset = (await h.ledger()).length;
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(emptyPath)},${JSON.stringify(stringify(noColumns))});await app.workspace.openLinkText(${JSON.stringify(emptyPath)},'',false);return null;})()`,
	);
	await h.waitFor(`document.querySelector(${JSON.stringify(surface)})`, 30000);
	await open();
	await change('[data-routing-account]', a.account.connectionId);
	await expand('rules');
	await expand('add-rule');
	assert(
		(await h.evaluate(`document.querySelector(${JSON.stringify(editor)}).textContent`)).includes(
			'No columns are configured',
		),
	);
	assert(await h.evaluate(`document.querySelector('[data-action="add-routing-rule"]').disabled`));
	await shot('routing-editor-empty-columns');
	await cancel();
	assert.equal((await h.ledger()).length, emptyOffset);
	h.check(
		'a view without status columns explains the prerequisite and disables rule creation without creating columns or requesting Jira',
		true,
	);
	const requests = (await h.ledger()).slice(ledgerOffset);
	assert(requests.every((row) => row.method === 'GET' && row.path.includes('/issue/')));
	for (const [index, note] of cards.entries()) await h.assertVaultUnchanged(note.path, bytes[index]);
	const finalSettings = await h.readSettings();
	assert.deepEqual(finalSettings.pendingKanbanSync, settings.pendingKanbanSync);
	assert.deepEqual(finalSettings.outdatedKanbanStatus, settings.outdatedKanbanStatus);
	assert.deepEqual(finalSettings.kanbanDefaults, settings.kanbanDefaults);
	h.check(
		'native EN/RU dark/narrow routing controls stay within the modal; all reference requests are issue GETs and note bytes/global defaults/recovery stores remain unchanged',
		true,
	);
}
