import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { dragEditor } from './editor-drag.mjs';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const source = manifest.datasets['v2-mixed'],
		path = 'V2 settings and collapse.base',
		legacy = JSON.parse(parse(await h.readVault(source.base)).views[0].jiraKanban);
	const note = source.paths[0],
		duplicate = source.paths[1],
		stamp = await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(note)}).stat.ctime`);
	const labels = ['В работе / In progress', 'Ожидает проверки / Awaiting review', 'Готово / Ready', 'Backlog'];
	const config = {
		schemaVersion: 2,
		viewId: 'settings-collapse-review',
		mode: 'jira',
		columnsByProperty: {
			'note.stage': ['Inbox', 'Doing', 'Review', 'Done'].map((value, index) => ({
				id: `stage-${index}`,
				label: labels[index],
				representedValues: [value],
				collapsed: false,
			})),
		},
		unlistedPolicy: 'column',
		fallbackCollapsed: { unlisted: false, noValue: false },
		presentation: {
			columnWidth: 280,
			cardLayout: {
				titleProperty: 'note.summary',
				blocks: [{ id: 'status', property: 'note.status', kind: 'text', showLabel: true, empty: 'omit' }],
			},
		},
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: [
				{ path: note, fileCtime: stamp, issueKey: 'V2-1', connectionId: 'fixture-a' },
				{ path: 'outside-source.md', fileCtime: 42, issueKey: 'OUT-1', connectionId: 'fixture-a' },
			],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const base = {
		filters: { and: ['file.inFolder("v2-mixed-cards")'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Settings review',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'status', 'key'],
				sort: [{ property: 'file.name', direction: 'ASC' }],
				jiraKanban: JSON.stringify(config),
			},
		],
	};
	const ledger = (await h.ledger()).length,
		noteBefore = await h.readVault(note);
	const suggestionNote = source.paths[2],
		suggestionOriginal = await h.readVault(suggestionNote);
	await h.evaluate(
		`(async()=>{const file=app.vault.getFileByPath(${JSON.stringify(suggestionNote)}),connection=app.plugins.plugins['jira-sync'].settings.connections.find(connection=>connection.connectionId==='fixture-b');await app.fileManager.processFrontMatter(file,frontmatter=>{frontmatter.link=connection.jiraUrl.replace(/\\/$/,'')+'/browse/'+frontmatter.key;frontmatter.self=connection.jiraUrl.replace(/\\/$/,'')+'/rest/api/3/issue/'+frontmatter.key;});return null;})()`,
	);
	const suggestionFixture = await h.readVault(suggestionNote);
	await h.waitFor(
		`typeof app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(suggestionNote)}))?.frontmatter?.link==='string'`,
	);
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(path)},${JSON.stringify(stringify(base))});await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
	);
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2',
		column = (id) => `${surface} [data-column-id="stage-${id}"]`;
	// The accepted progressive renderer intentionally does not materialize the full source.
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length>0 &&
		[...document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-count')})].reduce((sum,el)=>sum+Number(el.textContent),0)===429`,
		30000,
	);
	await h.waitFor(
		`Array.from(document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')})).every(card=>!!card.dataset.key)`,
		30000,
	);
	const shot = async (name) => {
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
		await h.evaluate(
			`document.getAnimations().forEach(animation=>{if(animation instanceof CSSTransition) animation.finish();})`,
		);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const waitSaved = async (id) =>
		h.waitFor(
			`JSON.parse(app.plugins.plugins['jira-sync'].kanbanRuntime.documents.get(${JSON.stringify(path)})?.value.views[0].jiraKanban ?? '{}').columnsByProperty?.['note.stage']?.[${id}]?.collapsed===true && !document.querySelector(${JSON.stringify(column(id) + ' [data-action="toggle-column"]')})?.disabled`,
		);
	await h.evaluate(
		`(()=>{const runtime=app.plugins.plugins['jira-sync'].kanbanRuntime,original=runtime.verifyBoardSave;window.__collapseOriginal=original;runtime.verifyBoardSave=async function(...args){await new Promise(resolve=>window.__releaseCollapse=resolve);return original.apply(this,args);};const el=document.querySelector(${JSON.stringify(column(0))});el.querySelector('[data-action="toggle-column"]').addEventListener('click',()=>{const clicked=performance.now();window.__collapsePaint=new Promise(resolve=>requestAnimationFrame(()=>resolve({elapsed:performance.now()-clicked,collapsed:el.classList.contains('is-collapsed'),body:getComputedStyle(el.querySelector('.jira-kanban-column-body')).display,whiteSpace:getComputedStyle(el.querySelector('.jira-kanban-column-title')).whiteSpace})));},{once:true,capture:true});return null;})()`,
	);
	try {
		await h.evaluate(
			`window.__retainedCardTitle=document.querySelector(${JSON.stringify(surface + ' .jira-kanban-summary')})`,
		);
		await h.click(column(0) + ' [data-action="toggle-column"]');
		const paint = await h.evaluate(`window.__collapsePaint`);
		assert(paint.elapsed < 250, JSON.stringify(paint));
		assert.equal(paint.collapsed, true);
		assert.equal(paint.body, 'none');
		assert.equal(paint.whiteSpace, 'nowrap');
		await h.click(column(0) + ' [data-action="toggle-column"]');
		assert.equal(
			await h.evaluate(`document.querySelector(${JSON.stringify(column(0))}).classList.contains('is-collapsed')`),
			false,
		);
		await h.click(column(0) + ' [data-action="toggle-column"]');
		assert.equal(
			await h.evaluate(`document.querySelector(${JSON.stringify(column(0))}).classList.contains('is-collapsed')`),
			true,
		);
		h.check(
			'collapse paints within 250 ms while persistence verification is deliberately held, without waiting for disk',
			true,
			JSON.stringify(paint),
		);
	} finally {
		await h.evaluate(
			`(()=>{window.__releaseCollapse?.();const runtime=app.plugins.plugins['jira-sync'].kanbanRuntime;if(window.__collapseOriginal)runtime.verifyBoardSave=window.__collapseOriginal;return null;})()`,
		);
	}
	await waitSaved(0);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(surface + ' .jira-kanban-summary')})===window.__retainedCardTitle`,
		),
		true,
	);
	h.check(
		'rapid expand/collapse stays responsive while the exact-origin save is held and unchanged card content is retained',
		true,
	);
	for (const id of [1, 2]) {
		await h.click(column(id) + ' [data-action="toggle-column"]');
		await waitSaved(id);
	}
	const strips = await h.evaluate(
		`Array.from(document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-column.is-collapsed')}),el=>{const title=el.querySelector('.jira-kanban-column-title'),r=title.getBoundingClientRect(),box=el.getBoundingClientRect();return {text:title.textContent,width:box.width,titleWidth:r.width,titleHeight:r.height,inside:r.left>=box.left&&r.right<=box.right+1,whiteSpace:getComputedStyle(title).whiteSpace,body:getComputedStyle(el.querySelector('.jira-kanban-column-body')).display};})`,
	);
	assert.equal(strips.length, 3);
	for (const strip of strips) {
		assert(Math.abs(strip.width - 64) < 1, JSON.stringify(strip));
		assert.equal(strip.whiteSpace, 'nowrap');
		assert.equal(strip.body, 'none');
		assert(strip.inside, JSON.stringify(strip));
	}
	await shot('review-collapsed-dark');
	for (const [id, key] of [
		['__jira_unlisted', 'unlisted'],
		['__jira_no_value', 'noValue'],
	]) {
		const fallback = surface + ' [data-column-id="' + id + '"]';
		assert.equal(
			await h.evaluate(`document.querySelector(${JSON.stringify(fallback + ' .jira-kanban-count')}).textContent`),
			'0',
		);
		assert.equal(
			await h.evaluate(
				`document.querySelector(${JSON.stringify(fallback + ' [data-action="toggle-column"]')}).disabled`,
			),
			false,
		);
		await h.click(fallback + ' [data-action="toggle-column"]');
		await h.waitFor(
			`JSON.parse(app.plugins.plugins['jira-sync'].kanbanRuntime.documents.get(${JSON.stringify(path)})?.value.views[0].jiraKanban ?? '{}').fallbackCollapsed?.[${JSON.stringify(key)}]===true`,
		);
		assert.equal(
			await h.evaluate(
				`getComputedStyle(document.querySelector(${JSON.stringify(fallback + ' .jira-kanban-column-body')})).display`,
			),
			'none',
		);
	}
	await shot('review-empty-fallbacks-collapsed');
	h.check(
		'empty Unlisted and No value independently collapse immediately and persist as view-local presentation state',
		true,
	);
	h.check(
		'RU/EN collapsed labels stay on a single vertical line inside narrow strips with hidden card bodies',
		true,
		JSON.stringify(strips),
	);
	const settings = async () => {
		await h.waitFor(`document.querySelector(${JSON.stringify(surface)}).dataset.configSaving!=='true'`);
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(
			`(()=>{const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');if(!item)return false;item.dataset.openReviewSettings='true';return true;})()`,
		);
		await h.click('[data-open-review-settings="true"]');
		await h.waitFor(`document.querySelector('.jira-kanban-settings-v2')`);
	};
	await settings();
	assert.deepEqual(
		await h.evaluate(
			`Array.from(document.querySelectorAll('.jira-kanban-settings-v2 > .jira-collapsible-section')).map(section=>section.dataset.section)`,
		),
		['columns', 'presentation', 'card-layout', 'creation', 'jira-bindings', 'routing'],
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-kanban-settings-v2 [data-section="card-layout"]').classList.contains('collapsed')`,
		),
		true,
	);
	assert.equal(await h.evaluate(`!!document.querySelector('.jira-kanban-layout-editor')`), false);
	await shot('review-settings-dark');
	const configBeforeColumnDraft = await h.readVault(path);
	await h.click('[data-section="columns"] > .jira-collapsible-header');
	await h.click('.jira-kanban-column-editor-v2 [data-column-id="stage-0"] > .jira-collapsible-header');
	const editName = '.jira-kanban-column-editor-v2 [data-column-id="stage-0"] input[aria-label="Column name"]';
	await h.evaluate(
		`(()=>{const input=document.querySelector(${JSON.stringify(editName)});input.focus();input.value='Renamed without reorder';input.dispatchEvent(new Event('input',{bubbles:true}));input.blur();return null;})()`,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-kanban-column-editor-v2 [data-column-id="stage-0"] .jira-collapsible-title').textContent`,
		),
		'Renamed without reorder',
	);
	await h.click('.jira-kanban-column-editor-v2 [data-column-id="stage-0"] > .jira-collapsible-header');
	await h.click('[data-action="add-column"]');
	const draftColumn = '.jira-kanban-column-editor-v2 [data-column-id="column-1"]';
	for (const value of ['First custom', 'Second custom']) {
		await h.evaluate(
			`(()=>{const input=document.querySelector(${JSON.stringify(draftColumn + ' input[aria-label="New value"]')});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));return null;})()`,
		);
		await h.click(draftColumn + ' .setting-item:has(input[aria-label="New value"]) button');
	}
	const pointerDrag = async (sourceSelector, targetSelector) => {
		await dragEditor(h, sourceSelector, targetSelector, async () => {
			await h.waitFor(`document.querySelector('.jira-kanban-editor-placeholder')`);
			const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(
				join(dirname(vaultPath), 'review-editor-insertion-gap.png'),
				Buffer.from(image.data, 'base64'),
			);
		});
	};
	await pointerDrag(
		draftColumn + ' [data-value-id]:nth-child(2) [data-value-grip]',
		draftColumn + ' [data-value-id]:first-child',
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector(${JSON.stringify(draftColumn + ' [data-value-id] .setting-item-name')}).textContent`,
		),
		'Second custom',
	);
	await h.click(draftColumn + ' [data-value-id]:first-child .extra-setting-button');
	assert.equal(
		await h.evaluate(`document.querySelectorAll(${JSON.stringify(draftColumn + ' [data-value-id]')}).length`),
		1,
	);
	await shot('review-child-columns');
	await h.click(draftColumn + ' > .jira-collapsible-header');
	await pointerDrag(draftColumn + ' [data-column-grip]', '.jira-kanban-column-editor-v2 [data-column-id="stage-0"]');
	assert.equal(
		await h.evaluate(`document.querySelector('.jira-kanban-column-editor-v2 [data-column-id]').dataset.columnId`),
		'column-1',
	);
	await h.click(draftColumn + ' [data-action="remove-column"]');
	assert.equal(await h.evaluate(`!!document.querySelector(${JSON.stringify(draftColumn)})`), false);
	await h.click('[data-action="cancel-board-settings"]');
	await h.assertVaultUnchanged(path, configBeforeColumnDraft);
	h.check(
		'native column rename commits on blur; value and closed-header column grips reorder with insertion gaps; trash removes values/columns only from the draft',
		true,
	);
	await settings();
	await h.click('[data-section="card-layout"] > .jira-collapsible-header');
	await h.waitFor(`document.querySelector('.jira-kanban-layout-editor')`);
	await shot('review-layout-section-dark');
	await h.click('[data-section="card-layout"] > .jira-collapsible-header');
	h.check(
		'board settings reuse six shared collapsible sections including independent creation, appearance and routing; Card layout is initially closed and lazy',
		true,
	);
	await h.click('[data-section="jira-bindings"] > .jira-collapsible-header');
	assert.equal(
		await h.evaluate(`document.querySelectorAll('.jira-kanban-bindings-list [data-binding-path]').length`),
		8,
	);
	await shot('review-bindings-dark');
	await h.click('[data-action="bindings-next"]');
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-kanban-bindings-list [data-binding-path]').dataset.bindingPath`,
		),
		source.paths[8],
	);
	const search = async (text) => {
		await h.evaluate(
			`(()=>{const input=document.querySelector('[data-action="binding-search"]');input.value=${JSON.stringify(text)};input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
		await h.waitFor(
			`document.querySelector('.jira-kanban-bindings-list [data-binding-path]')?.dataset.bindingPath===${JSON.stringify(text)} && document.querySelectorAll('.jira-kanban-bindings-list [data-binding-path]').length===1`,
		);
	};
	await search(suggestionNote);
	assert.equal(await h.evaluate(`document.querySelector('.jira-kanban-bindings-list select').value`), 'fixture-b');
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-kanban-bindings-list [data-action="confirm-binding"]').disabled`,
		),
		false,
	);
	assert(
		await h.evaluate(
			`document.querySelector('.jira-kanban-bindings-list').textContent.includes('Suggested from the note URL')`,
		),
	);
	assert.equal(JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban).jira.connectionBindings.length, 2);
	h.check(
		'known note URL preselects only its unique configured account; no binding or Jira request is inferred',
		true,
	);
	await search(duplicate);
	const rawBefore = await h.readVault(path);
	const choose = async (account) =>
		h.evaluate(
			`(()=>{const input=document.querySelector('.jira-kanban-bindings-list select');input.value=${JSON.stringify(account)};input.dispatchEvent(new Event('change',{bubbles:true}));return null;})()`,
		);
	await choose('fixture-a');
	await h.click('.jira-kanban-bindings-list [data-action="confirm-binding"]');
	await h.waitFor(`document.querySelector('.jira-kanban-bindings-editor').textContent.includes('already bound')`);
	await h.assertVaultUnchanged(path, rawBefore);
	await choose('fixture-b');
	await h.click('.jira-kanban-bindings-list [data-action="confirm-binding"]');
	await h.waitFor(`document.querySelector('.jira-kanban-bindings-list [data-action="confirm-binding"]')?.disabled`);
	await h.assertVaultUnchanged(path, rawBefore);
	h.check(
		'binding review paginates, searches exact paths and rejects same-account duplicates while allowing an explicit second account in the draft',
		true,
	);
	await search('outside-source.md');
	assert.equal(await h.evaluate(`document.querySelectorAll('.jira-kanban-bindings-list select').length`), 0);
	await h.click('.jira-kanban-bindings-list [data-action="remove-binding"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-bindings-list [data-binding-path]')`);
	await search(duplicate);
	await shot('review-bindings-focused-dark');
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await shot('review-bindings-light');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 760,
		height: 950,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await shot('review-bindings-narrow');
	const bounds = await h.evaluate(
		`(()=>{const content=document.querySelector('.jira-kanban-settings-v2');return {width:content.clientWidth,scroll:content.scrollWidth};})()`,
	);
	assert(bounds.scroll <= bounds.width + 2, JSON.stringify(bounds));
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1920,
		height: 1080,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.click('[data-action="apply-board-settings"]');
	await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')`, 15000);
	const saved = JSON.parse(parse(await h.readVault(path)).views[0].jiraKanban);
	assert.equal(saved.jira.connectionBindings.length, 2);
	assert(
		saved.jira.connectionBindings.some(
			(binding) => binding.path === duplicate && binding.connectionId === 'fixture-b',
		),
	);
	assert(!saved.jira.connectionBindings.some((binding) => binding.path === 'outside-source.md'));
	await shot('review-collapsed-light');
	await h.assertVaultUnchanged(note, noteBefore);
	await h.assertVaultUnchanged(suggestionNote, suggestionFixture);
	await h.evaluate(
		`app.vault.modify(app.vault.getFileByPath(${JSON.stringify(suggestionNote)}),${JSON.stringify(suggestionOriginal)})`,
	);
	assert.equal((await h.ledger()).length, ledger);
	h.check(
		'review exposes removable outside-source bindings, stays bounded in light/narrow views and writes only confirmed view settings with zero Jira requests',
		true,
	);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(
		`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-column.is-collapsed')}).length===5`,
		30000,
	);
	h.check('manual collapse and reviewed exact-note bindings survive physical restart', true);
	await h.evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null;})()`);
	await h.waitFor(`document.querySelector('.vertical-tab-content .jira-collapsible-header')`);
	await h.evaluate(
		`(()=>{document.body.classList.remove('theme-light');document.body.classList.add('theme-dark');document.querySelectorAll('.vertical-tab-content .jira-collapsible-header').forEach(header=>{if(header.getAttribute('aria-expanded')==='true')header.click();});return null;})()`,
	);
	await shot('review-existing-plugin-settings');
	await h.evaluate(`app.setting.close()`);
	h.check(
		'existing plugin settings still render their shared sections and provide the actual visual reference',
		true,
	);
}
