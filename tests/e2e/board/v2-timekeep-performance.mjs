import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { enableTimekeep } from './v2-timekeep-proof.mjs';

export async function run(h, context) {
	const version = await enableTimekeep(h, context).catch((error) => {
		throw new Error(`Enable native Timekeep: ${error}`);
	});
	const folder = 'timekeep-load-cards',
		base = 'Timekeep load.base',
		count = 120;
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	const entries = Array.from({ length: 32 }, (_, index) => ({
		name: `Period ${index + 1}`,
		startTime: new Date(Date.UTC(2026, 10, 25, 0, index * 15)).toISOString(),
		endTime: new Date(Date.UTC(2026, 10, 25, 0, index * 15 + 10)).toISOString(),
		subEntries: null,
	}));
	const content = '---\nstage: Inbox\n---\nBefore\n```timekeep\n' + JSON.stringify({ entries }) + '\n```\nAfter\n';
	const config = {
		schemaVersion: 2,
		viewId: 'timekeep-load',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': [{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false }],
		},
		unlistedPolicy: 'column',
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		presentation: {
			cardLayout: {
				titleProperty: 'file.name',
				blocks: [{ id: 'timer', kind: 'integration', provider: 'timekeep', showLabel: false, empty: 'omit' }],
			},
		},
		jira: {
			fields: legacy.fields,
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	await h
		.evaluate(
			`(()=>{
		globalThis.__timekeepFixtureCreate={status:'creating'};
		void (async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		for(let i=0;i<${count};i++) await app.vault.create(${JSON.stringify(folder)}+'/'+String(i).padStart(3,'0')+'.md',${JSON.stringify(content)});
		await app.vault.create(${JSON.stringify(base)},${JSON.stringify(
			stringify({
				filters: { and: [`file.inFolder("${folder}")`] },
				views: [
					{
						type: 'jira-kanban',
						name: 'Timekeep load',
						groupBy: { property: 'stage', direction: 'ASC' },
						order: ['file.name', 'stage'],
						jiraKanban: JSON.stringify(config),
					},
				],
			}),
		)});
		})().then(()=>{globalThis.__timekeepFixtureCreate={status:'ready'};})
			.catch(error=>{globalThis.__timekeepFixtureCreate={status:'failed',error:String(error)};});
		return null;
	})()`,
		)
		.catch((error) => {
			throw new Error(`Create the 120-note fixture: ${error}`);
		});
	await h.waitFor(`['ready','failed'].includes(globalThis.__timekeepFixtureCreate?.status)`, 120000);
	const fixture = await h.evaluate(`globalThis.__timekeepFixtureCreate`);
	assert.equal(fixture.status, 'ready', fixture.error);
	await h.waitFor(
		`app.vault.getMarkdownFiles().filter(file=>file.path.startsWith(${JSON.stringify(folder + '/')})).every(file=>app.metadataCache.getFileCache(file)?.frontmatter?.stage==='Inbox')`,
		60000,
	);
	const offset = (await h.ledger()).length;
	await h.evaluate(`(()=>{
		const vault=app.vault,cached=vault.cachedRead,read=vault.read;
		globalThis.__timerLoad={cached:0,reads:0,start:performance.now(),restore:()=>{vault.cachedRead=cached;vault.read=read;}};
		vault.cachedRead=function(file){if(file.path.startsWith(${JSON.stringify(folder + '/')}))__timerLoad.cached++;return cached.call(this,file);};
		vault.read=function(file){if(file.path.startsWith(${JSON.stringify(folder + '/')}))__timerLoad.reads++;return read.call(this,file);};
	})()`);
	try {
		await h.evaluate(`app.workspace.openLinkText(${JSON.stringify(base)},'',false).then(()=>null)`);
		const ready = `(()=>{const v=app.workspace.activeLeaf.view.controller?.view;if(v?.v2?.snapshot.cards.size!==${count})return false;const buttons=[...v.v2.el.querySelectorAll('[data-action="timekeep-toggle"]')];return buttons.length>=40&&buttons.every(button=>!button.disabled);})()`;
		await h.waitFor(ready, 30000);
		const cold = await h.evaluate(
			`({ms:performance.now()-__timerLoad.start,cached:__timerLoad.cached,reads:__timerLoad.reads})`,
		);
		assert(cold.cached >= 40 && cold.cached < count, 'Initial card construction must be genuinely lazy');
		const warmMs = [];
		for (let index = 0; index < 3; index++) {
			const label = `warm-${index}`;
			await h.evaluate(
				`(()=>{const v=app.workspace.activeLeaf.view.controller.view,c=JSON.parse(v.config.get('jiraKanban'));c.presentation.cardLayout.blocks[0].label=${JSON.stringify(label)};__timerLoad.warm=performance.now();v.config.set('jiraKanban',JSON.stringify(c));v.onDataUpdated();})()`,
			);
			await h.waitFor(
				`(${ready})&&app.workspace.activeLeaf.view.controller.view.v2.decoded.config.presentation.cardLayout.blocks[0].label===${JSON.stringify(label)}`,
				30000,
			);
			warmMs.push(await h.evaluate(`performance.now()-__timerLoad.warm`));
			assert.equal(
				await h.evaluate(`__timerLoad.cached`),
				cold.cached,
				'Warm remounts must not reread note bodies',
			);
			assert.equal(await h.evaluate(`__timerLoad.reads`), cold.reads);
		}
		for (let pass = 0; pass < 5; pass++) {
			const before = await h.evaluate(`__timerLoad.cached`);
			if (before === count) break;
			await h.evaluate(
				`(()=>{const body=document.querySelector('.workspace-leaf.mod-active .jira-kanban-column-body');body.scrollTop=body.scrollHeight;body.dispatchEvent(new Event('scroll'));})()`,
			);
			await h.waitFor(`__timerLoad.cached>${before}`, 15000);
		}
		await h.waitFor(
			`document.querySelectorAll('.workspace-leaf.mod-active [data-action="timekeep-toggle"]').length===${count}&&${ready}`,
		);
		assert.equal(await h.evaluate(`__timerLoad.cached`), count);
		const result = { version, cards: count, periodsPerCard: entries.length, cold, warmMs };
		await writeFile(
			join(dirname(context.vaultPath), 'timekeep-load-metrics.json'),
			JSON.stringify(result, null, 2),
		);
		assert(cold.ms < 8000, JSON.stringify(result));
		assert(
			warmMs.every((ms) => ms < 5000),
			JSON.stringify(result),
		);
		assert.equal((await h.ledger()).length, offset);
		h.check(
			'120-card full model initially materializes only a prefix; scrolling reads each tracker file once, and three warm remounts perform zero further reads without Jira traffic',
			true,
		);
	} finally {
		await h.evaluate(`(()=>{__timerLoad.restore();delete globalThis.__timerLoad;})()`);
	}
}
