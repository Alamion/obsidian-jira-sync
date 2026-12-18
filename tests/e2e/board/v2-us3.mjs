import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createSuite, runtime, status, mutations } from './us3-common.mjs';

export async function run(h, context, scenario, server = false, scenarioName) {
	const name = scenarioName ?? (server ? 'v2-transition-server' : scenario ? 'v2-transition-cloud' : 'v2-us3');
	const s = await createSuite(h, context, name, server ? 'us3-service' : 'us3-source-fixtures'),
		item = server ? s.cards.find((item) => item.account.contextPath === '/jira-b') : s.cards[0];
	assert(item, 'requested Jira account fixture exists');
	const originalStatus = (await s.remote(item)).fields.status;
	const offers = [1, 2, 3, 4].map((id) => ({
		id: `to-${id}`,
		name: `Move ${status(id).name}`,
		to: status(id),
		hasScreen: false,
		fields: {},
	}));
	const workflow = (transitions) =>
		s.control({ action: 'patch-workflow', contextPath: item.account.contextPath, issueKey: item.key, transitions });
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	const card = surface + ` .jira-kanban-card[data-path="${item.path}"]`;
	const view = 'app.workspace.activeLeaf.view.controller.view';
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(context.vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const menu = async (label = 'Move through Jira…') => {
		await h.waitFor(
			`!!${view}.v2.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(item.path)}))?.jira&&!${runtime}.isBusy(${JSON.stringify({ connectionId: item.account.connectionId, issueKey: item.key, filePath: item.path })})`,
			30000,
		);
		await h.waitFor(
			`(()=>{
			const generation=${view}.generation,previous=window.__jiraDragStable;
			window.__jiraDragStable={generation,count:previous?.generation===generation?previous.count+1:0};
			return window.__jiraDragStable.count>=3;
		})()`,
			30000,
		);
		await h.click(card + ' [data-action="note-menu"]');
		await h.waitFor(
			`(()=>{const el=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!el)return false;el.dataset.jiraChoice='true';return true;})()`,
		);
		await h.click('[data-jira-choice="true"]');
		await h.waitFor(`document.querySelector('.jira-kanban-move [data-action="select-target"]')`);
	};
	const target = async () => {
		const selector = '.jira-kanban-move [data-column-id="finished"] [data-action="select-target"]';
		await h.waitFor(`document.querySelector(${JSON.stringify(selector)})?.disabled===false`);
		await h.click(selector);
		await h.waitFor(`document.querySelector('.jira-kanban-move [data-transition-id="to-4"]')`);
	};
	const cancel = async () => {
		await h.click('.jira-kanban-move [data-action="cancel-local-move"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-move')`);
	};
	const refreshHints = () =>
		h.evaluate(`(async()=>{
		const surface=${view}.v2,intent=surface?.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(item.path)}));
		if(!intent)throw new Error('Missing exact fixture intent');
		await surface.moveCoordinator.preflight(intent,undefined,true);
		return null;
	})()`);
	try {
		await workflow(offers);
		await s.control({
			action: 'patch-issue',
			contextPath: item.account.contextPath,
			issueKey: item.key,
			fields: { status: status(1) },
		});
		const base = await s.makeBoard('native Jira');
		const document = parse(await h.readVault(base)),
			legacy = JSON.parse(document.views[0].jiraKanban);
		const ordinary = `${name}-cards/ordinary.md`;
		await h.evaluate(
			`(async()=>{await app.vault.create(${JSON.stringify(ordinary)},${JSON.stringify(`---\nkey: ${item.key}\nstatus: Ordinary\n---\nOrdinary body.\n`)});return null;})()`,
		);
		document.filters = {
			and: [
				`file.inFolder("${name}-cards")`,
				{ or: [`file.path == "${item.path}"`, `file.path == "${ordinary}"`] },
			],
		};
		const config = {
			schemaVersion: 2,
			viewId: scenario ? name : 'native-jira-moves',
			mode: 'jira',
			columnsByProperty: {
				'note.status': [
					{ id: 'todo', label: 'To Do', representedValues: ['To Do'], collapsed: false },
					{ id: 'finished', label: 'Review / Done', representedValues: ['Review', 'Done'], collapsed: false },
				],
			},
			unlistedPolicy: 'column',
			presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
			columnPresentation: {},
			cardPlacement: {
				'note.status': {
					ordinaryColumns: [],
					manualOrder: {
						todo: [
							{
								path: item.path,
								fileCtime: await h.evaluate(
									`app.vault.getFileByPath(${JSON.stringify(item.path)}).stat.ctime`,
								),
							},
						],
					},
				},
			},
			filters: legacy.filters,
			jira: {
				fields: legacy.fields,
				connectionBindings: [
					{
						path: item.path,
						fileCtime: await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(item.path)}).stat.ctime`),
						issueKey: item.key,
						connectionId: item.account.connectionId,
					},
				],
				meBindings: [],
				fieldTargets: [],
				statusBindings: [
					{ connectionId: item.account.connectionId, localValue: 'To Do', statusId: '1' },
					{ connectionId: item.account.connectionId, localValue: 'Review', statusId: '3' },
					{ connectionId: item.account.connectionId, localValue: 'Done', statusId: '4' },
				],
				routing: [],
			},
		};
		document.views[0].jiraKanban = JSON.stringify(config);
		await h.evaluate(
			`(async()=>{await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(base)}),${JSON.stringify(stringify(document))});return null;})()`,
		);
		await s.open(base, false, !server);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1280,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.waitFor(
			`${view}.v2?.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(item.path)}))?.jira`,
			30000,
		);
		await h.waitFor(
			`(()=>{const intent=${view}.v2.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(ordinary)}));return !!intent?.ordinary&&!intent.jira;})()`,
			30000,
		);
		const initial = await h.readVault(item.path),
			offset = (await h.ledger()).length;
		if (scenario) {
			await scenario({
				s,
				item,
				offers,
				workflow,
				surface,
				card,
				view,
				shot,
				menu,
				target,
				cancel,
				base,
				initial,
			});
			return;
		}
		await menu();
		await shot('v2-jira-targets-en-dark');
		await target();
		await h.evaluate(`document.querySelector('.jira-kanban-move [data-transition-id="to-4"]').focus()`);
		await shot('v2-jira-choices-en-dark-focus');
		await cancel();
		await h.assertVaultUnchanged(item.path, initial);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
		h.check(
			'native note menu exposes named canonical Jira choices with keyboard focus; Cancel is non-writing and same-key ordinary note gains no Jira intent',
			true,
		);

		await menu();
		await target();
		await workflow(offers.filter((offer) => offer.id !== 'to-4'));
		await h.click('.jira-kanban-move [data-transition-id="to-4"]');
		await h.waitFor(`document.querySelector('.jira-kanban-move [role="alert"]')`);
		await shot('v2-jira-stale-choice-en-dark');
		await cancel();
		await h.assertVaultUnchanged(item.path, initial);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
		h.check(
			'removed workflow action is revalidated before selection and never silently replaced by another permitted action',
			true,
		);
		await workflow(offers);
		await refreshHints();
		await menu();
		await target();
		const connections = (await h.readSettings()).connections;
		try {
			await s.patchSettings({
				connections: connections.map((connection) =>
					connection.connectionId === item.account.connectionId
						? { ...connection, username: 'changed-fixture-account' }
						: connection,
				),
			});
			const accountOffset = (await h.ledger()).length;
			await h.click('.jira-kanban-move [data-transition-id="to-4"]');
			await h.waitFor(`document.querySelector('.jira-kanban-move [role="alert"]')`);
			assert.equal((await h.ledger()).length, accountOffset);
			await h.assertVaultUnchanged(item.path, initial);
		} finally {
			await s.patchSettings({ connections });
		}
		await cancel();
		h.check(
			'a changed connection account invalidates the captured choice before any new request, without borrowing its credentials',
			true,
		);

		await workflow([{ ...offers[3], hasScreen: true, fields: { resolution: { required: true } } }]);
		await menu();
		await h.waitFor(
			`document.querySelector('.jira-kanban-move [data-column-id="finished"]').dataset.permission==='blocked'`,
		);
		assert(await h.evaluate(`!!document.querySelector('.jira-kanban-move [data-action="open-in-jira"]')`));
		await shot('v2-jira-required-input-en-dark');
		await cancel();
		h.check('required-input workflow remains blocked and retains the safe Open in Jira link', true);

		await workflow(offers);
		// The fixture edits Jira out of band; explicitly refresh via the production
		// fresh-preflight path instead of waiting for the 3-minute hint TTL.
		await refreshHints();
		await h.waitFor(`${view}.v2.canLocalDrag(${JSON.stringify(item.path)})`, 30000);
		await h.gesture(card, surface + ' [data-column-id="finished"] .jira-kanban-column-body', {
			bodyDrag: true,
			permissionExpression: `document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"]')})?.dataset.permission==='allowed'`,
		});
		await h.waitFor(`document.querySelector('.jira-kanban-move [data-transition-id="to-4"]')`);
		assert(!(await h.evaluate(`!!document.querySelector('.jira-kanban-move [data-action="select-target"]')`)));
		await shot('v2-jira-drag-choice-en-dark');
		await cancel();
		await h.assertVaultUnchanged(item.path, initial);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
		h.check(
			'physical drop onto an aggregated ambiguous column opens the named chooser; cancelling never mutates Jira, notes or placement',
			true,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 820,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();${view}.onDataUpdated();`,
		);
		await h.waitFor(`(()=>{
			const r=document.querySelector(${JSON.stringify(surface)}).getBoundingClientRect(),key=[r.left,r.width,innerWidth].join(':');
			const old=window.__jiraGeometry;window.__jiraGeometry={key,stable:old?.key===key?old.stable+1:0};
			return innerWidth===520&&r.width>450&&window.__jiraGeometry.stable>=3;
		})()`);
		await menu('Переместить через Jira…');
		await target();
		await shot('v2-jira-choices-ru-light-520');
		await h.evaluate(`document.querySelector('.jira-kanban-move [data-transition-id="to-4"]').focus()`);
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key: 'Enter',
				code: 'Enter',
				windowsVirtualKeyCode: 13,
			});
		await h.waitFor(
			`${view}.v2.snapshot.cards.get(${JSON.stringify(item.path)})?.actualGroupValue.value==='Done'`,
			30000,
		);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 1);
		assert.equal((await s.local(item)).keep, item.fields.keep);
		h.check(
			'real keyboard activation of the named destination/action sends exactly one scoped transition and consumes native canonical regrouping',
			true,
		);

		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1600,
			height: 1000,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark');${view}.onDataUpdated();`,
		);
		const grip = card,
			body = surface + ' [data-column-id="todo"] .jira-kanban-column-body';
		await h.waitFor(`${view}.v2.canLocalDrag(${JSON.stringify(item.path)})&&!${view}.v2.drag?.active`, 30000);
		await h.waitFor(
			`(()=>{
			const generation=${view}.generation,previous=window.__jiraDragStable;
			window.__jiraDragStable={generation,count:previous?.generation===generation?previous.count+1:0};
			return window.__jiraDragStable.count>=3;
		})()`,
			30000,
		);
		await h.gesture(grip, body, {
			bodyDrag: true,
			holdMs: 10,
			steps: 4,
			onReady: async () => {
				assert.equal(
					await h.evaluate(
						`document.querySelector(${JSON.stringify(surface + ' [data-column-id="todo"]')})?.dataset.permission`,
					),
					'checking',
				);
				await shot('v2-jira-drag-permissions-en-dark');
			},
		});
		await h.waitFor(
			`${view}.v2.snapshot.cards.get(${JSON.stringify(item.path)})?.actualGroupValue.value==='To Do'`,
			30000,
		);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 2);
		h.check(
			'fast physical V2 whole-card drop during Checking still uses fresh validation and exactly one transition, not provisional DOM placement',
			true,
		);

		await h.injectJiraFault({
			contextPath: item.account.contextPath,
			connectionId: item.account.connectionId,
			issueKey: item.key,
			kind: 'canonical-read-failure',
		});
		await menu();
		await target();
		await h.click('.jira-kanban-move [data-transition-id="to-4"]');
		await h.waitFor(
			`(()=>{
			const entry=${runtime}.store.pending().find(entry=>entry.filePath===${JSON.stringify(item.path)});
			return entry?.reason==='local-sync-failed'&&!${runtime}.isBusy(${JSON.stringify({
				connectionId: item.account.connectionId,
				issueKey: item.key,
				filePath: item.path,
			})});
		})()`,
			30000,
		);
		await h.waitFor(`document.querySelector(${JSON.stringify(card)})?.classList.contains('is-pending')`, 30000);
		assert.equal(await h.evaluate(`${view}.v2.canLocalDrag(${JSON.stringify(item.path)})`), true);
		assert.equal(
			await h.evaluate(
				`!!${view}.v2.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(item.path)}))`,
			),
			false,
		);
		await shot('v2-jira-pending-en-dark');
		await h.click(card + ' [data-action="card-diagnostics"]');
		await h.waitFor(`document.querySelector('[data-action="refresh-diagnostics"]')`);
		await shot('v2-jira-pending-inspector-en-dark');
		await h.click('[data-action="refresh-diagnostics"]');
		await h.waitFor(`!document.querySelector(${JSON.stringify(card)})?.classList.contains('is-pending')`, 30000);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 3);
		await s.checkStores(item, false, false);
		assert.deepEqual(
			JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban).cardPlacement,
			config.cardPlacement,
		);
		await h.assertVaultUnchanged(ordinary, `---\nkey: ${item.key}\nstatus: Ordinary\n---\nOrdinary body.\n`);
		h.check(
			'Jira pending remains distinct from local uncertainty, disables repeated writes and resolves through GET-only Refresh without ranking or ordinary-note mutation',
			true,
		);
		const ordinaryCard = surface + ` .jira-kanban-card[data-path="${ordinary}"]`;
		const ordinaryBefore = await h.readVault(ordinary),
			placementOffset = (await h.ledger()).length;
		const unlisted = surface + ' [data-column-id="__jira_unlisted"]';
		if (await h.evaluate(`document.querySelector(${JSON.stringify(unlisted)})?.classList.contains('is-collapsed')`))
			await h.click(unlisted + ' [data-action="toggle-column"]');
		await h.waitFor(`${view}.v2.canLocalDrag(${JSON.stringify(ordinary)})`, 30000);
		await h.waitFor(
			`(()=>{
			const v=${view},previous=window.__ordinaryDragStable;
			window.__ordinaryDragStable={generation:v.generation,count:previous?.generation===v.generation?previous.count+1:0};
			return !v.v2.drag?.active&&!v.v2.drag?.instances[0]?.constructor.active&&window.__ordinaryDragStable.count>=3;
		})()`,
			30000,
		);
		await h.gesture(ordinaryCard, surface + ' [data-column-id="finished"] .jira-kanban-column-body', {
			bodyDrag: true,
			permissionExpression: `document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"]')})?.dataset.permission==='allowed'`,
		});
		await h.waitFor(
			`document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"] .jira-kanban-card[data-path="' + ordinary + '"]')})`,
			30000,
		);
		await h.waitFor(
			`!!${view}.v2.saveHost.readOrigin()&&${view}.v2.currentConfig().cardPlacement['note.status']?.ordinaryColumns.some(entry=>entry.path===${JSON.stringify(ordinary)}&&entry.columnId==='finished')`,
			30000,
		);
		await h.assertVaultUnchanged(ordinary, ordinaryBefore);
		assert.equal((await h.ledger()).length, placementOffset);
		const placement = JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban).cardPlacement['note.status'];
		assert(
			!placement.manualOrder.todo.some((entry) => entry.path === item.path),
			'ordinary insertion must remove a Jira sibling’s obsolete rank after canonical regrouping',
		);
		assert.deepEqual(
			placement.ordinaryColumns.map((entry) => [entry.path, entry.columnId]),
			[[ordinary, 'finished']],
		);
		await shot('v2-whole-card-ordinary-en-dark');
		await h.click(ordinaryCard + ' a.jira-kanban-summary');
		await h.waitFor(`app.workspace.activeLeaf.view.file?.path===${JSON.stringify(ordinary)}`);
		await s.open(base);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"] .jira-kanban-card[data-path="' + ordinary + '"]')})`,
		);
		h.check(
			'ordinary same-key note moves by view-local placement with zero Jira requests and unchanged note bytes; title link opens its exact note',
			true,
		);
		await h.evaluate(`(()=>{
			const s=${view}.v2,original=s.saveHost.verify;let first=true;
			window.__fastPlacementVerify=original;
			s.saveHost.verify=async(raw,origin)=>{
				if(first){first=false;await new Promise(resolve=>window.__fastPlacementRelease=resolve);}
				return original(raw,origin);
			};return null;
		})()`);
		try {
			const moveTo = async (id) => {
				const result = await h.gesture(
					ordinaryCard,
					surface + ' [data-column-id="' + id + '"] .jira-kanban-column-body',
					{ bodyDrag: true, holdMs: 0, steps: 3 },
				);
				await h.waitFor(
					`!!document.querySelector(${JSON.stringify(surface)}+' [data-column-id="${id}"] .jira-kanban-card[data-path="${ordinary}"]')`,
					250,
				);
				assert(Date.now() - result.dropStartedAt < 250, 'ordinary projection must not wait for persistence');
			};
			await moveTo('todo');
			await h.waitFor(`!!window.__fastPlacementRelease`, 250);
			await moveTo('finished');
			assert(await h.evaluate(`${view}.v2.placementQueue.active`));
			assert.equal((await h.ledger()).length, placementOffset);
			await h.assertVaultUnchanged(ordinary, ordinaryBefore);
		} finally {
			await h.evaluate(
				`(()=>{window.__fastPlacementRelease?.();${view}.v2.saveHost.verify=window.__fastPlacementVerify;return null;})()`,
			);
			await h.waitFor(`!${view}.v2.placementQueue.active&&!!${view}.v2.saveHost.readOrigin()`, 30000);
		}
		h.check(
			'two physical ordinary cross-column gestures project in under 250ms each while the first disk acknowledgement is held, with zero note/Jira writes',
			true,
		);
		const rankingOffset = (await h.ledger()).length,
			rankedIssueBefore = await h.readVault(item.path);
		const rankedPaths = `Array.from(document.querySelectorAll(${JSON.stringify(surface + ' [data-column-id="finished"] .jira-kanban-column-body > .jira-kanban-card')}),el=>el.dataset.path)`;
		await h.evaluate(`(()=>{
			for(const selector of ${JSON.stringify([ordinaryCard, card])})document.querySelector(selector).style.minHeight='160px';
			return null;
		})()`);
		// Reproduce the two-card Done case, including return to an already ranked column.
		for (const edge of ['top', 'bottom']) {
			await h.gesture(ordinaryCard, surface + ' [data-column-id="todo"] header', { bodyDrag: true });
			await h.waitFor(`!${view}.v2.placementQueue.active`);
			await h.gesture(ordinaryCard, card, {
				bodyDrag: true,
				targetEdge: edge,
				beforeRelease: async () => {
					assert(await h.evaluate(`!!document.querySelector('.jira-kanban-insertion-preview')`));
					await shot('v2-cross-insertion-' + edge + '-en-dark');
				},
			});
			const expected = edge === 'top' ? [ordinary, item.path] : [item.path, ordinary];
			await h.waitFor(`JSON.stringify(${rankedPaths})===${JSON.stringify(JSON.stringify(expected))}`);
			await h.waitFor(`!${view}.v2.placementQueue.active`);
			assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-insertion-preview').length`), 0);
		}
		assert.equal((await h.ledger()).length, rankingOffset);
		await h.assertVaultUnchanged(ordinary, ordinaryBefore);
		await h.assertVaultUnchanged(item.path, rankedIssueBefore);
		h.check(
			'cross-column ordinary insertion preview and before/after rank survive return to a ranked two-card Done column without note/Jira writes',
			true,
		);
		await h.evaluate(`(()=>{
			const s=${view}.v2,original=s.saveHost.verify;
			let first=true;
			window.__rankOriginalVerify=original;
			s.saveHost.verify=async(raw,origin)=>{
				const result=await original(raw,origin);
				if(first){first=false;await new Promise(resolve=>window.__rankRelease=resolve);}
				return result;
			};return null;
		})()`);
		try {
			await h.gesture(ordinaryCard, card, {
				bodyDrag: true,
				targetEdge: 'top',
				beforeRelease: () => shot('v2-order-insertion-en-dark'),
			});
			await h.waitFor(
				`JSON.stringify(${rankedPaths})===${JSON.stringify(JSON.stringify([ordinary, item.path]))}`,
			);
			await h.waitFor(`!!window.__rankRelease`);
			assert(await h.evaluate(`${view}.v2.placementQueue.active`));
			await h.gesture(card, ordinaryCard, { bodyDrag: true, targetEdge: 'top' });
			await h.waitFor(
				`JSON.stringify(${rankedPaths})===${JSON.stringify(JSON.stringify([item.path, ordinary]))}`,
			);
			assert(await h.evaluate(`${view}.v2.placementQueue.active`));
			assert.equal((await h.ledger()).length, rankingOffset);
			await h.assertVaultUnchanged(item.path, rankedIssueBefore);
			await h.assertVaultUnchanged(ordinary, ordinaryBefore);
			await h.evaluate(`(()=>{window.__rankRelease();return null;})()`);
			await h.waitFor(`!${view}.v2.placementQueue.active&&!!${view}.v2.saveHost.readOrigin()`, 30000);
			const ranked = JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban).cardPlacement['note.status']
				.manualOrder.finished;
			assert.deepEqual(
				ranked.map((entry) => entry.path),
				[item.path, ordinary],
			);
			h.check(
				'same-column Jira/ordinary ordering sends zero requests and accepts a second gesture while the first save acknowledgement is held',
				true,
			);
		} finally {
			await h.evaluate(
				`(()=>{window.__rankRelease?.();${view}.v2.saveHost.verify=window.__rankOriginalVerify;delete window.__rankRelease;delete window.__rankOriginalVerify;return null;})()`,
			);
		}
		const openHistory = async (label = 'Activity history') => {
			await h.click(surface + ' [data-action="board-menu"]');
			await h.waitFor(
				`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(label)});if(!item)return false;item.dataset.openActivity='true';return true;})()`,
			);
			await h.click('[data-open-activity="true"]');
			await h.waitFor(`document.querySelector('.jira-kanban-activity')`);
		};
		await openHistory();
		await h.evaluate(
			`(()=>{const el=document.querySelector('[data-activity-result]');el.value='failed';el.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
		assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-activity-event').length`), 0);
		await h.evaluate(
			`(()=>{const el=document.querySelector('[data-activity-result]');el.value='success';el.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
		await h.evaluate(
			`(()=>{const input=document.querySelector('[data-activity-kind]');input.value='order';input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
		await h.waitFor(`document.querySelectorAll('.jira-kanban-activity-event').length===2`);
		assert(await h.evaluate(`!!document.querySelector('.jira-kanban-activity-event time[datetime]')`));
		assert(
			await h.evaluate(
				`document.querySelector('.workspace-leaf.mod-active .jira-kanban > .jira-kanban-notices').hidden`,
			),
		);
		await shot('v2-activity-en-dark');
		await h.evaluate(
			`(()=>{const input=document.querySelector('[data-activity-level]');input.value='warning';input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
		assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-activity-event').length`), 0);
		await h.evaluate(`(()=>{
			const level=document.querySelector('[data-activity-level]');level.value='';level.dispatchEvent(new Event('change',{bubbles:true}));
			const input=document.querySelector('[data-activity-search]');input.value='ordinary';input.dispatchEvent(new Event('input',{bubbles:true}));return null;
		})()`);
		await h.waitFor(`document.querySelectorAll('.jira-kanban-activity-event').length===1`);
		await h.evaluate(`document.querySelector('.jira-kanban-activity-event').focus()`);
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyDown',
			key: 'Enter',
			code: 'Enter',
			windowsVirtualKeyCode: 13,
		});
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyUp',
			key: 'Enter',
			code: 'Enter',
			windowsVirtualKeyCode: 13,
		});
		await h.waitFor(`app.workspace.activeLeaf.view.file?.path===${JSON.stringify(ordinary)}`);
		await s.open(base);
		await h.assertVaultUnchanged(item.path, rankedIssueBefore);
		await h.assertVaultUnchanged(ordinary, ordinaryBefore);
		assert.equal((await h.ledger()).length, rankingOffset);
		await h.evaluate(`(async()=>{await ${runtime}.activity.flush();return null;})()`);
		assert.equal(await h.evaluate(`${runtime}.activity.problem`), null);
		h.check(
			'board-menu history replaces the legacy notice stream and supports severity/action/search filters, timestamps and exact-note navigation without mutations',
			true,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`localStorage.setItem('language','ru');document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');${view}.onDataUpdated();`,
		);
		await h.restart();
		await s.open(base);
		await h.evaluate(`(async()=>{await ${runtime}.activity.ready;return null;})()`);
		assert.equal(
			await h.evaluate(
				`${runtime}.activity.read(${JSON.stringify(base)},'native-jira-moves').filter(event=>event.kind==='order').length`,
			),
			2,
		);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(surface + ' [data-column-id="finished"] .jira-kanban-card[data-path="' + ordinary + '"]')})`,
			30000,
		);
		await h.assertVaultUnchanged(ordinary, ordinaryBefore);
		assert.equal((await h.ledger()).length, placementOffset);
		assert.deepEqual(await h.evaluate(rankedPaths), [item.path, ordinary]);
		await h.evaluate(
			`(async()=>{localStorage.setItem('language','ru');await app.workspace.openLinkText(${JSON.stringify(ordinary)},'',false);return null;})()`,
		);
		await s.open(base);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');`);
		await h.bounds(ordinaryCard);
		await shot('v2-whole-card-ordinary-ru-light-520');
		await h.gesture(ordinaryCard, card, {
			bodyDrag: true,
			targetEdge: 'top',
			cancel: true,
			beforeRelease: async () => {
				assert(await h.evaluate(`!!document.querySelector('.jira-kanban-insertion-preview')`));
				await shot('v2-order-insertion-ru-light-520');
			},
		});
		assert.deepEqual(await h.evaluate(rankedPaths), [item.path, ordinary]);
		assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-insertion-preview').length`), 0);
		assert.equal((await h.ledger()).length, placementOffset);
		h.check(
			'RU light narrow same-column insertion preview cancels with Escape without changing order or issuing requests',
			true,
		);
		await openHistory('История действий');
		await shot('v2-activity-ru-light-520');
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 540,
			deviceScaleFactor: 1,
			mobile: false,
		});
		assert(
			await h.evaluate(
				`document.querySelector('.jira-kanban-activity .jira-kanban-inspector-list').clientHeight>48`,
			),
		);
		await shot('v2-activity-ru-light-short');
		await h.evaluate(`document.querySelector('.modal > :is(.modal-close-button,.modal-header-button)').click()`);
		h.check(
			'activity persists independently across a physical restart and keeps fixed filters/footer with scrolling rows in RU light narrow/short viewports',
			true,
		);
		h.check(
			'ordinary placement survives a physical host restart without note writes, remote calls or replay',
			true,
		);

		await s.close();
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1280,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await workflow([{ ...offers[1], name: 'Начать' }]);
		await s.control({
			action: 'patch-issue',
			contextPath: item.account.contextPath,
			issueKey: item.key,
			fields: { status: status(1) },
		});
		const autoPath = 'Automatic status.base';
		config.viewId = 'automatic-status';
		config.jira.statusBindings = [];
		config.columnsByProperty['note.status'][1].label = 'В работе';
		config.columnsByProperty['note.status'][1].representedValues = ['Review'];
		document.views[0].jiraKanban = JSON.stringify(config);
		document.views[0].name = 'Automatic status';
		await h.evaluate(`(async()=>{
			localStorage.setItem('language','en');
			document.body.classList.remove('theme-light');document.body.classList.add('theme-dark');
			await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(item.path)}),fm=>{fm.status='To Do'});
			await app.vault.create(${JSON.stringify(autoPath)},${JSON.stringify(stringify(document))});
			return null;
		})()`);
		await s.open(autoPath);
		const autoOffset = (await h.ledger()).length;
		const modal = '.jira-kanban-settings-v2';
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(`(()=>{
			const entry=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');
			if(!entry)return false;entry.dataset.autoSettings='true';return true;
		})()`);
		await h.click('[data-auto-settings]');
		await h.waitFor(`document.querySelector('[data-section="routing"] > [aria-expanded="false"]')`);
		await shot('auto-settings');
		await h.click(modal + ' [data-section="columns"] > .jira-collapsible-header');
		const column = modal + ' [data-column-id="finished"]';
		await h.click(column + ' > .jira-collapsible-header');
		const input = column + ' input[aria-label="New value"]';
		await h.evaluate(`(()=>{
			const el=document.querySelector(${JSON.stringify(input)});
			el.value='In Progress';el.dispatchEvent(new Event('input',{bubbles:true}));
			el.closest('.setting-item').querySelector('button').dataset.addAutoValue='true';
		})()`);
		await h.click('[data-add-auto-value]');
		await h.click(modal + ' [data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('${modal}')`, 15000);
		const readAuto = async () => JSON.parse(parse(await h.readVault(autoPath)).views[0].jiraKanban);
		assert.deepEqual((await readAuto()).columnsByProperty['note.status'][1].representedValues, [
			'Review',
			'In Progress',
		]);
		const inColumn = (id) =>
			h.waitFor(
				`document.querySelector(${JSON.stringify(card)})?.closest('[data-column-id]')?.dataset.columnId===${JSON.stringify(id)}`,
				30000,
			);
		await inColumn('todo');
		await workflow([
			{ ...offers[1], name: 'Начать' },
			{ ...offers[2], name: 'Проверить' },
		]);
		await refreshHints();
		await menu();
		await h.click('.jira-kanban-move [data-column-id="finished"] [data-action="select-target"]');
		await h.waitFor(`document.querySelector('.jira-kanban-move')?.textContent.includes('Начать → In Progress')`);
		await shot('auto-choice');
		await cancel();
		assert.equal(mutations((await h.ledger()).slice(autoOffset)).length, 0);
		await workflow([{ ...offers[1], name: 'Начать' }]);
		await refreshHints();
		await h.waitFor(`${view}.v2.canLocalDrag(${JSON.stringify(item.path)})`);
		await shot('auto-before');
		await h.gesture(card, surface + ' [data-column-id="finished"] .jira-kanban-column-body', {
			bodyDrag: true,
			steps: 8,
		});
		await inColumn('finished');
		await s.close();
		await s.open(autoPath);
		await inColumn('finished');
		await shot('auto-reopened');
		assert.equal((await s.remote(item)).fields.status.name, 'In Progress');
		assert.equal((await s.local(item)).status, 'In Progress');
		const savedAuto = await readAuto();
		assert.deepEqual(savedAuto.jira.statusBindings, []);
		assert.deepEqual(savedAuto.jira.routing, []);
		await s.exactWrites(
			autoOffset,
			[s.expectedWrite(item, 'to-2')],
			'column values alone route one physical drop to In Progress and survive reopen with no saved IDs',
		);
		await workflow(
			Array.from({ length: 50 }, (_, i) => ({
				...offers[0],
				id: `load-${i}`,
				to: { id: `${i + 10}`, name: `Stage ${i}` },
			})),
		);
		for (const n of [2, 25])
			for (const size of [50, 100]) {
				await s.close();
				const path = `Load ${n} ${size}.base`;
				const load = structuredClone(savedAuto);
				load.viewId = `load-${n}-${size}`;
				load.cardPlacement = {};
				load.columnsByProperty['note.status'] = Array.from({ length: n }, (_, i) => ({
					id: `c${i}`,
					label: `Stage ${i}`,
					collapsed: false,
					representedValues: Array.from({ length: size / n }, (_, j) => `Stage ${i + j * n}`),
				}));
				document.views[0].jiraKanban = JSON.stringify(load);
				await h.evaluate(
					`(async()=>{await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(document))});return null})()`,
				);
				await s.open(path, false, false);
				await h.waitFor(
					`${view}.v2.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(item.path)}))?.jira`,
				);
				const start = (await h.ledger()).length;
				await refreshHints();
				const requests = (await h.ledger()).slice(start);
				assert.deepEqual(
					requests.map((r) => [r.method, r.path.endsWith('/transitions')]),
					[
						['GET', false],
						['GET', true],
					],
				);
			}
		h.check('50 actions: one issue and one workflow GET for 2/25 columns with 50/100 values', true);
	} catch (error) {
		await shot('v2-whole-card-failure');
		const state = await h.evaluate(`(()=>{const s=${view}.v2;return {
			menu:[...document.querySelectorAll('.menu-item')].map(el=>el.textContent),
			file:app.workspace.activeLeaf.view.file?.path,
			warning:s?.warning.textContent,canDrag:s?.canLocalDrag(${JSON.stringify(item.path)}),
			ordinary:s?.canLocalDrag(${JSON.stringify('v2-us3-cards/ordinary.md')}),
			active:s?.drag?.active,sortable:!!s?.drag?.instances[0]?.constructor.active,
			permissions:[...(s?.board.querySelectorAll('[data-column-id]')??[])].map(el=>[el.dataset.columnId,el.dataset.permission])
		};})()`);
		await writeFile(
			join(dirname(context.vaultPath), 'v2-whole-card-failure.json'),
			JSON.stringify({ message: error.message, state }, null, 2),
		);
		throw new Error(error.message + '; state=' + JSON.stringify(state));
	} finally {
		await h.evaluate(
			`localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark');`,
		);
		await h.evaluate(`(async()=>{await ${runtime}.store.refreshPending('explicit');return null;})()`);
		await workflow(offers);
		await s.control({
			action: 'patch-issue',
			contextPath: item.account.contextPath,
			issueKey: item.key,
			fields: { status: originalStatus },
		});
		await h.client.send('Emulation.clearDeviceMetricsOverride');
	}
}
