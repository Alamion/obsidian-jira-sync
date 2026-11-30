import assert from 'node:assert/strict';
import { run as withBoard } from './v2-us3.mjs';
import { mutations } from './us3-common.mjs';

export async function run(h, context) {
	await runScreen(h, context);
}
export async function runScreen(h, context, server = false) {
	await withBoard(
		h,
		context,
		async ({ s, item, offers, workflow, view, surface, card, shot, menu, target, cancel, initial }) => {
			const commit = {
				name: 'Commit URL',
				required: true,
				operations: ['set'],
				schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:url' },
			};
			const screen = [offers[2], { ...offers[3], hasScreen: true, fields: { customfield_10001: commit } }];
			const submit = '.jira-kanban-move [data-action="submit-transition-fields"]';
			const input = '.jira-kanban-move [data-transition-field="customfield_10001"] input';
			const open = async (label, drag = false) => {
				if (drag) {
					await h.gesture(card, surface + ' [data-column-id="finished"] .jira-kanban-column-body', {
						bodyDrag: true,
						permissionExpression: `document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"]')})?.dataset.permission==='allowed'`,
					});
					await h.waitFor(`!!document.querySelector('.jira-kanban-move [data-transition-id="to-4"]')`);
					assert(
						!(await h.evaluate(
							`!!document.querySelector('.jira-kanban-move [data-action="select-target"]')`,
						)),
					);
				} else {
					await menu(label);
					await target();
				}
				await h.click('.jira-kanban-move [data-transition-id="to-4"]');
				await h.waitFor(`!!document.querySelector(${JSON.stringify(submit)})`);
			};
			const fill = async () =>
				h.evaluate(
					`(()=>{const el=document.querySelector(${JSON.stringify(input)});el.value='https://git.invalid/commit/abc123';el.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
				);
			await workflow(screen);
			const ready = () =>
				h.waitFor(
					`document.querySelector('.jira-kanban-move [data-column-id="finished"] [data-action="select-target"]')?.disabled===false`,
				);
			await menu();
			await ready();
			await cancel();
			const hintOffset = (await h.ledger()).length;
			await menu();
			await ready();
			await cancel();
			assert.equal((await h.ledger()).length, hintOffset);
			await h.gesture(card, surface + ' [data-column-id="finished"] .jira-kanban-column-body', {
				bodyDrag: true,
				permissionExpression: `document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"]')})?.dataset.permission==='allowed'`,
			});
			await h.waitFor(`!!document.querySelector('.jira-kanban-move [data-transition-id="to-4"]')`);
			await cancel();
			assert.equal((await h.ledger()).length, hintOffset);
			h.check(
				'reopening the move dialog and cancelled physical drag reuse complete hints with zero additional Jira GETs',
				true,
			);
			const offset = (await h.ledger()).length;
			await open();
			await h.click(submit);
			await h.waitFor(`!!document.querySelector('.jira-kanban-move [role="alert"]').textContent`);
			await shot('transition-required-en-dark-' + (server ? 'server' : 'cloud'));
			assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
			await fill();
			await cancel();
			await h.assertVaultUnchanged(item.path, initial);
			h.check('native required transition form validates and Cancel preserves note/Jira', true);
			await s.control({
				action: 'patch-issue',
				contextPath: item.account.contextPath,
				issueKey: item.key,
				fields: { customfield_10001: 'Existing issue-specific commit' },
			});
			await open();
			assert.equal(
				await h.evaluate(`document.querySelector(${JSON.stringify(input)}).value`),
				'Existing issue-specific commit',
			);
			await shot('transition-prefilled-' + (server ? 'server' : 'cloud'));
			await cancel();
			await s.control({
				action: 'patch-issue',
				contextPath: item.account.contextPath,
				issueKey: item.key,
				fields: { customfield_10001: null },
			});
			h.check('fresh form reads this issue existing value rather than sharing cached values', true);
			await open(undefined, true);
			assert.equal(await h.evaluate(`document.querySelector(${JSON.stringify(input)}).value`), '');
			await fill();
			await workflow([
				offers[2],
				{
					...screen[1],
					fields: { customfield_10001: { ...commit, name: 'Changed commit URL', required: false } },
				},
			]);
			await h.click(submit);
			await h.waitFor(`!document.querySelector('.jira-kanban-move')`);
			await h.waitFor(
				`!app.plugins.plugins['jira-sync'].kanbanRuntime.isBusy(${JSON.stringify({ connectionId: item.account.connectionId, issueKey: item.key, filePath: item.path })})`,
			);
			assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
			await h.assertVaultUnchanged(item.path, initial);
			h.check('changed screen metadata blocks before any POST or note write', true);
			await workflow(screen);
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width: 520,
				height: 820,
				deviceScaleFactor: 1,
				mobile: false,
			});
			await h.evaluate(
				`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();${view}.onDataUpdated();`,
			);
			await open('Переместить через Jira…');
			await fill();
			await shot('transition-filled-ru-light-narrow-' + (server ? 'server' : 'cloud'));
			await h.evaluate(`document.querySelector(${JSON.stringify(submit)}).focus()`);
			for (const type of ['keyDown', 'keyUp'])
				await h.client.send('Input.dispatchKeyEvent', {
					type,
					...(type === 'keyDown' ? { text: '\r' } : {}),
					key: 'Enter',
					code: 'Enter',
					windowsVirtualKeyCode: 13,
				});
			await h.waitFor(
				`${view}.v2.snapshot.cards.get(${JSON.stringify(item.path)})?.actualGroupValue.value==='Done'`,
				30000,
			);
			const writes = mutations((await h.ledger()).slice(offset));
			assert.equal(writes.length, 1);
			assert.equal((await s.remote(item)).fields.customfield_10001, 'https://git.invalid/commit/abc123');
			assert.equal((await s.local(item)).keep, item.fields.keep);
			assert(!Object.hasOwn(await s.local(item), 'customfield_10001'));
			await s.checkStores(item, false, false);
			h.check(
				'keyboard submit performs one transition with commit URL, canonical Done readback and no custom note property',
				true,
			);
		},
		server,
	);
}
