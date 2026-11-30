import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	const base = 'Field presentation.base',
		folder = 'Field cards';
	const view = 'app.workspace.activeLeaf.view.controller.view';
	const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
	const card = (name) => surface + ` .jira-kanban-card[data-path="${folder}/Field ${name}.md"]`;
	const shot = async (name) => {
		await h.waitFor(
			`![...document.querySelectorAll('.notice')].some(el=>/индексир|indexing/i.test(el.textContent))`,
			30000,
		);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const clickText = async (selector, text) => {
		await h.waitFor(`(()=>{
			const el=[...document.querySelectorAll(${JSON.stringify(selector)})].find(el=>el.textContent.trim()===${JSON.stringify(text)});
			if(!el)return false;el.dataset.fieldTest='';return true;
		})()`);
		await h.click('[data-field-test]');
	};
	const input = (selector, value, event = 'change') =>
		h.evaluate(`(()=>{
			const el=document.querySelector(${JSON.stringify(selector)});
			if(!el)throw new Error('Missing field control '+${JSON.stringify(selector)});
			el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));
		})()`);
	const open = async () => {
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(base)},'',false);return null})()`,
		);
		await h.waitFor(
			`!!document.querySelector(${JSON.stringify(card('Alpha'))})&&!!${view}.v2.saveHost.readOrigin()`,
		);
	};
	const settings = async () => {
		await h.click(surface + ' [data-action="board-menu"]');
		await clickText('.menu-item', 'Board settings');
		await h.waitFor(`!!document.querySelector('.jira-kanban-settings-v2')`);
		await h.click('[data-section="card-layout"] > .jira-collapsible-header');
		await h.waitFor(`!!document.querySelector('[data-layout-cell="labels"]')`).catch(async (error) => {
			await shot('field-failure');
			const state = await h.evaluate(`({
				errors:window.__fieldErrors,
				content:document.querySelector('[data-section="card-layout"]')?.outerHTML.slice(0,5000)
			})`);
			throw new Error(error.message + '; state=' + JSON.stringify(state), { cause: error });
		});
	};
	const cell = (id) => `.jira-kanban-layout-editor [data-layout-cell="${id}"]`;
	const expand = async (id) => {
		if (!(await h.evaluate(`document.querySelector(${JSON.stringify(cell(id) + ' details')})?.open`)))
			await h.click(cell(id) + ' summary');
	};
	const kind = async (id, value) => {
		await expand(id);
		await input(cell(id) + ` select[aria-label="Display type for ${id}"]`, value);
	};
	const configure = async () => {
		await kind('labels', 'auto');
		await expand('labels');
		await input(cell('labels') + ' select[aria-label="Tag appearance and action"]', 'board');
		await kind('due', 'auto');
		await expand('due');
		await h.click(cell('due') + ' input[aria-label="Highlight overdue dates"]');
		await input(cell('due') + ' input[type="color"]', '#b33636', 'input');
		await input(cell('due') + ' input[type="color"]', '#b33636', 'change');
		await input(cell('due') + ' input[aria-label^="Completion property"]', 'note.completed');
	};
	const clearSearch = async () => {
		await input(surface + ' input[type="search"]', '', 'input');
		await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===6`);
	};
	const visible = () =>
		h.evaluate(
			`[...document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')})].map(el=>el.dataset.path.split('/').pop()).sort()`,
		);
	const searchState = () => h.evaluate(`app.workspace.getLeavesOfType('search')[0]?.getViewState()`);
	await h.waitFor(`${plugin}?.kanbanRuntime&&app.workspace.layoutReady`);
	const initial = await h.evaluate(`({locale:localStorage.getItem('language'),width:innerWidth,height:innerHeight})`);
	const config = {
		schemaVersion: 2,
		viewId: 'field-presentation-native',
		mode: 'jira',
		columnsByProperty: {
			'note.status': [
				{ id: 'todo', label: 'Inbox', representedValues: ['Inbox'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		fallbackCollapsed: {},
		columnPresentation: {},
		cardPlacement: {},
		presentation: {
			cardLayout: {
				titleProperty: 'file.name',
				blocks: [
					{
						id: 'tags',
						kind: 'tags',
						property: 'note.tags',
						tagSearch: 'vault',
						showLabel: true,
						empty: 'omit',
					},
					{ id: 'labels', kind: 'tags', property: 'note.labels', showLabel: true, empty: 'omit' },
					{ id: 'due', kind: 'text', property: 'note.duedate', showLabel: true, empty: 'indicator' },
				],
				rows: [
					{ id: 'tags-row', blockIds: ['tags', 'labels'] },
					{ id: 'date-row', blockIds: ['due'] },
				],
			},
		},
		filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
		jira: {
			fields: {
				key: 'note.key',
				summary: 'note.summary',
				status: 'note.status',
				parent: 'note.parent_key',
				assignee: 'note.assignee',
				type: 'note.issuetype',
				labels: 'note.labels',
			},
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const iso = (delta) => {
		const d = new Date();
		d.setDate(d.getDate() + delta);
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	};
	const notes = [
		['Alpha', ['alpha'], ['backend'], iso(-1), false, 'Inbox'],
		['Beta', ['beta'], ['frontend'], iso(0), false, 'Inbox'],
		['Gamma', ['alpha/child'], ['backend'], iso(1), false, 'Inbox'],
		['Delta', ['alpha'], ['backendish'], 'invalid-date', false, 'Inbox'],
		['Epsilon', ['alpha'], ['backend'], iso(-1), true, 'Done'],
		['Zeta', ['other'], [], null, false, 'Done'],
	].map(([name, tags, labels, duedate, completed, status]) => ({
		path: `${folder}/Field ${name}.md`,
		bytes: stringify({ tags, labels, duedate, completed, status, summary: name === 'Beta' ? 'backend' : name }),
	}));
	const originalNotes = [];
	const explorerIds = await h.evaluate(`app.workspace.getLeavesOfType('file-explorer').map(leaf=>leaf.id)`);
	try {
		await h.evaluate(`(async()=>{
			await ${plugin}.settingsSaveChain;
			await app.vault.adapter.write('.obsidian/types.json',${JSON.stringify(JSON.stringify({ types: { tags: 'tags', labels: 'multitext', duedate: 'date', completed: 'checkbox' } }))});
			return null;
		})()`);
		await h.reload(`${plugin}?.kanbanAvailability.available&&app.workspace.layoutReady`);
		await h.evaluate(`(()=>{
			window.__fieldErrors=[];
			window.addEventListener('error',event=>window.__fieldErrors.push(event.error?.stack??event.message));
			window.addEventListener('unhandledrejection',event=>window.__fieldErrors.push(event.reason?.stack??String(event.reason)));
		})()`);
		const beforeSettings = await h.readSettings(),
			offset = (await h.ledger()).length;
		await h.evaluate(`(async()=>{
			await app.vault.createFolder(${JSON.stringify(folder)});
			for(const note of ${JSON.stringify(notes)})await app.vault.create(note.path,'---\\n'+note.bytes+'---\\nExisting body.\\n');
			await app.vault.create(${JSON.stringify(base)},${JSON.stringify(
				stringify({
					filters: { and: [`file.inFolder("${folder}")`] },
					views: [
						{
							name: 'Field presentation',
							type: 'jira-kanban',
							groupBy: { property: 'status', direction: 'ASC' },
							order: ['file.name', 'tags', 'labels', 'duedate', 'completed'],
							jiraKanban: JSON.stringify(config),
						},
					],
				}),
			)});
			return null;
		})()`);
		for (const note of notes) originalNotes.push([note.path, await h.readVault(note.path)]);
		await open();
		await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===6`);
		const originalBase = await h.readVault(base);
		assert.equal(
			await h.evaluate(
				`document.querySelectorAll(${JSON.stringify(card('Alpha') + ' [data-block-id="labels"] [data-field-search]')}).length`,
			),
			0,
		);
		await settings();
		await configure();
		await shot('field-editor-draft-en-dark');
		await h.click('[data-action="cancel-board-settings"]');
		await h.assertVaultUnchanged(base, originalBase);
		await settings();
		await configure();
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(
			`!document.querySelector('.jira-kanban-settings-v2')&&!!document.querySelector(${JSON.stringify(card('Alpha') + ' time.is-overdue')})`,
		);
		await h.waitFor(`!!${view}.v2.saveHost.readOrigin()`);
		const saved = parse(await h.readVault(base));
		const layout = JSON.parse(saved.views[0].jiraKanban).presentation.cardLayout;
		assert.equal(layout.blocks.find((b) => b.id === 'labels').tagSearch, 'board');
		assert.equal(layout.blocks.find((b) => b.id === 'due').date.completedProperty, 'note.completed');
		assert.equal(layout.blocks.find((b) => b.id === 'due').date.overdueColor, '#b33636');
		assert.equal(
			await h.evaluate(`document.querySelectorAll(${JSON.stringify(surface + ' time.is-overdue')}).length`),
			1,
		);
		assert(
			!(await h.evaluate(`!!document.querySelector(${JSON.stringify(card('Epsilon') + ' time.is-overdue')})`)),
		);
		assert(!(await h.evaluate(`!!document.querySelector(${JSON.stringify(card('Delta') + ' time')})`)));
		assert(!(await h.evaluate(`!!document.querySelector(${JSON.stringify(card('Zeta') + ' time')})`)));
		await shot('field-dates-tags-en-dark');
		const tagStyle = await h.evaluate(`['tags','labels'].map(id=>{
			const el=document.querySelector(${JSON.stringify(card('Alpha'))}+' [data-block-id="'+id+'"] [data-field-search]');
			return {field:id,text:el?.textContent,before:el?getComputedStyle(el,'::before').content:null,height:el?.getBoundingClientRect().height};
		})`);
		await writeFile(join(dirname(vaultPath), 'field-tag-native-style.json'), JSON.stringify(tagStyle, null, 2));
		h.check(
			'native editor Apply/Cancel preserves drafts, auto detects list/date values, flags only overdue non-completed dates and leaves invalid/absent dates unflagged',
			true,
		);
		const savedBytes = await h.readVault(base);
		await h.mouseDrag(
			card('Alpha') + ' [data-block-id="labels"] [data-field-search]',
			surface + ' [data-column-id="done"] .jira-kanban-column-body',
			{ bodyDrag: true },
		);
		await h.assertVaultUnchanged(base, savedBytes);
		await h.assertVaultUnchanged(originalNotes[0][0], originalNotes[0][1]);
		await h.evaluate(
			`document.querySelector(${JSON.stringify(card('Alpha') + ' [data-block-id="labels"] [data-field-search]')}).focus()`,
		);
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key: 'Enter',
				code: 'Enter',
				windowsVirtualKeyCode: 13,
			});
		await h.waitFor(`document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-card')}).length===3`);
		assert.deepEqual(await visible(), ['Field Alpha.md', 'Field Epsilon.md', 'Field Gamma.md']);
		await shot('field-exact-board-filter-en-dark');
		await clearSearch();
		await h.click(card('Alpha') + ' [data-block-id="tags"] [data-field-search]');
		await h.waitFor(`app.workspace.getLeavesOfType('search')[0]?.getViewState().state?.query==='tag:#alpha'`);
		await h.waitFor(
			`[...document.querySelectorAll('.search-result-file-title')].some(el=>el.textContent.includes('Field Gamma'))`,
		);
		await shot('field-native-tag-search-en-dark');
		h.check(
			'keyboard tag activation filters the exact labels property, not summary/substrings, and real tags use the native vault tag query including nested tags',
			true,
		);
		await open();
		await settings();
		await expand('labels');
		await input(cell('labels') + ' select[aria-label="Tag appearance and action"]', 'vault');
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(`!document.querySelector('.jira-kanban-settings-v2')&&!!${view}.v2.saveHost.readOrigin()`);
		await h.click(card('Alpha') + ' [data-block-id="labels"] [data-field-search]');
		await h.waitFor(
			`app.workspace.getLeavesOfType('search')[0]?.getViewState().state?.query===${JSON.stringify('["labels":/^backend$/]')}`,
		);
		await h.waitFor(
			`(()=>{
				const names=[...document.querySelectorAll('.search-result-file-title')].map(el=>el.textContent);
				return ['Field Alpha','Field Epsilon','Field Gamma'].every(name=>names.some(text=>text.includes(name))) &&
					!names.some(text=>text.includes('Field Beta')||text.includes('Field Delta'));
			})()`,
		);
		assert.equal((await searchState()).state.query, '["labels":/^backend$/]');
		const results = await h.evaluate(
			`[...document.querySelectorAll('.search-result-file-title')].map(el=>el.textContent)`,
		);
		assert(!results.some((value) => value.includes('Field Beta') || value.includes('Field Delta')));
		await shot('field-native-label-search-en-dark');
		assert(
			await h.evaluate(
				`${JSON.stringify(explorerIds)}.every(id=>app.workspace.getLeavesOfType('file-explorer').some(leaf=>leaf.id===id))`,
			),
		);
		h.check(
			'vault search for arbitrary label properties uses an escaped exact property-value query, not a tag query or a whole-note text query',
			true,
		);
		await open();
		await settings();
		await expand('due');
		await input(cell('due') + ' input[aria-label="Text before overdue date"]', 'Late:', 'input');
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(
			`document.querySelector(${JSON.stringify(card('Alpha') + ' time.is-overdue')})?.textContent==='Late: ${iso(-1)}'`,
		);
		await shot('field-overdue-custom-prefix');
		await h.waitFor(
			`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').presentation?.cardLayout?.blocks.find(b=>b.id==='due')?.date?.overduePrefix==='Late:'`,
		);
		await settings();
		await expand('due');
		await input(cell('due') + ' input[aria-label="Text before overdue date"]', '', 'input');
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(
			`document.querySelector(${JSON.stringify(card('Alpha') + ' time.is-overdue')})?.textContent==='${iso(-1)}'`,
		);
		await shot('field-overdue-color-only');
		await h.waitFor(
			`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').presentation?.cardLayout?.blocks.find(b=>b.id==='due')?.date?.overduePrefix===''`,
		);
		await h.saveLayout();
		const finalBase = await h.readVault(base);
		await writeFile(join(dirname(vaultPath), 'field-before-reload.base'), finalBase);
		await h.evaluate(`localStorage.setItem('language','ru')`);
		await h.reload(`${plugin}?.kanbanAvailability.available&&app.workspace.layoutReady`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 820,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.evaluate(
			`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit?.collapse();app.workspace.rightSplit?.collapse()`,
		);
		await open();
		await h.waitFor(`!!document.querySelector(${JSON.stringify(card('Alpha') + ' time.is-overdue')})`);
		await h
			.waitFor(
				`document.querySelector(${JSON.stringify(card('Alpha') + ' time.is-overdue')})?.textContent===${JSON.stringify(iso(-1))}`,
			)
			.catch(async (error) => {
				await writeFile(join(dirname(vaultPath), 'field-after-reload.base'), await h.readVault(base));
				throw error;
			});
		await shot('field-dates-tags-ru-light-narrow');
		await h.assertVaultUnchanged(base, finalBase);
		assert.deepEqual(await h.readSettings(), beforeSettings);
		for (const [path, bytes] of originalNotes) await h.assertVaultUnchanged(path, bytes);
		assert.equal((await h.ledger()).slice(offset).length, 0);
		h.check(
			'RU light narrow and real host reload preserve field options with zero Jira requests and unchanged note bodies, dates, tags and plugin settings',
			true,
		);
	} finally {
		await h.evaluate(`(()=>{
			const locale=${JSON.stringify(initial.locale)};
			if(locale===null)localStorage.removeItem('language');else localStorage.setItem('language',locale);
		})()`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: initial.width,
			height: initial.height,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await h.reload(`${plugin}?.kanbanAvailability.available&&app.workspace.layoutReady`);
	}
}
