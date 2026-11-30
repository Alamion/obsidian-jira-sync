import assert from 'node:assert/strict';
import { enableTimekeep } from './v2-timekeep-proof.mjs';
import { run as withJiraBoard } from './v2-us3.mjs';

export async function run(h, context) {
	await enableTimekeep(h, context);
	await withJiraBoard(
		h,
		context,
		async ({ s, item, view, surface, card, shot }) => {
			const empty = '\n```timekeep\n{"entries":[]}\n```\n';
			const original = await h.readVault(item.path);
			await h.evaluate(`(async()=>{
			await app.vault.process(app.vault.getFileByPath(${JSON.stringify(item.path)}),text=>text+${JSON.stringify(empty)});
			const v=${view},c=JSON.parse(v.config.get('jiraKanban'));
			c.presentation.cardLayout.blocks.push({id:'timer-jira',kind:'integration',provider:'timekeep',showLabel:false,empty:'indicator'});
			v.config.set('jiraKanban',JSON.stringify(c));return null;
		})()`);
			const toggle = card + ' [data-action="timekeep-toggle"]';
			await h.waitFor(
				`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-label')==='Start'&&!!${view}.v2.saveHost.readOrigin()`,
				15000,
			);
			const remote = await s.remote(item),
				offset = (await h.ledger()).length;
			const entries = async () =>
				JSON.parse((await h.readVault(item.path)).match(/```timekeep\n([\s\S]*?)\n```/)[1]).entries;
			await h.click(toggle);
			await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-label')==='Stop'`);
			await h.click(toggle);
			await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-label')==='Start'`);
			assert.equal((await entries()).length, 1);
			assert((await entries())[0].endTime);
			await h.evaluate(`(()=>{
			const vault=app.vault,original=vault.process;
			vault.process=async function(file,callback){
				vault.process=original;
				const result=await original.call(this,file,callback);
				throw new Error('fixture lost Timekeep acknowledgement');
			};
		})()`);
			await h.click(toggle);
			await h.waitFor(
				`document.querySelector(${JSON.stringify(toggle)})?.disabled&&document.querySelector(${JSON.stringify(card + ' [data-timekeep]')})?.textContent.includes('Could not confirm')`,
			);
			assert.equal((await entries()).length, 2);
			await shot('timekeep-jira-uncertain-dark');
			await h.click(card + ' [data-action="timekeep-refresh"]');
			await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.disabled===false`);
			assert.equal(
				await h.evaluate(`document.querySelector(${JSON.stringify(toggle)}).getAttribute('aria-label')`),
				'Stop',
			);
			await h.click(toggle);
			await h.waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-label')==='Start'`);
			assert.equal((await entries()).length, 2);
			const after = await h.readVault(item.path);
			assert.equal(after.replace(/\n```timekeep\n[\s\S]*?\n```\n$/, ''), original);
			assert.equal((await h.ledger()).length, offset);
			assert.deepEqual((await s.remote(item)).fields.status, remote.fields.status);
			await h.evaluate(`(()=>{
			const v=${view},c=JSON.parse(v.config.get('jiraKanban'));
			c.presentation.cardLayout.blocks.find(b=>b.id==='timer-jira').visible=false;
			v.config.set('jiraKanban',JSON.stringify(c));return null;
		})()`);
			await h.waitFor(
				`!document.querySelector(${JSON.stringify(surface + ' [data-timekeep]')})&&!!${view}.v2.saveHost.readOrigin()`,
			);
			assert(
				await h.evaluate(
					`${view}.v2.runtime.getTimekeepCards().clock===null&&${view}.v2.runtime.getTimekeepCards().mounts.size===0`,
				),
			);
			await h.assertVaultUnchanged(item.path, after);
			h.check(
				'Jira-linked card timer never reaches Jira or changes note fields/body; lost acknowledgement refreshes without duplicate periods, and hiding the block disposes all mounts/clock',
				true,
			);
		},
		false,
		'v2-timekeep-jira',
	);
}
