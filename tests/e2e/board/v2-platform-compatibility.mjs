import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { connect } from '../cdp-client.mjs';

export async function run(h) {
	const root = dirname(process.env.REPORT_PATH);
	await h.evaluate(`localStorage.setItem('language','en');null`);
	await h.reload(`typeof app!=='undefined' && app.workspace.layoutReady && !!app.plugins.plugins['jira-sync']`);
	const before = (await h.client.send('Target.getTargets')).targetInfos.map((target) => target.targetId);
	await h.evaluate(`(async()=>{
		window.__boardExternalCapture.allowInternalPopout=true;
		let leaf;
		try { leaf=app.workspace.openPopoutLeaf({width:1000,height:800}); }
		finally { window.__boardExternalCapture.allowInternalPopout=false; }
		window.__t053PopoutLeaf=leaf;
		await leaf.openFile(app.vault.getFileByPath('moves.base'));
		return null;
	})().catch(error=>{throw new Error(error.message+'; destinations='+JSON.stringify(window.__boardExternalCapture.destinations))})`);
	let popup;
	try {
		await h.waitFor(
			`(()=>{
			const leaf=window.__t053PopoutLeaf,view=leaf?.view?.controller?.view;
			return view?.latest?.snapshot.cards.size>0 && view.frame===null &&
				leaf.view.containerEl.ownerDocument.defaultView!==window;
		})()`,
			30000,
		);
		const targets = (await h.client.send('Target.getTargets')).targetInfos;
		const target = targets.find((entry) => entry.type === 'page' && !before.includes(entry.targetId));
		if (!target) throw new Error('Owned Obsidian popout target was not created');
		popup = await connect(process.env.CDP_PORT, { targetId: target.targetId });
		await popup.send('Page.bringToFront');
		h.check('a real separate Obsidian popout renders the board', true);
		await h.evaluate(`(()=>{
			const leaf=window.__t053PopoutLeaf,view=leaf.view.controller.view;
			const win=leaf.view.containerEl.ownerDocument.defaultView;
			const stats=window.__t053PopoutStats={requested:0,rendered:0,cancelled:0};
			const request=win.requestAnimationFrame.bind(win),cancel=win.cancelAnimationFrame.bind(win);
			win.requestAnimationFrame=(fn)=>{stats.requested++;return request(ts=>{stats.rendered++;fn(ts)})};
			win.cancelAnimationFrame=(id)=>{stats.cancelled++;return cancel(id)};
			view.scheduleRender();return null;
		})()`);
		await h.waitFor(
			`window.__t053PopoutStats.rendered>0 && window.__t053PopoutLeaf.view.controller.view.frame===null`,
		);
		h.check('board render frames run in the actual popout owner window', true);
		const { data } = await popup.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, 'platform-popout-board.png'), Buffer.from(data, 'base64'));
		await h.evaluate(`(()=>{
			const leaf=window.__t053PopoutLeaf;
			leaf.view.controller.view.scheduleRender();
			leaf.detach();return null;
		})()`);
		await h.waitFor('window.__t053PopoutStats.cancelled>0');
		h.check('disposing the popout cancels its pending render in the same window', true);
	} finally {
		popup?.close();
		await h.evaluate(`(()=>{
			window.__t053PopoutLeaf?.detach();
			window.__boardExternalCapture.allowInternalPopout=false;
			delete window.__t053PopoutLeaf;delete window.__t053PopoutStats;return null;
		})()`);
	}

	await h.client.send('Page.bringToFront');
	await h.evaluate(`app.commands.executeCommandById('jira-sync:batch-fetch-issues-jira');null`);
	await h.waitFor(`document.querySelector('.modal textarea')`);
	await h.evaluate(`(()=>{
		const modal=document.querySelector('.modal'),plugin=app.plugins.plugins['jira-sync'];
		window.__t053RestoreSettings={save:plugin.saveSettings,connections:structuredClone(plugin.settings.connections)};
		plugin.saveSettings=async()=>{throw new Error('synthetic-settings-failure')};
		const name=modal.querySelector('input[placeholder="Preset name"]');
		name.value='Platform fixture';name.dispatchEvent(new Event('input',{bubbles:true}));
		const query=modal.querySelector('textarea');query.value='project = FIXTURE';
		query.dispatchEvent(new Event('input',{bubbles:true}));
		[...modal.querySelectorAll('button')].find(button=>button.textContent==='Save').click();return null;
	})()`);
	try {
		await h.waitFor(
			`[...document.querySelectorAll('.notice')].some(notice=>notice.textContent.includes('Could not save settings'))`,
		);
		await h.waitFor(`(()=>{
			const notice=[...document.querySelectorAll('.notice')].find(el=>el.textContent.includes('Could not save settings'));
			if(!notice)return false;
			const box=notice.getBoundingClientRect();
			return box.width>0 && box.left>=0 && box.right<=innerWidth+1;
		})()`);
		h.check('an async preset save rejection produces native feedback without unhandled rejection', true);
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, 'platform-preset-save-failure.png'), Buffer.from(data, 'base64'));
	} finally {
		await h.evaluate(`(()=>{
			const plugin=app.plugins.plugins['jira-sync'],saved=window.__t053RestoreSettings;
			plugin.saveSettings=saved.save;plugin.settings.connections=saved.connections;
			delete window.__t053RestoreSettings;
			document.querySelector('.modal .modal-close-button')?.click();return null;
		})()`);
	}
}
