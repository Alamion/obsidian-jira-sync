import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parse, stringify } from 'yaml';

export async function run(h, { vaultPath }) {
	const group = 'Hierarchy fixture',
		base = 'Hierarchy fixture.base';
	const [parent, first, second] = ['Parent', 'First', 'Second'].map((name) => `${group}/${name}.md`);
	const paths = [parent, first, second];
	const texts = paths.map(
		(_, i) =>
			`---\nkey: FAMILY-${i + 1}\nsummary: ${['Parent', 'First child', 'Second child'][i]}\nstatus: ${['In Progress', 'Done', 'To Do'][i]}\n${i ? 'parent_key: FAMILY-1\n' : ''}---\n`,
	);
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const settings = await h.readSettings();
	const start = await h.ledger();
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(group)});
		for(const [p,n] of ${JSON.stringify(paths.map((p, i) => [p, texts[i]]))})await app.vault.create(p,n);
		return null;
	})()`);
	await h.waitFor(`${JSON.stringify(paths)}.every(p=>app.metadataCache.getCache(p)?.frontmatter?.status)`, 30000);
	const bindings = await h.evaluate(
		`${JSON.stringify(paths)}.map((p,i)=>({path:p,issueKey:'FAMILY-'+(i+1),fileCtime:app.vault.getFileByPath(p).stat.ctime,connectionId:${JSON.stringify(settings.connections[0].connectionId)}}))`,
	);
	const config = {
		schemaVersion: 2,
		viewId: 'hierarchy-fixture',
		mode: 'jira',
		columnsByProperty: {
			'note.status': ['To Do', 'In Progress', 'Done'].map((label, i) => ({
				id: `status-${i}`,
				label,
				collapsed: false,
				representedValues: [label],
			})),
		},
		unlistedPolicy: 'column',
		presentation: { subtaskMode: 'nested', cardLayout: { titleProperty: 'note.summary', blocks: [] } },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: bindings,
			meBindings: [],
			fieldTargets: [],
			routing: [],
			statusBindings: [],
		},
	};
	const document = {
		filters: { and: [`file.inFolder("${group}")`] },
		views: [
			{
				name: 'Hierarchy',
				type: 'jira-kanban',
				groupBy: { property: 'status', direction: 'ASC' },
				order: ['summary', 'status'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	await h.evaluate(`app.vault.create(${JSON.stringify(base)},${JSON.stringify(stringify(document))}).then(()=>null)`);
	await h.evaluate(`app.workspace.openLinkText(${JSON.stringify(base)},'',false).then(()=>null)`);
	const card = (p) => `.workspace-leaf.mod-active .jira-kanban-v2 .jira-kanban-card[data-path="${p}"]`;
	const children = card(parent) + ' > .jira-kanban-children > .jira-kanban-card';
	const order = `[...document.querySelectorAll(${JSON.stringify(children)})].map(el=>el.dataset.path)`;
	const saveSettled = () => h.waitFor(`!app.workspace.activeLeaf.view.controller.view.v2.placementQueue.active`);
	await h.waitFor(`(${order}).length===2`, 30000);
	const before = await h.evaluate(order),
		after = [...before].reverse();
	await h.gesture(card(before[0]), card(before[1]), {
		bodyDrag: true,
		targetEdge: 'bottom',
		beforeRelease: async () => {
			await h.waitFor(`!!document.querySelector('.jira-kanban-insertion-preview')`);
			const shot = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(dirname(vaultPath), 'hierarchy-before-drop.png'), Buffer.from(shot.data, 'base64'));
		},
	});
	const expected = JSON.stringify(after);
	await h.waitFor(`JSON.stringify(${order})===${JSON.stringify(expected)}`);
	await saveSettled();
	const saved = JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban);
	assert.deepEqual(
		saved.cardPlacement['note.status'].manualOrder['status-1'].map((n) => n.path),
		after,
	);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`JSON.stringify(${order})===${JSON.stringify(expected)}`);
	h.check('nested siblings reorder with a real drag and persist across restart', true);
	const menu = async (p, label) => {
		await h.waitFor(
			`!!app.workspace.activeLeaf.view.controller.view.v2.saveHost.readOrigin()&&!app.workspace.activeLeaf.view.controller.view.v2.placementQueue.active`,
			30000,
		);
		await h.click(card(p) + ' > .jira-kanban-card-heading [data-action="note-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!item)return false;item.dataset.hierarchyTest='1';return true;})()`,
		);
		await h.click('[data-hierarchy-test="1"]');
	};
	const expectSeparated = async (path, column, siblings) => {
		await h.waitFor(
			`document.querySelector(${JSON.stringify(card(path))})?.parentElement.classList.contains('jira-kanban-column-body')&&document.querySelector(${JSON.stringify(card(path))})?.closest('[data-column-id]').dataset.columnId===${JSON.stringify(column)}&&(${order}).length===${siblings}`,
		);
	};
	await menu(first, 'Show separately on this board');
	await expectSeparated(first, 'status-2', 1);
	await saveSettled();
	const separate = JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban);
	assert.deepEqual(separate.separatedSubtasks, [
		{
			child: { path: first, fileCtime: bindings[1].fileCtime },
			parent: { path: parent, fileCtime: bindings[0].fileCtime },
		},
	]);
	await h.saveLayout();
	await h.restart();
	await expectSeparated(first, 'status-2', 1);
	await menu(first, 'Show under parent on this board');
	await h.waitFor(`JSON.stringify(${order})===${JSON.stringify(expected)}`);
	await saveSettled();
	h.check('one child separates to its own status, survives restart and restores the prior sibling order', true);
	await menu(parent, 'Show subtasks separately on this board');
	await expectSeparated(first, 'status-2', 0);
	await expectSeparated(second, 'status-0', 0);
	await saveSettled();
	const shot = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(vaultPath), 'hierarchy-separated.png'), Buffer.from(shot.data, 'base64'));
	await menu(parent, 'Group subtasks under this card on this board');
	await h.waitFor(`JSON.stringify(${order})===${JSON.stringify(expected)}`);
	await saveSettled();
	assert.equal(JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban).separatedSubtasks, undefined);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 850,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(
		`localStorage.setItem('language','ru');document.body.classList.replace('theme-dark','theme-light')`,
	);
	await h.click(card(parent) + ' > .jira-kanban-card-heading [data-action="note-menu"]');
	await h.waitFor(
		`[...document.querySelectorAll('.menu-item')].some(el=>el.textContent.trim()==='Показывать подзадачи отдельно на этой доске')`,
	);
	const narrow = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(vaultPath), 'hierarchy-menu-ru-light-760.png'), Buffer.from(narrow.data, 'base64'));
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
	await h.evaluate(
		`localStorage.setItem('language','en');document.body.classList.replace('theme-light','theme-dark')`,
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	for (const [i, p] of paths.entries()) assert.equal(await h.readVault(p), texts[i]);
	assert.deepEqual(await h.ledger(), start);
	h.check('parent menu can separate and regroup all immediate children without note changes or Jira requests', true);
}
