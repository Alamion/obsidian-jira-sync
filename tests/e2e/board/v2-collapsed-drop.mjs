import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { run as withJiraBoard } from './v2-us3.mjs';
import { mutations } from './us3-common.mjs';

export async function run(h, context) {
	const { vaultPath } = context;
	const initialDark = await h.evaluate(`document.body.classList.contains('theme-dark')`);
	const plugin = `app.plugins.plugins['jira-sync']`;
	const view = 'app.workspace.activeLeaf.view.controller.view';
	const base = 'Collapsed drop.base',
		folder = 'collapsed-drop-cards';
	const source = `${folder}/Source.md`,
		sibling = `${folder}/Existing.md`;
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'collapsed-drop-native',
		mode: 'local',
		columnsByProperty: {
			'note.stage': [
				{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: true },
			],
		},
		unlistedPolicy: 'column',
		columnPresentation: {},
		cardPlacement: {},
		presentation: { cardLayout: { titleProperty: 'file.name', blocks: [] } },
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
	const offset = (await h.ledger()).length;
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(source)},'---\\nstage: Todo\\n---\\nKeep source body.\\n');
		await app.vault.create(${JSON.stringify(sibling)},'---\\nstage: Done\\n---\\nKeep existing body.\\n');
		await app.vault.create(${JSON.stringify(base)},${JSON.stringify(
			stringify({
				filters: { and: [`file.inFolder("${folder}")`] },
				views: [
					{
						type: 'jira-kanban',
						name: 'collapsed-drop-native',
						groupBy: { property: 'stage', direction: 'ASC' },
						order: ['file.name', 'stage'],
						jiraKanban: JSON.stringify(config),
					},
				],
			}),
		)});
		return null;
	})()`);
	await h.waitFor(`app.metadataCache.getCache(${JSON.stringify(sibling)})?.frontmatter?.stage==='Done'`);
	await h.evaluate(`app.workspace.openLinkText(${JSON.stringify(base)},'',false).then(()=>null)`);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	const column = (id) => surface + ` [data-column-id="${id}"]`;
	const card = surface + ` .jira-kanban-card[data-path="${source}"]`;
	const savedConfig = () => `JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}')`;
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const top = () =>
		`${savedConfig()}.cardPlacement?.['note.stage']?.manualOrder?.done?.[0]?.path===${JSON.stringify(source)}`;
	try {
		await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(`(()=>{
			const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Reserve grouping property for local moves');
			if(!item)return false;item.dataset.collapsedReserve='';return true;
		})()`);
		await h.click('[data-collapsed-reserve]');
		await h.click('[data-action="confirm-local-property"]');
		await h.waitFor(
			`!document.querySelector('.jira-kanban-local-property')&&${view}.v2.canLocalDrag(${JSON.stringify(source)})`,
		);
		await h.gesture(card, column('done') + ' header', {
			bodyDrag: true,
			permissionExpression: `document.querySelector(${JSON.stringify(column('done'))})?.dataset.permission==='allowed'`,
			onReady: async () => {
				assert(
					await h.evaluate(
						`document.querySelector(${JSON.stringify(column('done'))}).classList.contains('is-collapsed')`,
					),
				);
				await shot('collapsed-drop-allowed-dark');
			},
		});
		await h.waitFor(`app.metadataCache.getCache(${JSON.stringify(source)})?.frontmatter?.stage==='Done'`);
		await h.waitFor(top(), 15000);
		assert(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(column('done'))}).classList.contains('is-collapsed')`,
			),
		);
		await shot('collapsed-drop-confirmed-dark');
		await h.click(column('done') + ' [data-action="toggle-column"]');
		await h.waitFor(
			`${savedConfig()}.columnsByProperty?.['note.stage']?.find(c=>c.id==='done')?.collapsed===false`,
		);
		assert.equal(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(column('done') + ' .jira-kanban-column-body > .jira-kanban-card')}).dataset.path`,
			),
			source,
		);
		h.check(
			'physical local drop onto collapsed rail preserves collapse and saves first position before expansion',
			true,
		);
		const existingBefore = await h.readVault(sibling);
		await h.evaluate(`(()=>{
			const v=${view},c=JSON.parse(v.config.get('jiraKanban'));
			c.mode='jira';c.columnsByProperty['note.stage'].find(c=>c.id==='todo').collapsed=true;
			v.config.set('jiraKanban',JSON.stringify(c));return null;
		})()`);
		await h.waitFor(
			`${savedConfig()}.mode==='jira'&&document.querySelector(${JSON.stringify(column('todo'))})?.classList.contains('is-collapsed')`,
		);
		const before = await h.readVault(source);
		await h.gesture(card, column('todo') + ' header', {
			bodyDrag: true,
			permissionExpression: `document.querySelector(${JSON.stringify(column('todo'))})?.dataset.permission==='allowed'`,
		});
		await h.waitFor(
			`${savedConfig()}.cardPlacement?.['note.stage']?.ordinaryColumns?.some(c=>c.path===${JSON.stringify(source)}&&c.columnId==='todo')`,
			15000,
		);
		await h.assertVaultUnchanged(source, before);
		await h.assertVaultUnchanged(sibling, existingBefore);
		assert(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(column('todo'))}).classList.contains('is-collapsed')`,
			),
		);
		await h.evaluate(`document.body.classList.replace('theme-dark','theme-light')`);
		await h.evaluate(`app.workspace.leftSplit?.collapse();app.workspace.rightSplit?.collapse()`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 820,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await shot('collapsed-drop-ordinary-light-narrow');
		assert.equal((await h.ledger()).length, offset);
		h.check(
			'ordinary note drop onto empty collapsed column persists board placement only, without note/Jira writes',
			true,
		);
	} finally {
		await h.evaluate(
			`(async()=>{await ${plugin}.propertyOwnership.release('stage',{basePath:${JSON.stringify(base)},viewId:'collapsed-drop-native'});return null;})()`,
		);
		await h.client.send('Emulation.clearDeviceMetricsOverride');
		await h.evaluate(
			`document.body.classList.toggle('theme-dark',${initialDark});document.body.classList.toggle('theme-light',${!initialDark})`,
		);
	}
	await withJiraBoard(
		h,
		context,
		async ({ s, item, offers, workflow, view, surface, card, shot, cancel, initial, base }) => {
			const ordinary = 'v2-collapsed-jira-cards/ordinary.md';
			await workflow([offers[3], { ...offers[3], id: 'other-done', name: 'Alternative Done' }]);
			await h.evaluate(`(()=>{
			const v=${view},c=JSON.parse(v.config.get('jiraKanban'));
			c.columnsByProperty['note.status'].find(c=>c.id==='finished').collapsed=true;
			c.cardPlacement['note.status'].ordinaryColumns=[{path:${JSON.stringify(ordinary)},fileCtime:app.vault.getFileByPath(${JSON.stringify(ordinary)}).stat.ctime,columnId:'finished'}];
			v.config.set('jiraKanban',JSON.stringify(c));return null;
		})()`);
			await h.waitFor(
				`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').columnsByProperty?.['note.status']?.find(c=>c.id==='finished')?.collapsed===true`,
			);
			const target = surface + ' [data-column-id="finished"]';
			const offset = (await h.ledger()).length;
			const gesture = () =>
				h.gesture(card, target + ' header', {
					bodyDrag: true,
					permissionExpression: `document.querySelector(${JSON.stringify(target)})?.dataset.permission==='allowed'`,
				});
			await gesture();
			await h.waitFor(`!!document.querySelector('.jira-kanban-move [data-transition-id="to-4"]')`);
			await shot('collapsed-jira-choices-dark');
			await cancel();
			await h.assertVaultUnchanged(item.path, initial);
			assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
			await gesture();
			await h.waitFor(`!!document.querySelector('.jira-kanban-move [data-transition-id="to-4"]')`);
			await h.click('.jira-kanban-move [data-transition-id="to-4"]');
			await h.waitFor(`!document.querySelector('.jira-kanban-move')`, 30000);
			await h.waitFor(
				`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').cardPlacement?.['note.status']?.manualOrder?.finished?.[0]?.path===${JSON.stringify(item.path)}`,
				30000,
			);
			assert(
				await h.evaluate(
					`document.querySelector(${JSON.stringify(target)}).classList.contains('is-collapsed')`,
				),
			);
			await shot('collapsed-jira-confirmed-dark');
			assert.equal(mutations((await h.ledger()).slice(offset)).length, 1);
			assert.equal((await s.remote(item)).fields.status.id, '4');
			await h.saveLayout();
			const saved = await h.readVault(base);
			await h.restart();
			await h.assertVaultUnchanged(base, saved);
			h.check(
				'collapsed Jira rail keeps explicit action choice and non-writing Cancel, then confirms one transition and persists first rank without expansion',
				true,
			);
		},
		false,
		'v2-collapsed-jira',
	);
}
