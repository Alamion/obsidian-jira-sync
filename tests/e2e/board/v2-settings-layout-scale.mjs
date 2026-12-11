import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parse, stringify } from 'yaml';

export const fixtures = ['v2-mixed'];
export async function run(h, { vaultPath, manifest }) {
	const root = dirname(process.env.REPORT_PATH), locale = process.env.E2E_LOCALE ?? 'en';
	const plugin = `app.plugins.plugins['jira-sync']`;
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`app.workspace.layoutReady && !!${plugin}`);
	const layout = {
		titleProperty: 'file.name',
		blocks: Array.from({ length: 24 }, (_, i) => ({
			id: `scale-${i}`, kind: 'text', property: `note.scale_${i}`,
			label: `Field ${i} — representative layout label`, showLabel: true, visible: true, empty: 'indicator',
		})),
		rows: Array.from({ length: 8 }, (_, i) => ({ id: `row-${i}`, blockIds: [0, 1, 2].map(n => `scale-${i * 3 + n}`) })),
	};
	const mappings = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [
		`scale_mapping_${String(i).padStart(3, '0')}`,
		{ fromJira: `issue.fields.summary\n/* Exact multiline source ${i}: ${'retained source '.repeat(20)} */`,
			toJira: 'value', jiraFieldName: `customfield_${i}` },
	]));
	const note = 'Layout scale.md';
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await app.vault.create(${JSON.stringify(note)},${JSON.stringify('---\n' +
			Array.from({ length: 24 }, (_, i) => `scale_${i}: "Fictional layout value ${i}. ${'Complete preview text '.repeat(8)}"`).join('\n') + '\n---\nRead-only layout preview fixture.\n')});
		p.settings.fieldMapping={...p.settings.fieldMapping,fieldMappingsStrings:${JSON.stringify(mappings)},fieldMappings:{}};
		for(const key of Object.keys(p.settings.collapsedSections))p.settings.collapsedSections[key]=key==='fieldMappings';
		await p.saveSettings();
		const result=await p.kanbanDefaultsStore.save(p.kanbanDefaultsStore.capture(),{
			schemaVersion:1,presentation:{cardLayout:${JSON.stringify(layout)}}
		});
		if(result.kind!=='confirmed')throw new Error('Fixture layout was not confirmed');
		await app.workspace.openLinkText(${JSON.stringify(note)},'',false);return null;
	})()`);
	await h.waitFor(`!!app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(note)}))?.frontmatter?.scale_23`);
	const openGlobal = async () => {
		await h.evaluate(`(()=>{
			app.setting.open();app.setting.openTabById('jira-sync');
			for(const selector of ['[data-section="kanban-defaults"]','[data-section="card-layout"]']){
				const header=document.querySelector(selector+' > .jira-collapsible-header');
				if(header.getAttribute('aria-expanded')==='false')header.click();
			}return null;
		})()`);
		await h.waitFor(`document.querySelectorAll('.jira-kanban-global-settings [data-layout-cell]').length===24`);
	};
	await openGlobal();
	const dataPath = join(vaultPath, '.obsidian/plugins/jira-sync/data.json');
	const before = await readFile(dataPath, 'utf8'), noteBefore = await h.readVault(note), offset = (await h.ledger()).length;
	const rows = '.jira-kanban-global-settings .jira-kanban-layout-builder > .jira-kanban-editor-root';
	const metrics = [];
	const shot = async name => {
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 10 });
		await h.waitFor(`!document.querySelector('.tooltip')`);
		await h.waitFor(`[...document.querySelectorAll('.jira-sync-settings, .jira-kanban-settings-modal')]
			.every(element=>element.getAnimations({subtree:true}).every(animation=>animation.playState!=='running'))`);
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	for (const theme of ['light', 'dark']) for (const width of [1440, 800]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{
			document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
			const editor=document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-editor');
			for(const details of editor.querySelectorAll('[data-layout-cell] details'))details.open=true;
			editor.scrollIntoView({block:'start'});return null;
		})()`);
		await shot(`layout-scale-${locale}-${theme}-${width}-start`);
		const measure = await h.evaluate(`(()=>{
			const list=document.querySelector('${rows}'),editor=list.closest('.jira-kanban-layout-editor'),
				preview=editor.querySelector('.jira-kanban-layout-preview');
			return {height:list.getBoundingClientRect().height,clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,
				clientWidth:list.clientWidth,scrollWidth:list.scrollWidth,overflow:getComputedStyle(list).overflowY,
				previewHeight:preview.getBoundingClientRect().height,previewScrollHeight:preview.scrollHeight,
				rows:list.querySelectorAll('[data-row-sort]').length,fields:list.querySelectorAll('[data-layout-cell]').length,
				addOutside:!list.contains(editor.querySelector('[data-action="add-layout-field"]')),
				applyOutside:!list.contains(document.querySelector('[data-action="apply-global-layout"]'))};
		})()`);
		metrics.push({ theme, width, ...measure });
		await writeFile(join(root, 'layout-scale-metrics.json'), JSON.stringify(metrics, null, 2));
		assert(measure.height <= 451 && measure.scrollHeight > measure.clientHeight, 'global layout rows must be bounded and scrollable');
		assert(measure.previewHeight <= 451, 'large global preview must be bounded');
		assert(measure.scrollWidth <= measure.clientWidth + 1 && measure.overflow === 'auto', 'no horizontal row clipping');
		assert(measure.addOutside && measure.applyOutside && measure.rows === 8 && measure.fields === 24, 'all fields and outer actions retained');
		await h.evaluate(`document.querySelector('${rows}').focus();null`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
		});
		await h.waitFor(`document.querySelector('${rows}').scrollTop>0`);
		await h.evaluate(`(()=>{
			document.querySelector('[data-layout-cell="scale-23"] input[type="text"][placeholder]').focus();return null;
		})()`);
		assert(await h.evaluate(`(()=>{
			const list=document.querySelector('${rows}'),r=list.getBoundingClientRect(),e=document.activeElement.getBoundingClientRect();
			return document.activeElement.closest('[data-layout-cell]')?.dataset.layoutCell==='scale-23' &&
				e.top>=r.top && e.bottom<=r.bottom;
		})()`), 'last layout field is reachable by keyboard focus');
		await shot(`layout-scale-${locale}-${theme}-${width}-tail`);
		await h.evaluate(`(()=>{
			const preview=document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-preview');
			preview.scrollTop=0;preview.focus();return null;
		})()`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
		});
		await h.waitFor(`document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-preview').scrollTop>0`);
		const previewTail = await h.evaluate(`(async()=>{
			const preview=document.querySelector('.jira-kanban-global-settings .jira-kanban-layout-preview');
			const tail=preview.querySelector('[data-block-id="scale-23"]');
			tail.scrollIntoView({block:'end',behavior:'instant'});
			await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
			const r=preview.getBoundingClientRect(),e=tail.getBoundingClientRect();
			return {fields:preview.querySelectorAll('[data-block-id]').length,
				regionTop:r.top,regionBottom:r.bottom,tailBottom:e.bottom,scrollTop:preview.scrollTop};
		})()`);
		await writeFile(join(root, `preview-tail-${locale}-${theme}-${width}.json`), JSON.stringify(previewTail, null, 2));
		// Native scroll offsets are integer pixels while layout boxes are fractional
		// (RU fixture: 832 vs 831.84375); compare at the captured device's 1px grid.
		assert(previewTail.fields === 24 &&
			Math.round(previewTail.tailBottom) <= Math.round(previewTail.regionBottom) &&
			Math.round(previewTail.tailBottom) >= Math.round(previewTail.regionTop),
			'all preview fields remain present and the final value can be revealed');
		await shot(`layout-scale-${locale}-${theme}-${width}-preview-tail`);
		for (const action of ['add-layout-field', 'apply-global-layout', 'discard-global-layout']) {
			await h.evaluate(`document.querySelector('[data-action="${action}"]').focus();null`);
			assert(await h.evaluate(`(()=>{
				const r=document.activeElement.getBoundingClientRect();
				return document.activeElement.dataset.action==='${action}' && r.top>=0 && r.bottom<=innerHeight;
			})()`), `${action} must remain reachable outside the row scroller`);
		}
		h.check(`24-field/8-row global layout and preview retain reachable controls ${locale}/${theme}/${width}`, true);
	}
	assert.equal(await readFile(dataPath, 'utf8'), before, 'browsing layout must not save');
	// Keyboard reorder remains draft-only, then explicit Apply gets real persistence/readback.
	await h.evaluate(`document.querySelector('[data-row-sort="row-7"] [data-row-grip]').focus();null`);
	for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
		type, key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38,
	});
	await h.waitFor(`document.querySelectorAll('${rows} [data-row-sort]')[6].dataset.rowSort==='row-7'`);
	assert.equal(await readFile(dataPath, 'utf8'), before, 'reorder stays a draft');
	await h.click('[data-action="apply-global-layout"]');
	await h.waitFor(`${plugin}.settings.kanbanDefaults.presentation.cardLayout.rows[6].id==='row-7'`);
	const saved = await h.readSettings();
	const expected = JSON.parse(before);
	[expected.kanbanDefaults.presentation.cardLayout.rows[6], expected.kanbanDefaults.presentation.cardLayout.rows[7]] =
		[expected.kanbanDefaults.presentation.cardLayout.rows[7], expected.kanbanDefaults.presentation.cardLayout.rows[6]];
	assert.deepEqual(saved, expected, 'Apply persists only the intended row order');
	await h.evaluate(`app.setting.close();null`);
	await openGlobal();
	assert(await h.evaluate(`document.querySelectorAll('${rows} [data-row-sort]')[6].dataset.rowSort==='row-7'`),
		'reopened layout reads the persisted row order');
	h.check('keyboard reorder stays draft-only until Apply and survives reopen without changing other settings', true);
	// Existing mapping inventory, now at the required scale; no second mapping store.
	const mappingBefore = await readFile(dataPath, 'utf8');
	await h.evaluate(`document.querySelector('.jira-field-mappings').scrollIntoView({block:'start'});null`);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-mapping-record]').length`), 100);
	for (const theme of ['light', 'dark']) for (const width of [1440, 800]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{
			document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');
			const list=document.querySelector('.jira-mapping-record-list');list.focus();list.scrollTop=0;list.scrollIntoView({block:'center'});
			return null;
		})()`);
		assert(await h.evaluate(`(()=>{
			const list=document.querySelector('.jira-mapping-record-list');
			return list.clientHeight<=500 && list.scrollHeight>list.clientHeight &&
				list.scrollWidth<=list.clientWidth+1 && !list.contains(document.querySelector('[data-mapping="open"]'));
		})()`), 'existing 100-mapping list stays bounded with Add outside');
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34,
		});
		await h.waitFor(`document.querySelector('.jira-mapping-record-list').scrollTop>0`);
		await h.evaluate(`document.querySelector('[data-mapping-record="scale_mapping_099"] [data-mapping="edit"]').focus();null`);
		await shot(`mapping-scale-${locale}-${theme}-${width}-tail`);
		for (const type of ['keyDown', 'keyUp']) await h.client.send('Input.dispatchKeyEvent', {
			type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
			...(type === 'keyDown' ? { text: '\r' } : {}),
		});
		await h.waitFor(`document.querySelector('[data-mapping="field-name"]')?.value==='scale_mapping_099'`);
		assert.equal(await h.evaluate(`document.querySelector('[data-mapping="expression"] .cm-content').textContent`),
			mappings.scale_mapping_099.fromJira.replace(/\n/g, ''), 'editor retains the exact source, not its inventory excerpt');
		await h.click('[data-mapping="close"]');
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
		h.check(`100 mapping records keep exact source and last keyboard Edit accessible ${locale}/${theme}/${width}`, true);
	}
	assert.equal(await readFile(dataPath, 'utf8'), mappingBefore, 'mapping inspection does not save');
	// The same editor inside a board uses its existing native modal scroller, not
	// the global-only inner row/preview bounds.
	await h.evaluate(`app.setting.close();null`);
	const legacy = JSON.parse(parse(await h.readVault(manifest.datasets['v2-mixed'].base)).views[0].jiraKanban);
	const board = 'Layout scale.base';
	const boardText = stringify({
		filters: { and: ['file.path == "Layout scale.md"'] },
		views: [{
			type: 'jira-kanban', name: 'Layout scale', groupBy: { property: 'scale_0', direction: 'ASC' },
			order: ['scale_0', 'scale_1'],
			jiraKanban: JSON.stringify({
				schemaVersion: 2, viewId: 'layout-scale-view', mode: 'jira',
				columnsByProperty: {}, unlistedPolicy: 'column', presentation: { cardLayout: layout },
				columnPresentation: {}, cardPlacement: {}, filters: legacy.filters,
				jira: { fields: legacy.fields, connectionBindings: [], meBindings: [], fieldTargets: [], statusBindings: [], routing: [] },
			}),
		}],
	});
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(board)},${JSON.stringify(boardText)});
		await app.workspace.openLinkText(${JSON.stringify(board)},'',false);return null;
	})()`);
	await h.waitFor(`!!document.querySelector('.workspace-leaf.mod-active .jira-kanban-v2')`, 30000);
	for (const theme of ['light', 'dark']) for (const width of [1440, 800]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');null`);
		await h.click('.workspace-leaf.mod-active .jira-kanban-v2 [data-action="board-menu"]');
		await h.waitFor(`(()=>{
			const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()===${JSON.stringify(locale === 'ru' ? 'Настройки доски' : 'Board settings')});
			if(!item)return false;item.dataset.layoutScaleSettings='true';return true;
		})()`);
		await h.click('[data-layout-scale-settings="true"]');
		await h.click('.jira-kanban-settings-v2 [data-section="card-layout"] > .jira-collapsible-header');
		await h.evaluate(`(()=>{
			const editor=document.querySelector('.jira-kanban-settings-v2 .jira-kanban-layout-editor');
			for(const details of editor.querySelectorAll('[data-layout-cell] details'))details.open=true;
			editor.scrollIntoView({block:'start'});return null;
		})()`);
		await shot(`layout-modal-${locale}-${theme}-${width}-start`);
		const modalMeasure = await h.evaluate(`(()=>{
			const modal=document.querySelector('.jira-kanban-settings-modal'),list=modal.querySelector('.jira-kanban-layout-rows');
			let owner=list.parentElement;
			while(owner && modal.contains(owner) &&
				!(/auto|scroll/.test(getComputedStyle(owner).overflowY) && owner.scrollHeight>owner.clientHeight))
				owner=owner.parentElement;
			return {owner:owner && (owner===modal || modal.contains(owner)) ? {
				className:owner.className,height:owner.clientHeight,scrollHeight:owner.scrollHeight
			}:null,maxHeight:getComputedStyle(list).maxHeight,fields:list.querySelectorAll('[data-layout-cell]').length};
		})()`);
		await writeFile(join(root, `layout-modal-metrics-${locale}-${theme}-${width}.json`), JSON.stringify(modalMeasure, null, 2));
		assert(modalMeasure.owner && modalMeasure.owner.height < 900 && modalMeasure.maxHeight === 'none' && modalMeasure.fields === 24,
			'board layout reuses its actual native modal scroll owner without a second bounded row scroller');
		await h.evaluate(`document.querySelector('.jira-kanban-settings-v2 [data-layout-cell="scale-23"] input[type="text"][placeholder]').focus();null`);
		assert(await h.evaluate(`(()=>{
			const modal=document.querySelector('.jira-kanban-settings-modal'),r=modal.getBoundingClientRect(),
				e=document.activeElement.getBoundingClientRect();
			return document.activeElement.closest('[data-layout-cell]')?.dataset.layoutCell==='scale-23' &&
				e.top>=r.top && e.bottom<=r.bottom;
		})()`), 'last view-layout field stays reachable through native modal scrolling');
		await shot(`layout-modal-${locale}-${theme}-${width}-tail`);
		await h.click('[data-action="cancel-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-modal')`);
		assert.equal(await h.readVault(board), boardText, 'view layout browsing/Cancel does not save the Base');
		h.check(`24-field view layout keeps native modal scroll and Cancel semantics ${locale}/${theme}/${width}`, true);
	}
	assert.equal(await readFile(dataPath, 'utf8'), mappingBefore, 'view inspection does not change settings');
	assert.equal(await h.readVault(note), noteBefore);
	assert.equal((await h.ledger()).length, offset);
	h.check('layout/mapping scale checks preserve notes and dispatch no Jira requests', true);
}
