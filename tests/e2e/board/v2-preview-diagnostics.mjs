import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { prepareV2Preview } from '../prepare-v2-preview.mjs';

export const fixtures = [];
export async function run(h, { vaultPath }) {
	const preview = await prepareV2Preview(
		join(dirname(vaultPath), 'manual-diagnostics-demo'),
		join(vaultPath, '.obsidian/plugins/jira-sync'),
	);
	const notes = await Promise.all(
		(await readdir(join(preview.vault, 'Notes'))).map(async (name) => ({
			path: 'Notes/' + name,
			text: await readFile(join(preview.vault, 'Notes', name), 'utf8'),
		})),
	);
	const demo = await readFile(join(preview.vault, 'Diagnostics Demo.base'), 'utf8'),
		healthy = await readFile(join(preview.vault, 'V2 Review.base'), 'utf8');
	const offset = (await h.ledger()).length;
	const inspectLayout = async (name) => {
		for (const [theme, width, height] of [
			['dark', 1920, 1080],
			['light', 900, 650],
			['dark', 420, 600],
			['light', 420, 600],
		]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width,
				height,
				deviceScaleFactor: 1,
				mobile: false,
			});
			await h.evaluate(
				`document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}')`,
			);
			await h.waitFor(
				`(()=>{const el=document.querySelector('.jira-kanban-inspector-modal');return el&&el.getBoundingClientRect().bottom<=innerHeight;})()`,
			);
			const bounds = await h.evaluate(
				`(()=>{const modal=document.querySelector('.jira-kanban-inspector-modal'),content=modal.querySelector('.modal-content'),list=modal.querySelector('.jira-kanban-inspector-list'),footer=modal.querySelector('.jira-kanban-inspector-footer');return {outer:modal.scrollHeight-modal.clientHeight,content:content.scrollHeight-content.clientHeight,listHeight:list.clientHeight,listOverflow:list.scrollHeight-list.clientHeight,footerBottom:footer.getBoundingClientRect().bottom,modalBottom:modal.getBoundingClientRect().bottom,horizontal:content.scrollWidth-content.clientWidth};})()`,
			);
			assert(bounds.outer <= 1 && bounds.content <= 1 && bounds.horizontal <= 1, JSON.stringify(bounds));
			assert(bounds.listHeight >= 100 && bounds.footerBottom <= bounds.modalBottom, JSON.stringify(bounds));
			assert(bounds.listOverflow > 0, JSON.stringify(bounds));
			assert(
				await h.evaluate(
					`Array.from(document.querySelectorAll('.jira-kanban-inspector-controls .setting-item-name')).every(el=>el.clientWidth>=100)`,
				),
				'control labels must not collapse to a single-character column',
			);
			const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(
				join(dirname(vaultPath), `${name}-${theme}-${width}.png`),
				Buffer.from(image.data, 'base64'),
			);
		}
		await h.client.send('Emulation.clearDeviceMetricsOverride');
		await h.evaluate(`document.body.classList.remove('theme-light');document.body.classList.add('theme-dark')`);
		h.check(
			name + ': fixed controls/footer and one scrolling results region in light/dark and narrow/short viewports',
			true,
		);
	};
	await h.evaluate(
		`(async()=>{if(app.vault.getAbstractFileByPath('Notes'))throw new Error('Fixture destination exists');await app.vault.createFolder('Notes');await Promise.all(${JSON.stringify(notes)}.map(note=>app.vault.create(note.path,note.text)));await app.vault.create('Diagnostics Demo.base',${JSON.stringify(demo)});await app.vault.create('V2 Review.base',${JSON.stringify(healthy)});await app.workspace.openLinkText('Diagnostics Demo.base','',false);return null;})()`,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		button = surface + ' [data-action="board-diagnostics"]';
	await h.waitFor(
		`(()=>{const view=app.workspace.activeLeaf.view.controller.view;if(view.v2?.snapshot.cards.size!==429||!app.vault.getMarkdownFiles().filter(file=>file.path.startsWith('Notes/')).every(file=>app.metadataCache.getFileCache(file)?.frontmatter?.summary))return false;const state=globalThis.__previewDiagnosticGeneration??={generation:-1,stable:0};if(state.generation!==view.generation){state.generation=view.generation;state.stable=0;}else state.stable++;return state.stable>=3;})()`,
		30000,
	);
	await h.evaluate(`delete globalThis.__previewDiagnosticGeneration`);
	await h.click(surface + ' [data-action="inspect-hidden"]');
	await h.waitFor(`document.querySelector('.jira-kanban-hidden-notes')`);
	const hiddenImage = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(vaultPath), 'preview-hidden-notes.png'), Buffer.from(hiddenImage.data, 'base64'));
	await inspectLayout('hidden-notes');
	assert(
		await h.evaluate(
			`(()=>{const row=document.querySelector('[data-hidden-path]');return row.tagName==='BUTTON'&&!row.querySelector('button')&&row.querySelector('.jira-kanban-inspector-note-meta')?.textContent.includes('V2-')&&row.querySelector('.jira-kanban-inspector-note-title').textContent.length>0;})()`,
		),
	);
	await h.evaluate(
		`(()=>{const search=document.querySelector('.jira-kanban-hidden-notes input');search.value='card-002.md';search.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-hidden-path]').length`), 1);
	await h.evaluate(
		`(()=>{const workspace=app.workspace,original=workspace.openLinkText;globalThis.__rowOriginalOpen=original;workspace.openLinkText=function(...args){const opening=original.apply(this,args);globalThis.__rowOpening=opening;return opening;};})()`,
	);
	await h.evaluate(`document.querySelector('[data-hidden-path]').focus()`);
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
	await h.waitFor(
		`app.workspace.activeLeaf.view.file?.path==='Notes/card-002.md'&&!document.querySelector('.jira-kanban-hidden-notes')`,
	);
	await h.evaluate(
		`(async()=>{try{await globalThis.__rowOpening;}finally{app.workspace.openLinkText=globalThis.__rowOriginalOpen;delete globalThis.__rowOpening;delete globalThis.__rowOriginalOpen;}return null;})()`,
	);
	await h.evaluate(`(async()=>{await app.workspace.openLinkText('Diagnostics Demo.base','',false);return null;})()`);
	try {
		await h.waitFor(
			`(()=>{const view=app.workspace.activeLeaf.view.controller?.view;if(view?.v2?.snapshot.cards.size!==429)return false;const state=globalThis.__rowGeneration??={generation:-1,stable:0};if(state.generation!==view.generation){state.generation=view.generation;state.stable=0;}else state.stable++;return state.stable>=3;})()`,
			30000,
		);
	} catch (error) {
		const state = await h.evaluate(
			`(()=>{const leaf=app.workspace.activeLeaf,view=leaf.view.controller?.view;return {path:leaf.view.file?.path,type:leaf.view.getViewType(),view:!!view,v2:!!view?.v2,cards:view?.v2?.snapshot?.cards.size,generation:view?.generation,warning:document.querySelector('.jira-kanban-warning')?.textContent,config:view?.config?.get('jiraKanban'),text:document.querySelector('.workspace-leaf.mod-active')?.textContent?.slice(0,1500)};})()`,
		);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), 'preview-reopen-failure.png'), Buffer.from(image.data, 'base64'));
		throw new Error(`${error.message}; native reopen state: ${JSON.stringify(state)}`);
	}
	await h.evaluate(`delete globalThis.__rowGeneration`);
	h.check(
		'Hidden notes exposes compact title/path/key/status metadata and opens the exact note with native keyboard activation',
		true,
	);
	await h.waitFor(`document.querySelector(${JSON.stringify(button)})?.textContent.includes('1')`, 30000);
	assert(
		(await h.evaluate(`document.querySelector(${JSON.stringify(button)}).getAttribute('aria-label')`)).includes(
			'12',
		),
	);
	assert(
		await h.evaluate(
			`document.querySelectorAll(${JSON.stringify(surface + ' [data-action="card-diagnostics"]')}).length>0`,
		),
	);
	await h.click(button);
	await h.waitFor(`document.querySelector('.jira-kanban-diagnostics')`);
	assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-diagnostics select option').length`), 2);
	assert.equal(
		await h.evaluate(`document.querySelectorAll('.jira-kanban-diagnostics [data-diagnostic-path]').length`),
		8,
	);
	assert(
		(await h.evaluate(`document.querySelector('.jira-kanban-diagnostics').textContent`)).includes(
			'no longer matches',
		),
	);
	await inspectLayout('diagnostics');
	assert(
		await h.evaluate(
			`(()=>{const row=document.querySelector('[data-diagnostic-path]');return row.tagName==='BUTTON'&&!row.querySelector('button')&&row.querySelector('.jira-kanban-inspector-note-meta')?.textContent.includes('V2-')&&row.querySelector('.jira-kanban-inspector-note-title').textContent.length>0;})()`,
		),
	);
	const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(vaultPath), 'preview-diagnostics-demo.png'), Buffer.from(image.data, 'base64'));
	h.check(
		'the exact open-v2-preview fixture exposes Diagnostics with 12 deliberately stale bindings, visible warning icons and eight-row pagination',
		true,
	);
	const diagnosticPath = await h.evaluate(`document.querySelector('[data-diagnostic-path]').dataset.diagnosticPath`);
	await h.evaluate(
		`(()=>{const workspace=app.workspace,original=workspace.openLinkText;globalThis.__rowOriginalOpen=original;workspace.openLinkText=function(...args){const opening=original.apply(this,args);globalThis.__rowOpening=opening;return opening;};})()`,
	);
	await h.click('[data-diagnostic-path] .jira-kanban-inspector-note-path');
	await h.waitFor(
		`app.workspace.activeLeaf.view.file?.path===${JSON.stringify(diagnosticPath)}&&!document.querySelector('.jira-kanban-diagnostics')`,
	);
	await h.evaluate(
		`(async()=>{try{await globalThis.__rowOpening;}finally{app.workspace.openLinkText=globalThis.__rowOriginalOpen;delete globalThis.__rowOpening;delete globalThis.__rowOriginalOpen;}return null;})()`,
	);
	h.check('clicking diagnostic row metadata opens the exact note without an inner Open button', true);
	await h.evaluate(`(async()=>{await app.workspace.openLinkText('V2 Review.base','',false);return null;})()`);
	await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===429`, 30000);
	assert.equal(await h.evaluate(`document.querySelector(${JSON.stringify(button)}).hidden`), true);
	const settings = await h.readSettings();
	assert.equal(settings.pendingKanbanSync.entries.length, 0);
	assert.equal(settings.outdatedKanbanStatus.entries.length, 0);
	assert.equal((await h.ledger()).length, offset);
	await h.assertVaultUnchanged('Diagnostics Demo.base', demo);
	for (const note of notes.slice(0, 12)) await h.assertVaultUnchanged(note.path, note.text);
	h.check(
		'healthy preview views stay clean; the demo creates no pending/outdated journal, auto-binding, note edits or Jira requests',
		true,
	);
}
