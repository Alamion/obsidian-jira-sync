import assert from 'node:assert/strict';
import { run as withBoard } from './v2-us3.mjs';
import { mutations } from './us3-common.mjs';

export async function run(h, context) {
	await withBoard(
		h,
		context,
		async ({ s, item, offers, workflow, view, surface, card, shot, menu, cancel, initial }) => {
			await workflow([
				offers[3],
				{
					...offers[3],
					id: 'with-screen',
					name: 'Done with required test field',
					hasScreen: true,
					fields: {
						customfield_10001: {
							name: 'Commit URL',
							required: true,
							schema: { type: 'string' },
							operations: ['set'],
						},
					},
				},
			]);
			const offset = (await h.ledger()).length;
			const ready = () =>
				h.waitFor(
					`document.querySelector('.jira-kanban-move [data-column-id="finished"] [data-action="select-target"]')?.disabled===false`,
				);
			await menu();
			await ready();
			assert(
				await h.evaluate(
					`document.querySelector('.jira-kanban-move [data-column-id="finished"]').textContent.includes('Done with required test field')`,
				),
			);
			await shot('direct-menu-labels-en-dark');
			await cancel();
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width: 520,
				height: 820,
				deviceScaleFactor: 1,
				mobile: false,
			});
			await h.evaluate(
				`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();${view}.onDataUpdated();`,
			);
			await menu('Переместить через Jira…');
			await ready();
			await shot('direct-menu-labels-ru-light-narrow');
			await cancel();
			await h.gesture(card, surface + ' [data-column-id="finished"] .jira-kanban-column-body', {
				bodyDrag: true,
				permissionExpression: `document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"]')})?.dataset.permission==='allowed'`,
			});
			await h.waitFor(`!!document.querySelector('.jira-kanban-move [data-transition-id="with-screen"]')`);
			assert(!(await h.evaluate(`!!document.querySelector('.jira-kanban-move [data-action="select-target"]')`)));
			assert.equal(
				await h.evaluate(`document.querySelectorAll('.jira-kanban-move [data-transition-id]').length`),
				2,
			);
			await h.evaluate(`document.querySelector('.jira-kanban-move [data-transition-id="with-screen"]').focus()`);
			await shot('direct-actions-ru-light-narrow-focus');
			await cancel();
			assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
			await h.assertVaultUnchanged(item.path, initial);
			h.check(
				'same-status actions are visible in full-menu labels and directly after a physical drop, EN dark/RU light narrow; Cancel writes nothing',
				true,
			);
		},
		false,
		'v2-direct-choice',
	);
}
