import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH);
	const locale = process.env.E2E_LOCALE ?? 'en';
	assert.ok(['en', 'ru'].includes(locale));
	const plugin = `app.plugins.plugins['jira-sync']`;
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`typeof app!=='undefined' && app.workspace.layoutReady && !!${plugin}`);
	const change = (selector, value, event = 'input') => h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return null;
	})()`);
	const shot = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	const savedData = () => readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	const confirm = async (accept) => {
		await h.waitFor(`!!document.querySelector('.jira-confirm-modal')`);
		await h.evaluate(`(()=>{[...document.querySelectorAll('.jira-confirm-modal')].at(-1).querySelectorAll('button')[${accept ? 0 : 1}].click();return null})()`);
	};
	const closeEditor = async () => {
		await h.click('[data-mapping="close"]');
		await confirm(true);
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	};
	const openCatalog = async () => {
		await h.click('[data-mapping="catalog"]');
		await h.waitFor(`!!document.querySelector('.jira-mapping-catalog')`);
	};
	await h.evaluate(`(()=>{
		app.setting.open();app.setting.openTabById('jira-sync');
		const header=document.querySelector('[data-mapping="catalog"]').closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();return null;
	})()`);
	for (const name of ['catalog_existing', 'catalog_neighbour']) {
		await h.click('[data-mapping="open"]');
		await h.waitFor(`!!document.querySelector('[data-mapping="field-name"]')`);
		await change('[data-mapping="field-name"]', name);
		await h.click('[data-mapping="save"]');
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	}
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null})()`);
	const before = await savedData();
	const ledgerBefore = (await h.ledger()).length;
	await h.waitFor(`!document.querySelector('.notice')`);
	await openCatalog();
	const names = await h.evaluate(`[...document.querySelector('[data-mapping="catalog-select"]').options].map(option=>option.value)`);
	assert.equal(names.length, 19);
	for (const name of names) {
		await change('[data-mapping="catalog-select"]', name, 'change');
		h.check(`builtin ${name} shows both full readonly directions`, await h.evaluate(`(()=>{
			const modal=document.querySelector('.jira-mapping-catalog');
			return ['fromJira','toJira'].every(direction=>modal.querySelector('[data-catalog-source="'+direction+'"] code')?.textContent.includes('=>')) &&
				!modal.querySelector('textarea,[contenteditable="true"]');
		})()`));
	}
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	const authored = await h.evaluate(`Object.fromEntries([...document.querySelectorAll('[data-catalog-source]')].map(el=>[el.dataset.catalogSource,el.textContent]))`);
	h.check('catalog displays authored helper names, not minifier aliases', /markdownToAdf/.test(authored.toJira) && /adfToMarkdown/.test(authored.fromJira));
	for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
		await h.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
		await h.evaluate(`(()=>{document.body.classList.remove('theme-light','theme-dark');document.body.classList.add('theme-${theme}');document.querySelector('.jira-mapping-catalog .jira-kanban-inspector-list').scrollTop=0;return null})()`);
		await shot(`catalog-${locale}-${theme}-${width}`);
		h.check(`catalog actions remain inside viewport ${locale}/${theme}/${width}`, await h.evaluate(`(()=>{
			const modal=document.querySelector('.jira-mapping-catalog'),box=modal.getBoundingClientRect();
			return box.left>=0 && box.right<=innerWidth+1 && [...modal.querySelectorAll('button')].every(el=>{
				const r=el.getBoundingClientRect();return r.left>=box.left && r.right<=box.right && r.bottom<=innerHeight;
			});
		})()`));
	}
	await change('[data-mapping="catalog-select"]', 'comments', 'change');
	await h.evaluate(`(()=>{const pre=document.querySelector('[data-catalog-source="fromJira"]');pre.focus();return null})()`);
	for (const type of ['keyDown', 'keyUp'])
		await h.client.send('Input.dispatchKeyEvent', { type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 });
	await h.waitFor(`document.querySelector('[data-catalog-source="fromJira"]').scrollTop>0`);
	h.check('long readonly source remains keyboard-scrollable', true);
	await shot(`catalog-long-source-${locale}-narrow`);
	await h.click('[data-mapping="catalog-close"]');
	h.check('browsing/closing never saves settings or contacts Jira', await savedData() === before && (await h.ledger()).length === ledgerBefore);

	await openCatalog();
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	await change('[data-mapping="catalog-name"]', 'catalog_existing');
	await h.click('[data-mapping="catalog-copy"]');
	await shot(`catalog-replace-${locale}-narrow`);
	await confirm(false);
	h.check('cancel replacement preserves target name and saved settings', await h.evaluate(`document.querySelector('[data-mapping="catalog-name"]').value==='catalog_existing'`) && await savedData() === before);
	await h.click('[data-mapping="catalog-copy"]');
	await confirm(true);
	await h.waitFor(`!!document.querySelector('.jira-mapping-authoring')`);
	h.check('confirmed replacement opens a draft without saving', await savedData() === before && await h.evaluate(`document.querySelector('[data-mapping="field-name"]').value==='catalog_existing'`));
	await closeEditor();
	h.check('Discard keeps the replaced mapping unchanged', await savedData() === before);

	await openCatalog();
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	await change('[data-mapping="catalog-name"]', 'catalog_copy');
	await h.click('[data-mapping="catalog-copy"]');
	await h.waitFor(`!!document.querySelector('.jira-mapping-authoring')`);
	h.check('copy under another name opens a dirty draft only', await savedData() === before);
	await shot(`catalog-copy-editor-${locale}-narrow`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	let stored = JSON.parse(await savedData()), initial = JSON.parse(before);
	assert.deepEqual(stored.fieldMapping.fieldMappingsStrings.catalog_copy, { ...authored, jiraFieldName: 'description' });
	for (const name of Object.keys(initial.fieldMapping.fieldMappingsStrings))
		assert.deepEqual(stored.fieldMapping.fieldMappingsStrings[name], initial.fieldMapping.fieldMappingsStrings[name]);
	h.check('Save adds exact authored source and preserves all neighbours', true);
	h.check('copied helper expression executes correctly after Save', await h.evaluate(`${plugin}.settings.fieldMapping.fieldMappings.catalog_copy.toJira('Catalog example','3').type==='doc'`));
	h.check('renaming a builtin copy preserves the original Jira field target', await h.evaluate(`${plugin}.settings.fieldMapping.fieldMappings.catalog_copy.jiraFieldName==='description'`));

	await openCatalog();
	await change('[data-mapping="catalog-select"]', 'parent_key', 'change');
	await change('[data-mapping="catalog-name"]', 'catalog_existing');
	await h.click('[data-mapping="catalog-copy"]');
	await confirm(true);
	await h.waitFor(`!!document.querySelector('.jira-mapping-authoring')`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	stored = JSON.parse(await savedData());
	assert.equal(stored.fieldMapping.fieldMappingsStrings.catalog_existing.jiraFieldName, 'parent');
	assert.deepEqual(stored.fieldMapping.fieldMappingsStrings.catalog_neighbour, initial.fieldMapping.fieldMappingsStrings.catalog_neighbour);
	h.check('replacement Save retains builtin Jira tag and the unrelated neighbour', true);
	await openCatalog();
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	h.check('copy/replace cannot mutate builtin originals', await h.evaluate(`Object.fromEntries([...document.querySelectorAll('[data-catalog-source]')].map(el=>[el.dataset.catalogSource,el.textContent]))`).then((value) => JSON.stringify(value) === JSON.stringify(authored)));
	await h.click('[data-mapping="catalog-close"]');
	const after = await savedData();
	await h.click('[data-mapping-record="catalog_existing"] [data-mapping="edit"]');
	await change('[data-mapping="field-name"]', 'unsaved_catalog_draft');
	const draftSource = await h.evaluate(`document.querySelector('[data-mapping="expression"] .cm-content').textContent`);
	await h.click('[data-mapping="editor-catalog"]');
	await h.waitFor(`!!document.querySelector('.jira-mapping-catalog')`);
	for (const type of ['keyDown', 'keyUp'])
		await h.client.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
	await h.waitFor(`!document.querySelector('.jira-mapping-catalog')`);
	h.check('Escape from browsing preserves the underlying dirty editor', await h.evaluate(`document.querySelector('[data-mapping="field-name"]').value==='unsaved_catalog_draft' &&
		document.querySelector('[data-mapping="expression"] .cm-content').textContent===${JSON.stringify(draftSource)}`) && await savedData() === after);
	await h.click('[data-mapping="editor-catalog"]');
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	await change('[data-mapping="catalog-name"]', 'another_catalog_copy');
	await h.click('[data-mapping="catalog-copy"]');
	await h.waitFor(`!!document.querySelector('.jira-confirm-modal')`);
	await shot(`catalog-dirty-import-${locale}-narrow`);
	await confirm(false);
	h.check('declining to discard preserves the entire existing draft', await h.evaluate(`document.querySelector('[data-mapping="field-name"]').value==='unsaved_catalog_draft' &&
		document.querySelector('[data-mapping="expression"] .cm-content').textContent===${JSON.stringify(draftSource)}`));
	await h.click('[data-mapping="editor-catalog"]');
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	await change('[data-mapping="catalog-name"]', 'another_catalog_copy');
	await h.click('[data-mapping="catalog-copy"]');
	await confirm(true);
	h.check('accepted copy changes only the current editor until Save', await h.evaluate(`document.querySelector('[data-mapping="field-name"]').value==='another_catalog_copy' &&
		document.querySelector('[data-mapping="expression"] .cm-content').textContent.includes('adfToMarkdown')`) && await savedData() === after);
	await closeEditor();
	h.check('Discard after importing into an editor performs no save', await savedData() === after);
	await openCatalog();
	await change('[data-mapping="catalog-select"]', 'description', 'change');
	await change('[data-mapping="catalog-name"]', 'catalog_existing');
	await h.click('[data-mapping="catalog-copy"]');
	await h.waitFor(`!!document.querySelector('.jira-confirm-modal')`);
	await h.evaluate(`(()=>{
		window.__catalogValidation=${plugin}.settings.fieldMapping.enableFieldValidation;
		${plugin}.settings.fieldMapping.enableFieldValidation=!window.__catalogValidation;return null;
	})()`);
	try {
		await confirm(true);
		await h.waitFor(`!!document.querySelector('.jira-mapping-authoring')`);
		await h.click('[data-mapping="save"]');
		await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0`);
		h.check('external changes during replacement confirmation block Save and retain the editor', await savedData() === after &&
			await h.evaluate(`!!document.querySelector('.jira-mapping-authoring') && !document.querySelector('[data-mapping="save"]').disabled`));
	} finally {
		await h.evaluate(`(()=>{${plugin}.settings.fieldMapping.enableFieldValidation=window.__catalogValidation;delete window.__catalogValidation;return null})()`);
	}
	await closeEditor();
	h.check('catalog copy/Save does not send anything to Jira', (await h.ledger()).length === ledgerBefore);
}
