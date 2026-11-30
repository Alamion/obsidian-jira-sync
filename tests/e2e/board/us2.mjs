import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { setTimeout as delay } from 'node:timers/promises';

/** Actual input drives every card interaction; fixture writes remain confined to this run's vault. */
export async function run(h, { jiraOrigin }) {
	const folder = 'us2-cards';
	const path = `${folder}/issue.md`;
	const basePath = 'US2 rich cards.base';
	const board = '.workspace-leaf.mod-active .jira-kanban';
	const card = `${board} [data-path=${JSON.stringify(path)}]`;
	const url = `${jiraOrigin}/us2/web`;
	const markdown = `${jiraOrigin}/us2/docs`;
	const summary = 'Long summary '.repeat(70);
	const fields = {
		key: 'US2-1',
		summary,
		status: 'To Do',
		issuetype: 'Task',
		priority: 'High',
		labels: ['first', 'second', 'long-label-'.repeat(80)],
		related: '[[Sibling|Relative note]]',
		web: url,
		docs: `[Documentation](${markdown})`,
		missing: null,
		long_url: `${jiraOrigin}/${'long-path'.repeat(150)}`,
		unsafe: '[Unsafe](javascript:alert(1))',
		links: [url, `[Documentation](${markdown})`, '[[Sibling|List note]]'],
	};
	const order = [
		'key',
		'summary',
		'issuetype',
		'priority',
		'labels',
		'related',
		'web',
		'docs',
		'missing',
		'long_url',
		'unsafe',
		'links',
	];
	await h.waitFor(`app.plugins.plugins['jira-sync']?.kanbanAvailability?.available === true`, 30000);
	const settings = await h.readSettings();
	const connection = settings.connections[0];
	const config = parse(await h.readVault('edge.base'));
	config.filters = { and: [`file.inFolder(${JSON.stringify(folder)})`, 'key != null'] };
	config.views[0].order = order;
	const options = JSON.parse(config.views[0].jiraKanban);
	options.connectionBindings = [{ path, issueKey: fields.key, connectionId: connection.connectionId }];
	config.views[0].jiraKanban = JSON.stringify(options);
	const notes = [
		[path, `---\n${stringify(fields)}---\nBody\n`],
		[`${folder}/Sibling.md`, '# Relative sibling'],
		['other-notes/Sibling.md', '# Wrong other-folder sibling'],
		[`${folder}/missing.md`, '---\nkey: US2-2\nstatus: To Do\n---\n'],
	];
	await h.evaluate(`(async () => {
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.createFolder('other-notes');
		for (const [path, text] of ${JSON.stringify(notes)}) { if (!app.vault.getAbstractFileByPath(path)) await app.vault.create(path, text); }
		await app.vault.create(${JSON.stringify(basePath)}, ${JSON.stringify(stringify(config))});
		return null;
	})()`);
	const openBoard = async () => {
		await h.evaluate(
			`(async () => { await app.workspace.openLinkText(${JSON.stringify(basePath)}, '', false); return null; })()`,
		);
		await h.waitFor(`document.querySelector(${JSON.stringify(card)})`, 30000);
	};
	await openBoard();
	const displayedOrder = () =>
		h.evaluate(
			`Array.from(document.querySelectorAll(${JSON.stringify(`${card} [data-property]`)}), el => el.dataset.property)`,
		);
	const expected = order.filter((id) => !['key', 'summary', 'missing'].includes(id)).map((id) => `note.${id}`);
	await h.waitFor(`document.querySelector(${JSON.stringify(`${card} [data-property="note.web"] a`)})`);
	assert.deepEqual(await displayedOrder(), expected);
	h.check('selected fields follow native order and exclude key/summary/typed null', true);
	h.check(
		'lists render each item and missing fields use no null/undefined text',
		await h.evaluate(`(() => {
		const el = document.querySelector(${JSON.stringify(card)});
		const missing = document.querySelector(${JSON.stringify(`${board} [data-path="${folder}/missing.md"]`)});
		return el.querySelectorAll('[data-property="note.labels"] li').length === 3 && !/null|undefined/.test(missing.textContent) && !el.querySelector('[data-property="note.missing"]');
	})()`),
	);
	// Record native note opening calls as well as the resolved file; no replacement opener is used.
	await h.evaluate(
		`(() => { window.__us2Opens = []; const original = app.workspace.openLinkText; window.__us2Restore = () => { app.workspace.openLinkText = original; }; app.workspace.openLinkText = function(...args) { window.__us2Opens.push(args); return original.apply(this, args); }; return null; })()`,
	);
	const reset = () => h.evaluate('window.__us2Opens.length = 0');
	const opens = () => h.evaluate('window.__us2Opens.slice()');
	await reset();
	await h.click(`${card} [data-property="note.related"] a`);
	await h.waitFor(`app.workspace.getActiveFile()?.path === ${JSON.stringify(`${folder}/Sibling.md`)}`);
	assert.equal((await opens()).length, 1);
	assert.equal((await opens())[0][1], path);
	h.check('actual wikilink click resolves the source-relative note exactly once', true);
	await openBoard();
	for (const [selector, destination] of [
		['[data-property="note.web"] a', url],
		['[data-property="note.docs"] a', markdown],
		['.jira-kanban-key', `${connection.jiraUrl.replace(/\/$/, '')}/browse/US2-1`],
		['[data-property="note.links"] li:first-child a', url],
	]) {
		await reset();
		await h.clearExternalDestinations();
		await h.click(`${card} ${selector}`);
		await h.waitFor('window.__boardExternalCapture.destinations.length > 0');
		assert.deepEqual(
			(await h.externalDestinations()).map((item) => item.destination),
			[destination],
		);
		assert.equal((await opens()).length, 0);
		h.check(`actual link click opens only ${selector}`, true);
	}
	const bounds = await h.evaluate(`(() => {
		const el = document.querySelector(${JSON.stringify(card)});
		const column = el.closest('.jira-kanban-column').getBoundingClientRect();
		const outside = Array.from(el.querySelectorAll('.jira-kanban-summary, .jira-kanban-field, li, a'))
			.map((node) => ({ node: node.className || node.tagName, left: node.getBoundingClientRect().left - column.left, right: node.getBoundingClientRect().right - column.right }))
			.filter((item) => item.left < 0 || item.right > 1);
		return {
			outside,
			scrollWidth: el.scrollWidth,
			clientWidth: el.clientWidth,
			title: el.querySelector('.jira-kanban-summary')?.title ?? null,
		};
	})()`);
	h.check(
		'long summary/list/URL bounds stay inside their column with full titles',
		bounds.outside.length === 0 && bounds.scrollWidth <= bounds.clientWidth + 1 && bounds.title === summary.trim(),
		JSON.stringify({ ...bounds, title: bounds.title?.slice(0, 40) }),
	);
	await reset();
	await h.click(`${card} [data-action="move-to"]`);
	assert.equal((await opens()).length, 0);
	await h.waitFor(`document.querySelector('.modal-container .modal')`);
	await h.click('.modal > :is(.modal-close-button,.modal-header-button)');
	await h.waitFor(`!document.querySelector('.modal-container .modal')`);
	await h.click(`${card} .jira-kanban-summary`);
	await h.waitFor(`app.workspace.getActiveFile()?.path === ${JSON.stringify(path)}`);
	assert.equal((await opens()).length, 1);
	assert.equal((await opens())[0][0], path);
	h.check('body click opens the exact card note once and Move to opens only its dialog', true);
	await openBoard();
	// Native property picker selection uses actual clicks; changing selection changes native order.
	await h.click('.workspace-leaf.mod-active .bases-toolbar-properties-menu .text-icon-button');
	const propertyRow = async (name) => {
		await h.waitFor(
			`(() => { const labels = Array.from(document.querySelectorAll('.menu label, .menu .bases-toolbar-menu-item, .menu .bases-property-list-item')); const el = labels.find(el => el.textContent.trim() === ${JSON.stringify(name)}); if (!el) return false; el.dataset.us2Property = 'target'; return true; })()`,
		);
		await h.click('[data-us2-property="target"]');
		await h.evaluate(
			`document.querySelectorAll('[data-us2-property]').forEach(el => delete el.dataset.us2Property)`,
		);
	};
	await propertyRow('issuetype');
	await h.waitFor(`!document.querySelector(${JSON.stringify(`${card} [data-property="note.issuetype"]`)})`);
	h.check('native property deselection removes the field from cards', true);
	await propertyRow('issuetype');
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
	const deadline = Date.now() + 10000;
	let saved;
	do {
		saved = parse(await h.readVault(basePath)).views[0].order;
		if (saved.at(-1)?.replace(/^note\./, '') === 'issuetype') break;
		if (Date.now() > deadline) throw new Error('Native property re-selection did not persist reordered fields');
		await delay(50);
	} while (true);
	const selected = await displayedOrder();
	assert.equal(selected.at(-1), 'note.issuetype');
	h.check('native property deselection/reselection changes and persists field order', true);
	await h.evaluate('window.__us2Restore(); delete window.__us2Restore; delete window.__us2Opens;');
	await h.restart();
	await openBoard();
	assert.deepEqual(await displayedOrder(), selected);
	assert.deepEqual(parse(await h.readVault(basePath)).views[0].order, saved);
	h.check('selected property order survives a full same-profile restart', true);
	await h.assertMutations(0);
}
