import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { setTimeout as delay } from 'node:timers/promises';

/** US1 uses real UI controls; vault mutations below are isolated live-note/external-edit fixtures. */
export async function run(h, { manifest }) {
	const dataset = manifest.datasets.edge;
	const included = dataset.paths.filter((path) => !path.endsWith('card-020.md'));
	const initialLedger = await h.ledger();
	const started = Date.now();
	const board = '.workspace-leaf.mod-active .jira-kanban';
	const cards = `${board} .jira-kanban-card`;
	const fill = async (selector, value) => {
		await h.waitFor(`document.querySelector(${JSON.stringify(selector)})`);
		await h.evaluate(
			`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`,
		);
	};
	const paths = () =>
		h.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(cards)}), el => el.dataset.path).sort()`);
	const conserved = async (expected) => {
		try {
			await h.waitFor(
				`(() => { const paths = Array.from(document.querySelectorAll(${JSON.stringify(cards)}), el => el.dataset.path); return paths.length === ${expected.length} && new Set(paths).size === paths.length && ${JSON.stringify(expected)}.every(p => paths.includes(p)); })()`,
			);
		} catch (error) {
			const actual = await h.evaluate(`(()=>{const view=app.workspace.activeLeaf.view.controller.view;return {
				paths:[...document.querySelectorAll(${JSON.stringify(cards)})].map(el=>el.dataset.path),
				source:view.data?.data?.map(entry=>entry.file.path),
				model:view.v2?.model?[...view.v2.model.sourcePaths]:null,
				warning:document.querySelector(${JSON.stringify(board)})?.textContent.slice(0,500)
			}})()`);
			throw new Error(error.message + '; conservation state=' + JSON.stringify(actual));
		}
		assert.deepEqual(await paths(), [...expected].sort());
	};
	const currentBase = 'US1 UI board.base';
	await h.waitFor(`app.plugins.plugins['jira-sync']?.kanbanAvailability?.available === true`, 30000);
	// Retained V1 rendering/source compatibility, not the retired creation wizard.
	// Current native-entry/product acceptance lives in v2-us1.mjs.
	const options = JSON.parse(parse(await h.readVault(dataset.base)).views[0].jiraKanban);
	options.fields.labels = 'note.tags';
	options.subtaskMode = 'nested';
	options.connectionBindings = [];
	options.columnsByProperty['note.status'] = ['To Do', 'In Progress', 'Review', 'Done', 'done', 'null'].map(
		(value, index) => ({ id: `column-${index}`, value, label: value, collapsed: false, wipLimit: null }),
	);
	const legacyFixture = {
		filters: { and: [`file.inFolder(${JSON.stringify(dataset.folder)})`, 'file.ext == "md"'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'US1 UI board',
				groupBy: { property: 'note.status', direction: 'ASC' },
				order: [
					'note.key',
					'note.summary',
					'note.status',
					'note.issuetype',
					'note.priority',
					'note.assignee',
					'note.tags',
				],
				jiraKanban: JSON.stringify(options),
			},
		],
	};
	await h.evaluate(
		`(async () => { await app.vault.create(${JSON.stringify(currentBase)}, ${JSON.stringify(stringify(legacyFixture))}); await app.workspace.openLinkText(${JSON.stringify(currentBase)}, '', false); return null; })()`,
	);
	await h.waitFor(`document.querySelector(${JSON.stringify(board)})`, 30000);
	// The saved legacy source includes every fixture note; native filters are exercised below.
	await conserved(dataset.paths);
	h.check('saved V1 board opens in under two minutes without the retired wizard', Date.now() - started < 120000);
	h.check(
		'empty workflow and both fallback columns are visible',
		await h.evaluate(
			`['Review','Unlisted','No value'].every(label => Array.from(document.querySelectorAll(${JSON.stringify(`${board} .jira-kanban-column`)})).some(el => el.dataset.label === label))`,
		),
	);
	h.check(
		'case-distinct columns remain separate',
		await h.evaluate(
			`['Done','done'].every(label => Array.from(document.querySelectorAll(${JSON.stringify(`${board} .jira-kanban-column`)})).some(el => el.dataset.label === label))`,
		),
	);
	const assigned = await h.evaluate(
		`Object.fromEntries(Array.from(document.querySelectorAll(${JSON.stringify(cards)}), el => [el.dataset.path, el.closest('.jira-kanban-column').dataset.label]))`,
	);
	for (const [number, label] of [
		[1, 'Unlisted'],
		[2, 'No value'],
		[3, 'No value'],
		[4, 'done'],
		[5, 'No value'],
		[6, 'null'],
		[10, 'Unlisted'],
	]) {
		assert.equal(assigned[`${dataset.folder}/card-${String(number).padStart(3, '0')}.md`], label);
	}
	h.check('unlisted, typed null, literal null, case and multi-value paths have correct buckets', true);
	h.check(
		'empty Review column retains a zero count',
		await h.evaluate(
			`document.querySelector(${JSON.stringify(`${board} [data-label="Review"] .jira-kanban-count`)})?.textContent === '0'`,
		),
	);
	h.check('opening the saved legacy board made no Jira requests', (await h.ledger()).length === initialLedger.length);
	const loadViewConfig = async () => parse(await h.readVault(currentBase)).views[0];
	const poll = async (predicate) => {
		const deadline = Date.now() + 10000;
		while (!(await predicate())) {
			if (Date.now() > deadline) throw new Error('Saved Base configuration did not reach expected state');
			await delay(50);
		}
	};
	await h.click(`${board} [data-action="columns"]`);
	await h.click('.jira-kanban-columns [data-column-id="column-2"] [data-action="up"]');
	await h.click('.jira-kanban-columns [data-column-id="column-0"] [data-action="collapse"]');
	await h.click('.jira-kanban-columns [data-action="close"]');
	await h.waitFor(
		`document.querySelector(${JSON.stringify(`${board} [data-column-id="column-0"]`)})?.classList.contains('is-collapsed')`,
	);
	h.check(
		'collapse retains a visible header and count',
		await h.evaluate(
			`Boolean(document.querySelector(${JSON.stringify(`${board} [data-column-id="column-0"] .jira-kanban-count`)}))`,
		),
	);
	await h.click(`${board} [data-column-id="column-0"] [data-action="toggle"]`);
	await conserved(dataset.paths);
	// Use a separate table fixture to verify selection of the registered native view layout.
	const nativeBase = 'US1 native selection.base';
	const fixture = parse(await h.readVault(dataset.base));
	fixture.views[0].type = 'table';
	await h.evaluate(
		`(async () => { await (app.vault.create(${JSON.stringify(nativeBase)}, ${JSON.stringify(stringify(fixture))})); return null; })()`,
	);
	await h.evaluate(
		`(async () => { await (app.workspace.openLinkText(${JSON.stringify(nativeBase)}, '', false)); return null; })()`,
	);
	await h.waitFor(`document.querySelector('.workspace-leaf.mod-active .bases-table')`);
	await h.click('.workspace-leaf.mod-active .bases-toolbar-views-menu .text-icon-button');
	await h.click('.menu.bases-toolbar-views-menu .bases-toolbar-menu-item.mod-active .bases-toolbar-menu-item-icon');
	await h.click('.menu.bases-toolbar-views-menu .view-config-menu .combobox-button');
	const clickSuggestion = async (text) => {
		await h.waitFor(`(() => {
			const el = Array.from(document.querySelectorAll('.combobox .suggestion-title')).find(el => el.getBoundingClientRect().width && el.textContent.trim() === ${JSON.stringify(text)});
			if (!el) return false; el.dataset.us1Target = 'yes'; return true;
		})()`);
		await h.click('[data-us1-target="yes"]');
		await h.evaluate(`document.querySelectorAll('[data-us1-target]').forEach(el => delete el.dataset.us1Target)`);
	};
	await clickSuggestion('Jira Kanban');
	await h.click('.menu.bases-toolbar-views-menu .close-icon');
	await h.waitFor(`document.querySelector(${JSON.stringify(board)})`);
	await conserved(included);
	h.check('native table view selector can select Jira Kanban', true);
	const donePaths = () =>
		h.evaluate(
			`Array.from(document.querySelectorAll(${JSON.stringify(`${board} [data-label="Done"] .jira-kanban-card`)}), el => el.dataset.path)`,
		);
	const ascending = await donePaths();
	await h.click('.workspace-leaf.mod-active .bases-toolbar-sort-menu .text-icon-button');
	await h.click('.menu.bases-toolbar-sort-menu .bases-sort-container .bases-sort-direction');
	await h.click('.combobox .suggestion-item:not(:has(.mod-checked))');
	const descending = [...ascending].reverse();
	await h.waitFor(
		`JSON.stringify(Array.from(document.querySelectorAll(${JSON.stringify(`${board} [data-label="Done"] .jira-kanban-card`)}), el => el.dataset.path)) === ${JSON.stringify(JSON.stringify(descending))}`,
	);
	h.check('native descending sort is honored inside columns', descending.length > 1);
	const separateGrouping = await h.evaluate(
		`!!document.querySelector('.workspace-leaf.mod-active .bases-toolbar-group-menu')`,
	);
	const groupControl = separateGrouping
		? '.menu.bases-toolbar-group-menu .bases-sort-property'
		: '.menu.bases-toolbar-sort-menu .bases-groupby-container .bases-sort-property';
	const openSortMenu = async () => {
		if (!(await h.evaluate(`!!document.querySelector(${JSON.stringify(groupControl)})`)))
			await h.click(
				`.workspace-leaf.mod-active .bases-toolbar-${separateGrouping ? 'group' : 'sort'}-menu .text-icon-button`,
			);
	};
	// Grouping lives in the native Sort menu on current hosts.
	await openSortMenu();
	await h.click(groupControl);
	await clickSuggestion('assignee');
	await h.waitFor(`document.querySelector(${JSON.stringify(board)})?.dataset.groupProperty === 'note.assignee'`);
	await conserved(included);
	await openSortMenu();
	await h.click(groupControl);
	await clickSuggestion('status');
	await h.waitFor(`document.querySelector(${JSON.stringify(board)})?.dataset.groupProperty === 'note.status'`);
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
	await conserved(included);
	h.check('native grouping changes preserve all included paths', true);
	// Change grouping through the property control; definitions are independent and restored on return.
	await h.click(`${board} [data-action="columns"]`);
	await fill('.jira-kanban-columns [name="group-property"]', 'note.assignee');
	await h.click('.jira-kanban-columns [data-action="apply-group"]');
	await h.click('.jira-kanban-columns [data-action="close"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(board)})?.dataset.groupProperty === 'note.assignee'`);
	await conserved(included);
	await h.click(`${board} [data-action="columns"]`);
	await fill('.jira-kanban-columns [name="group-property"]', 'note.status');
	await h.click('.jira-kanban-columns [data-action="apply-group"]');
	await h.click('.jira-kanban-columns [data-action="close"]');
	await h.waitFor(`document.querySelector(${JSON.stringify(board)})?.dataset.groupProperty === 'note.status'`);
	await conserved(included);
	h.check('property changes preserve conservation', true);
	const edited = included[0];
	await h.evaluate(
		`(async () => { await (app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(edited)}), fm => { fm.summary = 'US1 live edit'; fm.status = 'Done'; })); return null; })()`,
	);
	await h.waitFor(
		`Array.from(document.querySelectorAll(${JSON.stringify(cards)})).some(el => el.dataset.path === ${JSON.stringify(edited)} && el.textContent.includes('US1 live edit') && el.closest('.jira-kanban-column').dataset.label === 'Done')`,
	);
	const added = `${dataset.folder}/us1-added.md`;
	const renamed = `${dataset.folder}/us1-renamed.md`;
	await h.evaluate(
		`(async () => { await (app.vault.create(${JSON.stringify(added)}, ${JSON.stringify('---\nkey: US1-NEW\nsummary: Added live\nstatus: Done\n---\n')})); return null; })()`,
	);
	await conserved([...included, added]);
	await h.evaluate(
		`(async () => { await (app.vault.rename(app.vault.getFileByPath(${JSON.stringify(added)}), ${JSON.stringify(renamed)})); return null; })()`,
	);
	await conserved([...included, renamed]);
	await h.evaluate(
		`(async () => { await (app.vault.delete(app.vault.getFileByPath(${JSON.stringify(renamed)}))); return null; })()`,
	);
	await conserved(included);
	h.check('edit/add/rename/delete update the open board', true);
	// External Base edits exercise conservative warnings and the legacy completeness barrier.
	const legacy = parse(await h.readVault(nativeBase));
	legacy.views[0].type = 'jira-kanban';
	legacy.views[0].groupOrder = ['Done'];
	await h.evaluate(
		`(async () => { await (app.vault.modify(app.vault.getFileByPath(${JSON.stringify(nativeBase)}), ${JSON.stringify(stringify(legacy))})); return null; })()`,
	);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(`${board} .jira-kanban-warning`)})?.textContent.includes('groupOrder')`,
	);
	await conserved(included);
	await h.waitFor(
		`(async()=>!(await app.vault.read(app.vault.getFileByPath(${JSON.stringify(nativeBase)}))).includes('groupOrder:'))()`,
	);
	h.check('legacy groupOrder reset warns and restores all paths', true);
	const invalid = parse(await h.readVault(nativeBase));
	invalid.views[0].type = 'jira-kanban';
	invalid.views[0].jiraKanban = '{';
	await h.evaluate(
		`(async () => { await (app.vault.modify(app.vault.getFileByPath(${JSON.stringify(nativeBase)}), ${JSON.stringify(stringify(invalid))})); return null; })()`,
	);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(`${board} .jira-kanban-v2 .jira-kanban-warning`)})?.textContent.includes('configuration')`,
	);
	// A malformed edit is now handled by the fail-closed V2 surface, not the old
	// V1 fallback renderer. Preserve the complete source, but retire stale cards.
	assert.equal(await h.evaluate(`document.querySelectorAll(${JSON.stringify(cards)}).length`), 0);
	const opaquePaths = await h.evaluate(
		`[...app.workspace.activeLeaf.view.controller.view.v2.snapshot.cards.keys()].sort()`,
	);
	assert.deepEqual(opaquePaths, [...included].sort());
	assert.equal(parse(await h.readVault(nativeBase)).views[0].jiraKanban, '{');
	h.check('invalid raw configuration retains the full source and opaque bytes while retiring stale V1 cards', true);
	await h.evaluate(
		`(async () => { await (app.workspace.openLinkText(${JSON.stringify(currentBase)}, '', false)); return null; })()`,
	);
	await conserved(dataset.paths);
	await h.click(`${board} [data-column-id="column-0"] [data-action="toggle"]`);
	await h.waitFor(
		`document.querySelector(${JSON.stringify(`${board} [data-column-id="column-0"]`)})?.classList.contains('is-collapsed')`,
	);
	await poll(async () => {
		const view = await loadViewConfig();
		const config = JSON.parse(view.jiraKanban);
		return (
			config.columnsByProperty['note.status'][1].value === 'Review' &&
			config.columnsByProperty['note.status'][0].collapsed
		);
	});
	const saved = await loadViewConfig();
	assert.equal(JSON.parse(saved.jiraKanban).fields.labels, 'note.tags');
	h.check('setup tags alias persists without changing notes', true);
	await h.restart();
	await h.evaluate(
		`(async () => { await (app.workspace.openLinkText(${JSON.stringify(currentBase)}, '', false)); return null; })()`,
	);
	await conserved(dataset.paths);
	assert.deepEqual(await loadViewConfig(), saved);
	h.check('column order and complete view config survive full restart', true);
	h.check(
		'collapsed header survives full restart',
		await h.evaluate(
			`document.querySelector(${JSON.stringify(`${board} [data-column-id="column-0"]`)})?.classList.contains('is-collapsed')`,
		),
	);
	h.check('the entire read-only session made no Jira requests', (await h.ledger()).length === initialLedger.length);
	await h.assertMutations(0);
	h.check('opening, local controls and restart make zero Jira writes', true);
}
