import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		view = `app.workspace.activeLeaf.view.controller.view`;
	await h.waitFor(`!!${plugin}?.localMoves`, 30000);
	const initial = await h.readSettings(),
		offset = (await h.ledger()).length;
	const path = 'Local drag.base',
		folder = 'local-drag-cards',
		note = `${folder}/Ordinary.md`,
		other = `${folder}/With key.md`;
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const config = {
		schemaVersion: 2,
		viewId: 'local-drag',
		mode: 'local',
		columnsByProperty: {
			'note.stage': [
				{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
				{ id: 'later', label: 'Later', representedValues: ['Later'], collapsed: false },
				{ id: 'mixed', label: 'Combined', representedValues: ['Review', 'Blocked'], collapsed: false },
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
	const base = {
		filters: { and: [`file.inFolder("${folder}")`] },
		views: [
			{
				type: 'jira-kanban',
				name: 'local-drag',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'stage'],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(note)},'---\\nsummary: Local drag note\\nstage: Todo\\nkeep: preserved\\n---\\nOrdinary body.\\n');
		await app.vault.create(${JSON.stringify(other)},'---\\nkey: LOCAL-1\\nstatus: Independent\\nsummary: "[Kanban Dev 2026-11-20] Server v2 · Bug"\\nstage: Todo\\n---\\nOther body.\\n');
		await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});return null;
	})()`);
	await h.waitFor(
		`[${JSON.stringify(note)},${JSON.stringify(other)}].every(p=>app.metadataCache.getCache(p)?.frontmatter?.stage==='Todo')`,
		30000,
	);
	await h.evaluate(`app.workspace.openLinkText(${JSON.stringify(path)},'',false).then(()=>null)`);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1000,
		deviceScaleFactor: 1,
		mobile: false,
	});
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		card = surface + ` .jira-kanban-card[data-path="${note}"]`,
		grip = card;
	const body = (id) => surface + ` [data-column-id="${id}"] .jira-kanban-column-body`;
	const allowed = (id) =>
		`document.querySelector(${JSON.stringify(surface + ` > .jira-kanban-board > [data-column-id="${id}"]`)})?.dataset.permission==='allowed'`;
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await h.waitFor(
		`${view}.v2?.snapshot.property==='note.stage'&&!!document.querySelector(${JSON.stringify(card)})`,
		30000,
	);
	assert(await h.evaluate(`${view}.v2.canLocalDrag(${JSON.stringify(note)})`));
	const originalOther = await h.readVault(other);
	const titleGap = async (selector, wrapped) => {
		const point = await h.evaluate(`(()=>{
			const card=document.querySelector(${JSON.stringify(selector)});
			const slot=card.querySelector('.jira-kanban-card-title-slot');
			const link=slot.querySelector('a');
			const range=document.createRange();range.selectNodeContents(link);
			const lines=[...range.getClientRects()],last=lines.at(-1),box=slot.getBoundingClientRect();
			const x=last.right+(box.right-last.right)/2,y=last.top+last.height/2;
			const textHit=document.elementFromPoint(last.left+last.width/2,y);
			const gapHit=document.elementFromPoint(x,y);
			return {x,y,lines:lines.length,space:box.right-last.right,text:!!textHit?.closest('a'),
				gap:!gapHit?.closest('a,button')&&gapHit?.closest('.jira-kanban-card')===card};
		})()`);
		assert(wrapped ? point.lines > 1 : point.lines === 1, JSON.stringify(point));
		assert(point.text && point.gap && point.space > 8, JSON.stringify(point));
		return { x: point.x, y: point.y };
	};
	const reserve = async () => {
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Reserve grouping property for local moves');if(!item)return false;item.dataset.reserveDrag='true';return true;})()`,
		);
		await h.click('[data-reserve-drag="true"]');
		await h.click('[data-action="confirm-local-property"]');
		await h.waitFor(
			`!document.querySelector('.jira-kanban-local-property')&&${view}.v2.canLocalDrag(${JSON.stringify(note)})`,
			20000,
		);
	};
	const gesture = async (destination, options) => {
		await h.waitFor(
			`(()=>{
			const v=app.workspace.activeLeaf.view.controller?.view,s=v?.v2;
			const key=v?.generation,last=window.__localDragStable;
			window.__localDragStable={key,stable:last?.key===key?last.stable+1:0};
			return !!s?.canLocalDrag(${JSON.stringify(note)})&&!s.drag?.active&&
				!s.drag?.instances[0]?.constructor.active&&window.__localDragStable.stable>=3;
		})()`,
			30000,
		);
		await h.gesture(grip, body(destination), { ...options, bodyDrag: true });
		await h.waitFor(`!document.querySelector('.jira-kanban-drag-ghost')`);
		await h.waitFor(
			`(()=>{const s=app.workspace.activeLeaf.view.controller?.view?.v2;return !s?.drag?.active&&!s?.drag?.instances[0]?.constructor.active;})()`,
		);
	};
	try {
		await reserve();
		const wrappedCard = surface + ` .jira-kanban-card[data-path="${other}"]`;
		for (const [selector, wrapped] of [
			[card, false],
			[wrappedCard, true],
		]) {
			const { x, y } = await titleGap(selector, wrapped);
			await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
			await h.client.send('Input.dispatchMouseEvent', {
				type: 'mousePressed',
				x,
				y,
				button: 'left',
				clickCount: 1,
			});
			await h.client.send('Input.dispatchMouseEvent', {
				type: 'mouseReleased',
				x,
				y,
				button: 'left',
				clickCount: 1,
			});
			assert.equal(await h.evaluate('app.workspace.getActiveFile().path'), path);
		}
		await shot('local-drag-title-gaps-en-dark');
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 760,
			height: 800,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`document.body.classList.replace('theme-dark','theme-light')`);
		await h.waitFor('innerWidth === 760');
		await titleGap(card, false);
		await titleGap(wrappedCard, true);
		await shot('local-drag-title-gaps-narrow-light');
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 1920,
			height: 1000,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(`document.body.classList.replace('theme-light','theme-dark')`);
		await gesture('done', {
			startAt: () => titleGap(card, false),
			permissionExpression: allowed('done'),
			onReady: async ({ start }) => {
				const ghost = await h.evaluate(
					`(()=>{const r=document.querySelector('.jira-kanban-drag-ghost').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};})()`,
				);
				assert(
					ghost.left <= start.x + 8 &&
						ghost.right >= start.x + 8 &&
						ghost.top <= start.y + 8 &&
						ghost.bottom >= start.y + 8,
					JSON.stringify({ ghost, start }),
				);
				await shot('local-drag-permissions-en-dark');
			},
		});
		await h.waitFor(
			`document.querySelector(${JSON.stringify(surface + ` [data-column-id="done"] .jira-kanban-card[data-path="${note}"]`)})`,
			30000,
		);
		assert((await h.readVault(note)).includes('stage: Done'));
		assert((await h.readVault(note)).includes('keep: preserved'));
		assert((await h.readVault(note)).endsWith('Ordinary body.\n'));
		h.check('only title text is a link, including on wrapped titles; empty title space starts a real drag', true);
		h.check(
			'physical whole-card local drag uses current permissions and one-property worker; native regrouping preserves body/unrelated properties without Jira identity',
			true,
		);

		let before = await h.readVault(note);
		await gesture('later', { permissionExpression: allowed('later'), cancel: true });
		await h.assertVaultUnchanged(note, before);
		await gesture('mixed', {
			permissionExpression: `document.querySelector(${JSON.stringify(surface + ' [data-column-id="mixed"]')})?.dataset.permission==='blocked'`,
		});
		await h.assertVaultUnchanged(note, before);
		assert.equal(await h.evaluate(`app.workspace.activeLeaf.view.file.path`), path);
		h.check(
			'Escape and blocked aggregated targets restore provisional DOM without writes or opening the note; no ranking/placement is saved',
			true,
		);

		await gesture('later', {
			permissionExpression: allowed('later'),
			onReady: async () => {
				await h.evaluate(
					`(async()=>{await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(note)}),fm=>{fm.stage='Later';});return null;})()`,
				);
				await h.waitFor(
					`${view}.v2.snapshot.cards.get(${JSON.stringify(note)})?.actualGroupValue.value==='Later'`,
				);
			},
		});
		assert((await h.readVault(note)).includes('stage: Later'));
		assert.equal(await h.evaluate(`app.workspace.activeLeaf.view.file.path`), path);
		h.check(
			'native source update during a physical gesture cancels the old intent and preserves a concurrent external stage edit',
			true,
		);

		before = await h.readVault(note);
		await gesture('done', {
			permissionExpression: allowed('done'),
			onReady: async () => {
				await h.evaluate(
					`(async()=>{await ${plugin}.propertyOwnership.release('stage',{basePath:${JSON.stringify(path)},viewId:'local-drag'});return null;})()`,
				);
			},
		});
		await h.assertVaultUnchanged(note, before);
		h.check(
			'ownership revoked after drag preflight is rechecked by the worker at drop and cannot grant a local write',
			true,
		);
		await reserve();
		await h.evaluate(`(()=>{
		const manager=app.fileManager,original=manager.processFrontMatter;
		manager.processFrontMatter=async function(file,callback){manager.processFrontMatter=original;await original.call(this,file,callback);throw new Error('fixture lost acknowledgement');};return null;
	})()`);
		await gesture('done', { permissionExpression: allowed('done') });
		await h.waitFor(
			`document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`,
			15000,
		);
		assert(await h.evaluate(`${view}.v2.canLocalDrag(${JSON.stringify(note)})`));
		await shot('local-drag-unconfirmed-en-dark');
		await h.click(card + ' [data-action="refresh-local-move"]');
		await h.waitFor(`!document.querySelector(${JSON.stringify(card + ' [data-local-move-state="unconfirmed"]')})`);
		assert((await h.readVault(note)).includes('stage: Done'));
		h.check(
			'a lost-ack drag shows local-unconfirmed feedback, disables body dragging and resolves only through read-only local Refresh',
			true,
		);

		await gesture('later', { touch: true, permissionExpression: allowed('later') });
		await h.waitFor(
			`document.querySelector(${JSON.stringify(surface + ` [data-column-id="later"] .jira-kanban-card[data-path="${note}"]`)})`,
			30000,
		);
		assert((await h.readVault(note)).includes('stage: Later'));
		h.check(
			'simulated long-press touch drag uses the same local path without desktop mutation transport (physical mobile remains unverified)',
			true,
		);
		const saved = await h.readVault(note);
		await h.evaluate(
			`(()=>{const v=${view},config=JSON.parse(v.config.get('jiraKanban'));config.mode='jira';v.config.set('jiraKanban',JSON.stringify(config));return null;})()`,
		);
		await h.waitFor(`${view}.v2.currentConfig()?.mode==='jira'&&${view}.v2.canLocalDrag(${JSON.stringify(note)})`);
		await h.assertVaultUnchanged(note, saved);
		await h.assertVaultUnchanged(other, originalOther);
		const actual = parse(await h.readVault(path));
		assert.deepEqual(JSON.parse(actual.views[0].jiraKanban).cardPlacement, {});
		assert.equal((await h.ledger()).length, offset);
		for (const key of ['pendingKanbanSync', 'outdatedKanbanStatus', 'connections', 'kanbanDefaults'])
			assert.deepEqual((await h.readSettings())[key], initial[key]);
		await h.evaluate(
			`(async()=>{await ${plugin}.propertyOwnership.release('stage',{basePath:${JSON.stringify(path)},viewId:'local-drag'});return null;})()`,
		);
		await h.restart();
		await h.assertVaultUnchanged(note, saved);
		assert.equal((await h.ledger()).length, offset);
		h.check(
			'switching to Jira mode does not mutate ordinary notes; local values survive physical restart with no remote calls, journals, placement or account/default changes',
			true,
		);
	} catch (error) {
		const state = await h.evaluate(
			`(()=>{const v=app.workspace.activeLeaf.view,s=v.controller?.view?.v2;return {file:v.file?.path,active:s?.drag?.active,canDrag:s?.canLocalDrag(${JSON.stringify(note)}),generation:s?.dragGeneration,permissions:[...(s?.board.querySelectorAll('[data-column-id]')??[])].map(el=>[el.dataset.columnId,el.dataset.permission])};})()`,
		);
		await shot('local-drag-failure');
		throw new Error(error.message + '; state=' + JSON.stringify(state));
	} finally {
		await h.evaluate(
			`(async()=>{await ${plugin}.propertyOwnership.release('stage',{basePath:${JSON.stringify(path)},viewId:'local-drag'});delete window.__localDragStable;return null;})()`,
		);
		await h.client.send('Emulation.clearDeviceMetricsOverride');
	}
}
