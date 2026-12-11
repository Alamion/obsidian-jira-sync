import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { run as proveInterop, proveHistoryWarning, inspectHistoryWarning } from './v2-timekeep-proof.mjs';

export async function run(h, context) {
	const { vaultPath } = context;
	const initial = await h.evaluate(
		`({locale:localStorage.getItem('language'),dark:document.body.classList.contains('theme-dark')})`,
	);
	try {
		await proveInterop(h, context);
		const file = 'Timekeep interoperability.md',
			base = 'Timekeep cards.base',
			folder = 'timekeep-card-cases';
		const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
		const config = {
			schemaVersion: 2,
			viewId: 'timekeep-native-card',
			mode: 'jira',
			columnsByProperty: {
				'note.stage': [{ id: 'inbox', label: 'Inbox', representedValues: ['Inbox'], collapsed: false }],
			},
			unlistedPolicy: 'column',
			columnPresentation: {},
			cardPlacement: {},
			presentation: { cardLayout: { titleProperty: 'file.name', blocks: [] } },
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
		const empty = '```timekeep\n{"entries":[]}\n```\n';
		const referenceNow = Date.now();
		const reference = (entries) => '```timekeep\n' + JSON.stringify({ entries }) + '\n```\n';
		const cases = [
			[
				'0 VM EVO - Backstage',
				reference([
					{
						name: 'Previous',
						startTime: new Date(referenceNow - 86400000).toISOString(),
						endTime: new Date(referenceNow - 86400000 + 31393000).toISOString(),
						subEntries: null,
					},
					{
						name: 'Current',
						startTime: new Date(referenceNow - 5171000).toISOString(),
						endTime: null,
						subEntries: null,
					},
				]),
			],
			[
				'1 Automation',
				reference([
					{
						name: 'Stopped',
						startTime: new Date(referenceNow - 86400000).toISOString(),
						endTime: new Date(referenceNow - 86400000 + 42993000).toISOString(),
						subEntries: null,
					},
				]),
			],
			['Absent', 'No tracker body.\n'],
			['Malformed', '```timekeep\n{"entries":[{"bad":true}]}\n```\n'],
			['Multiple', empty + '\nBetween trackers.\n' + empty],
			['2 Reversed', reference([
				{ name: 'Good old interval', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T10:01:00Z', subEntries: null, extra: { keep: true } },
				{ name: 'Reversed old interval', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T09:00:00Z', subEntries: null },
			]) + '\nOther tracker, untouched.\n' + empty],
			[
				'Nested',
				'```timekeep\n' +
					JSON.stringify({
						extra: 'preserve',
						entries: [
							{
								name: 'Group',
								startTime: null,
								endTime: null,
								subEntries: [
									{
										name: 'Nested run',
										startTime: new Date(Date.now() - 60000).toISOString(),
										endTime: null,
										subEntries: null,
										extra: 7,
									},
								],
							},
						],
					}) +
					'\n```\n',
			],
		];
		await h.evaluate(`(async()=>{
		await app.vault.process(app.vault.getFileByPath(${JSON.stringify(file)}),text=>'---\\nstage: Inbox\\ndescription: |\\n  \\x60\\x60\\x60timekeep\\n  {"entries":[]}\\n  \\x60\\x60\\x60\\n---\\n'+text);
		await app.vault.createFolder(${JSON.stringify(folder)});
		for(const [name,body] of ${JSON.stringify(cases)})
			await app.vault.create(${JSON.stringify(folder)}+'/'+name+'.md','---\\nstage: Inbox\\n---\\n'+body);
		await app.vault.create(${JSON.stringify(base)},${JSON.stringify(
			stringify({
				filters: { or: [`file.path == "${file}"`, `file.inFolder("${folder}")`] },
				views: [
					{
						type: 'jira-kanban',
						name: 'Timekeep cards',
						groupBy: { property: 'stage', direction: 'ASC' },
						order: ['file.name', 'stage'],
						jiraKanban: JSON.stringify(config),
					},
				],
			}),
		)});
		await app.workspace.getLeaf('split').openFile(app.vault.getFileByPath(${JSON.stringify(base)}));
		return null;
	})()`);
		const view = 'app.workspace.activeLeaf.view.controller.view';
		const surface = '.workspace-leaf.mod-active .jira-kanban-v2';
		const card = (path) => surface + ` .jira-kanban-card[data-path="${path}"]`;
		const tracker = (path) => card(path) + ' [data-timekeep]';
		const toggle = (path, index) =>
			tracker(path) +
			(index === undefined ? '' : ` [data-timekeep-index="${index}"]`) +
			' [data-action="timekeep-toggle"]';
		const shot = async (name) => {
			const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
			await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
		};
		const read = async (path) =>
			[...(await h.readVault(path)).matchAll(/^```timekeep\n([\s\S]*?)^```/gm)].map((match) =>
				JSON.parse(match[1]),
			);
		const offset = (await h.ledger()).length;
		const beforeSettings = await h.readSettings();
		await h
			.waitFor(
				`${JSON.stringify([file, ...cases.map(([name]) => `${folder}/${name}.md`)])}.every(path=>app.metadataCache.getCache(path)?.frontmatter?.stage==='Inbox')`,
				30000,
			)
			.catch(async (error) => {
				const state = await h.evaluate(
					`${JSON.stringify([file, ...cases.map(([name]) => `${folder}/${name}.md`)])}.map(path=>({path,cache:app.metadataCache.getCache(path),stat:app.vault.getFileByPath(path)?.stat}))`,
				);
				await writeFile(
					join(dirname(vaultPath), 'timekeep-metadata-failure.json'),
					JSON.stringify(state, null, 2),
				);
				throw error;
			});
		await h.waitFor(
			`!!${view}.v2.saveHost.readOrigin()&&!!document.querySelector(${JSON.stringify(card(file))})`,
			30000,
		);
		await h.click(surface + ' [data-action="board-menu"]');
		await h.waitFor(`(()=>{
		const item=[...document.querySelectorAll('.menu-item')].find(el=>el.textContent.trim()==='Board settings');
		if(!item)return false;item.dataset.timerSettings='';return true;
	})()`);
		await h.click('[data-timer-settings]');
		await h.click('[data-section="card-layout"] > .jira-collapsible-header');
		await h.click('[data-action="add-layout-timekeep"]');
		await shot('timekeep-editor-preview-no-actions');
		assert.equal(
			await h.evaluate(
				`document.querySelectorAll('.jira-kanban-layout-preview [data-action="timekeep-toggle"]').length`,
			),
			0,
		);
		await h.click('[data-action="apply-board-settings"]');
		await h.waitFor(
			`JSON.parse(${view}.v2.saveHost.readOrigin()?.raw??'{}').presentation?.cardLayout?.blocks.some(b=>b.provider==='timekeep')`,
		);
		await h.waitFor(
			`(()=>{
		const button=document.querySelector(${JSON.stringify(toggle(file))});
		return button?.getAttribute('aria-label')==='Stop'&&!button.disabled&&button.getBoundingClientRect().height>0;
	})()`,
			30000,
		);
		assert(
			await h.evaluate(`(()=>{
			const button=document.querySelector(${JSON.stringify(toggle(file))});
			return !!button.querySelector('svg')&&button.title==='Stop'&&button.textContent.trim()===''&&
				button.classList.contains('clickable-icon');
		})()`),
		);
		const originalBoard = await h.evaluate(`app.workspace.activeLeaf.id`);
		const titleTarget = `${folder}/0 VM EVO - Backstage.md`;
		const leavesBefore = await h.evaluate(
			`(()=>{let count=0;app.workspace.iterateAllLeaves(()=>count++);return count;})()`,
		);
		const titlePoint = await h.bounds(card(titleTarget) + ' .jira-kanban-summary');
		for (const type of ['mousePressed', 'mouseReleased'])
			await h.client.send('Input.dispatchMouseEvent', {
				type,
				x: titlePoint.x,
				y: titlePoint.y,
				button: 'left',
				clickCount: 1,
				modifiers: 2,
			});
		await h.waitFor(
			`app.workspace.activeLeaf.id!==${JSON.stringify(originalBoard)}&&app.workspace.getActiveFile()?.path===${JSON.stringify(titleTarget)}`,
		);
		assert(
			(await h.evaluate(`(()=>{let count=0;app.workspace.iterateAllLeaves(()=>count++);return count;})()`)) >=
				leavesBefore,
			'Native tab opening may reuse an empty leaf but must not remove a tab',
		);
		await h.evaluate(
			`(()=>{const opened=app.workspace.activeLeaf;let board;app.workspace.iterateAllLeaves(leaf=>{if(leaf.id===${JSON.stringify(originalBoard)})board=leaf;});if(!board||board.view.file.path!==${JSON.stringify(base)})throw new Error('Original board tab was replaced');opened.detach();app.workspace.setActiveLeaf(board,{focus:true});})()`,
		);
		h.check('physical Ctrl-click opens the note in a fresh native tab and preserves the original board tab', true);
		await h.click(toggle(file));
		await h.waitFor(
			`document.querySelector(${JSON.stringify(toggle(file))})?.getAttribute('aria-label')==='Start'`,
		);
		await h.waitFor(`!document.querySelector('button.timekeep-start--stop')`);
		assert.equal((await read(file))[0].entries.length, 3);
		const boardLeaf = await h.evaluate('app.workspace.activeLeaf.id');
		await h.waitFor(`document.querySelector(${JSON.stringify(toggle(file))})?.disabled===false`);
		await h.evaluate(`document.querySelector(${JSON.stringify(toggle(file))}).focus()`);
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key: 'Enter',
				code: 'Enter',
				windowsVirtualKeyCode: 13,
				...(type === 'keyDown' ? { text: '\r', unmodifiedText: '\r' } : {}),
			});
		await h.waitFor(
			`document.querySelector('.active-entry,.timekeep-active-entry')?.textContent.includes('Timekeep interoperability')`,
			15000,
		);
		assert.equal((await read(file))[0].entries.length, 4);
		await h.click('button.timekeep-start--stop');
		await h.evaluate(`(()=>{
		let board;app.workspace.iterateAllLeaves(leaf=>{if(leaf.id===${JSON.stringify(boardLeaf)})board=leaf});
		if(board)app.workspace.setActiveLeaf(board,{focus:true});
	})()`);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(toggle(file))})?.getAttribute('aria-label')==='Start'`,
		);
		assert.equal((await read(file))[0].entries.length, 4);
		h.check(
			'layout editor adds a real timer without preview writes; board Stop/Start and already-open native Stop preserve four exact periods',
			true,
		);
		const warningPath = `${folder}/2 Reversed.md`;
		await proveHistoryWarning(h, { vaultPath, path: warningPath, root: tracker(warningPath), toggle: toggle(warningPath, 0) });
		await inspectHistoryWarning(h, { vaultPath, root: tracker(warningPath), locale: 'en' });

		const absent = `${folder}/Absent.md`,
			bad = `${folder}/Malformed.md`,
			multiple = `${folder}/Multiple.md`,
			nested = `${folder}/Nested.md`;
		await h.waitFor(`document.querySelector(${JSON.stringify(tracker(absent))})?.hidden===true`);
		assert(await h.evaluate(`document.querySelector(${JSON.stringify(toggle(bad))}).disabled`));
		assert.equal(await h.evaluate(`document.querySelectorAll(${JSON.stringify(toggle(absent))}).length`), 0);
		assert.equal(await h.evaluate(`document.querySelectorAll(${JSON.stringify(toggle(multiple))}).length`), 2);
		assert.equal(
			await h.evaluate(`document.querySelectorAll(${JSON.stringify(tracker(multiple) + ' select')}).length`),
			0,
		);
		assert.equal((await read(absent)).length, 0);
		await h.click(toggle(multiple, 1));
		await h.waitFor(
			`document.querySelector(${JSON.stringify(toggle(multiple, 1))})?.getAttribute('aria-label').startsWith('Stop')`,
		);
		assert.equal((await read(multiple))[0].entries.length, 0);
		assert.equal((await read(multiple))[1].entries.length, 1);
		await h.click(toggle(nested));
		await h.waitFor(
			`document.querySelector(${JSON.stringify(toggle(nested))})?.getAttribute('aria-label')==='Start'`,
		);
		const nestedData = (await read(nested))[0];
		assert.equal(nestedData.extra, 'preserve');
		assert.equal(nestedData.entries[0].subEntries[0].extra, 7);
		assert(nestedData.entries[0].subEntries[0].endTime);
		await h.evaluate(
			`document.querySelector(${JSON.stringify(surface + ' .jira-kanban-column-body')}).scrollTop=0`,
		);
		assert(
			await h.evaluate(
				`(()=>{const root=document.querySelector(${JSON.stringify(tracker(folder + '/0 VM EVO - Backstage.md'))});return root.querySelector('.jira-kanban-timekeep-total').textContent.startsWith('10h')&&root.querySelector('.jira-kanban-timekeep-current').textContent.startsWith('(1h')&&!root.textContent.includes('Running');})()`,
			),
		);
		await shot('timekeep-cases-dark');
		assert(
			await h.evaluate(`(()=>{
			const root=document.querySelector(${JSON.stringify(tracker(folder + '/1 Automation.md'))}),
				total=root.querySelector('.jira-kanban-timekeep-total'),button=root.querySelector('.jira-kanban-timekeep-toggle'),
				probe=document.createElement('span');
			probe.style.color='var(--text-muted)';root.append(probe);
			const muted=getComputedStyle(probe).color;probe.remove();
			return getComputedStyle(total).fontWeight==='400'&&getComputedStyle(button).color===muted;
		})()`),
			'Stopped timer uses ordinary-weight total and muted Play, matching the user reference',
		);
		h.check(
			'absent trackers have no UI or initialization; all identical trackers have separate controls, the second is independently writable, and nested/unknown data survives',
			true,
		);
		await h.evaluate(
			`app.workspace.getLeaf('split').openFile(app.vault.getFileByPath(${JSON.stringify(base)})).then(()=>null)`,
		);
		await h.waitFor(
			`document.querySelectorAll('.jira-kanban-card[data-path=${JSON.stringify(file)}] [data-timekeep]').length===2`,
		);
		await h.click(toggle(file));
		await h.waitFor(
			`[...document.querySelectorAll('.jira-kanban-card[data-path=${JSON.stringify(file)}] [data-action="timekeep-toggle"]')].every(el=>el.getAttribute('aria-label')==='Stop')`,
		);
		assert.equal((await read(file))[0].entries.length, 5);
		await h.click(toggle(file));
		await h.waitFor(
			`[...document.querySelectorAll('.jira-kanban-card[data-path=${JSON.stringify(file)}] [data-action="timekeep-toggle"]')].every(el=>el.getAttribute('aria-label')==='Start')`,
		);
		await shot('timekeep-two-boards-dark');
		await h.evaluate(`(()=>{
		const active=app.workspace.activeLeaf,close=[];
		app.workspace.iterateAllLeaves(leaf=>{if(leaf!==active&&leaf.view.file)close.push(leaf)});
		for(const leaf of close)leaf.detach();
		localStorage.setItem('language','ru');
	})()`);
		await h.saveLayout();
		await h.reload(`app.plugins.plugins['jira-sync']?.kanbanAvailability.available&&app.workspace.layoutReady`);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(toggle(file))})?.getAttribute('aria-label')==='Старт'`,
		);
		await inspectHistoryWarning(h, { vaultPath, root: tracker(warningPath), locale: 'ru' });
		await h.waitFor(
			`![...document.querySelectorAll(${JSON.stringify(surface + ' .jira-kanban-timekeep-status')})].some(el=>el.textContent.includes('Загрузка'))`,
		);
		await h.evaluate(
			`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light');app.workspace.leftSplit?.collapse();app.workspace.rightSplit?.collapse()`,
		);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width: 520,
			height: 820,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await shot('timekeep-two-boards-light-narrow');
		await h.bounds(toggle(multiple, 1));
		await h.evaluate(`document.querySelector(${JSON.stringify(toggle(multiple, 1))}).focus()`);
		await shot('timekeep-multiple-light-narrow-focus');
		await h.saveLayout();
		const saved = await h.readVault(file);
		await h.restart();
		await h.assertVaultUnchanged(file, saved);
		await h.evaluate(`app.plugins.disablePluginAndSave('timekeep').then(()=>null)`);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(toggle(file))})?.disabled===true&&document.querySelector(${JSON.stringify(tracker(file))})?.dataset.timekeepState==='unavailable'`,
		);
		await h.assertVaultUnchanged(file, saved);
		assert.equal((await h.ledger()).length, offset);
		for (const key of ['pendingKanbanSync', 'outdatedKanbanStatus', 'connections', 'kanbanDefaults'])
			assert.deepEqual((await h.readSettings())[key], beforeSettings[key]);
		h.check(
			'two board views reflect one shared tracker without duplicate periods, survive restart and send zero Jira requests or settings/journal changes',
			true,
		);
	} finally {
		await h.evaluate(`(()=>{
			const locale=${JSON.stringify(initial.locale)};
			if(locale===null)localStorage.removeItem('language');else localStorage.setItem('language',locale);
			document.body.classList.toggle('theme-dark',${initial.dark});
			document.body.classList.toggle('theme-light',${!initial.dark});
		})()`);
		await h.client.send('Emulation.clearDeviceMetricsOverride');
	}
}
