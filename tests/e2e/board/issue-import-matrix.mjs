import assert from 'node:assert/strict';
import { parse } from 'yaml';

export async function runImportMatrix(h, { plugin, basePath, folder, view, open, close, change, shot }) {
	const ordinaryFolder = 'Import matrix ordinary';
	const home = async () => {
		await h.waitFor(`app.workspace.layoutReady && app.workspace.rootSplit && !!app.workspace.activeLeaf?.parent`);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(basePath)},'',false);return null})()`,
		);
		await h.waitFor(`!!${view}.v2?.saveHost.readOrigin()`);
	};
	const start = async (key, name = '', connection = 'fixture-a') => {
		await home();
		await open('todo');
		await change('[data-import-connection]', connection);
		await change('[data-import-key]', key, 'input');
		await change('[data-import-name]', name, 'input');
	};
	const finish = async () =>
		h.waitFor(`document.querySelector('[data-action="import-jira-card"]')?.hidden===true`, 20000);
	const submit = async () => {
		await h.click('[data-action="import-jira-card"]');
		await finish();
	};
	const notes = async (key) => {
		const candidates = await h.evaluate(`(async()=>{
		const found=[];for(const f of app.vault.getMarkdownFiles()){
			if(!f.path.startsWith(${JSON.stringify(folder + '/')})&&!f.path.startsWith(${JSON.stringify(ordinaryFolder + '/')}))continue;
			found.push({path:f.path,content:await app.vault.read(f)});
		}return found;
	})()`);
		return candidates
			.filter((note) => {
				const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(note.content);
				return header && parse(header[1])?.key === key;
			})
			.map((note) => note.path)
			.sort();
	};
	const readConfig = async () => JSON.parse(parse(await h.readVault(basePath)).views[0].jiraKanban);
	const writeConfig = async (changeConfig) => {
		const base = parse(await h.readVault(basePath));
		const config = JSON.parse(base.views[0].jiraKanban);
		changeConfig(config);
		const raw = JSON.stringify(config);
		await h.evaluate(
			`(async()=>{const host=${view}.v2.saveHost,expected=host.readOrigin();
				if(!expected)throw Error('Missing fixture board origin');
				host.setRaw(${JSON.stringify(raw)});
				if(!await host.verify(${JSON.stringify(raw)},expected))throw Error('Fixture config was not persisted');
				return null})()`,
		);
		await h.waitFor(`${view}.v2?.saveHost.readOrigin()?.raw===${JSON.stringify(JSON.stringify(config))}`);
	};
	const command = async (key, kind = 'ordinary') => {
		await h.evaluate(`(async()=>{const p=${plugin};
			await p.saveSettings(s=>({currentConnectionIndex:s.connections.findIndex(c=>c.connectionId==='fixture-a')}));
			app.commands.executeCommandById(${JSON.stringify('jira-sync:' + (kind === 'batch' ? 'batch-fetch-issues-jira' : 'get-issue-jira-key'))});
			return null})()`);
		if (kind === 'batch') {
			await h.waitFor(`!![...document.querySelectorAll('.modal')].at(-1)?.querySelector('textarea')`);
			await h.evaluate(`(()=>{const modal=[...document.querySelectorAll('.modal')].at(-1),text=modal.querySelector('textarea');
				text.value=${JSON.stringify('key = ' + key)};text.dispatchEvent(new Event('input',{bubbles:true}));
				modal.querySelector('button.mod-cta').click();return null})()`);
		} else {
			await h.waitFor(
				`!![...document.querySelectorAll('.modal')].at(-1)?.querySelector('.modal-content input[type="text"]')`,
			);
			await h.evaluate(
				`(()=>{[...document.querySelectorAll('.modal')].at(-1).querySelector('.modal-content input[type="text"]').focus();return null})()`,
			);
			await h.client.send('Input.insertText', { text: key });
			for (const type of ['keyDown', 'keyUp'])
				await h.client.send('Input.dispatchKeyEvent', {
					type,
					key: 'Enter',
					code: 'Enter',
					windowsVirtualKeyCode: 13,
				});
		}
	};
	const seed = async (key, account = 'a') => h.seedJiraFixture('/jira-' + account, key);
	const issued = (rows, key) =>
		rows.filter((r) => r.method.toUpperCase() === 'GET' && r.path.endsWith('/issue/' + key));
	const waitRequest = async (key, offset) => {
		const deadline = Date.now() + 15000;
		while (Date.now() < deadline) {
			if (issued((await h.ledger()).slice(offset), key).length) return;
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		throw new Error('Production import GET did not start: ' + key);
	};
	const settleResponse = () =>
		new Promise((resolve) => setTimeout(resolve, Number(process.env.JIRA_LATENCY_MS || 300) + 500));
	const closeIfOpen = async () => {
		if (await h.evaluate(`!!document.querySelector('.jira-kanban-create-modal')`)) await close();
	};
	await h.evaluate(`(async()=>{const p=${plugin};localStorage.setItem('language','en');
		await p.saveSettings(s=>({global:{...s.global,issuesFolder:${JSON.stringify(ordinaryFolder)},templatePath:''},
			fetchIssue:{...s.fetchIssue,filenameTemplate:'{key}',fields:['*all']}}));return null})()`);
	const ledgerStart = (await h.ledger()).length;
	const beforeDrafts = await h.evaluate(`app.vault.getMarkdownFiles().map(f=>f.path).sort()`);
	const preferenceBeforeDrafts = (await h.readSettings()).kanbanImportPreferences;

	// Retained controls are real native panels, not a second form implementation.
	await start('MIMPORT-801', 'Retained name', 'fixture-b');
	await change('[data-creation-mode]', 'local');
	await change('[data-creation-name]', 'Local draft', 'input');
	await change('[data-creation-mode]', 'jira-create');
	await h.waitFor(`!!document.querySelector('[data-create-connection]')`);
	await change('[data-create-connection]', 'fixture-a');
	await change('[data-creation-mode]', 'jira-import');
	assert.equal(await h.evaluate(`document.querySelector('[data-import-name]').value`), 'Retained name');
	assert.equal(await h.evaluate(`document.querySelector('[data-import-connection]').value`), 'fixture-b');
	await change('[data-creation-mode]', 'local');
	assert.equal(await h.evaluate(`document.querySelector('[data-creation-name]').value`), 'Local draft');
	await close();
	assert.deepEqual(await h.evaluate(`app.vault.getMarkdownFiles().map(f=>f.path).sort()`), beforeDrafts);
	assert.deepEqual((await h.readSettings()).kanbanImportPreferences, preferenceBeforeDrafts);
	h.check(
		'all three retained panels preserve independent drafts; mode/connection selection creates no file or Jira issue',
		true,
	);

	for (const account of ['a', 'b']) await seed('MIMPORT-801', account);
	await start('MIMPORT-801', 'Remember B', 'fixture-b');
	await submit();
	await close();
	const bPath = folder + '/Remember B.md',
		bBytes = await h.readVault(bPath);
	await h.saveLayout();
	await h.restart();
	await home();
	await open('todo');
	assert.equal(await h.evaluate(`document.querySelector('[data-import-connection]').value`), 'fixture-b');
	await change('[data-import-connection]', 'fixture-a');
	await close();
	await open('todo');
	assert.equal(await h.evaluate(`document.querySelector('[data-import-connection]').value`), 'fixture-b');
	await change('[data-import-connection]', 'fixture-a');
	await change('[data-import-key]', 'MIMPORT-801', 'input');
	await change('[data-import-name]', 'Custom A', 'input');
	await h.click('[data-action="import-jira-card"]');
	await h.evaluate(
		`(async()=>{const p=${plugin};await p.saveSettings(s=>({currentConnectionIndex:s.connections.findIndex(c=>c.connectionId==='fixture-b')}));return null})()`,
	);
	await finish();
	await close();
	assert.equal(await h.readVault(bPath), bBytes);
	const cfg = await readConfig();
	assert.equal(cfg.jira.connectionBindings.find((b) => b.path === folder + '/Custom A.md').connectionId, 'fixture-a');
	assert.equal(cfg.jira.connectionBindings.find((b) => b.path === bPath).connectionId, 'fixture-b');
	h.check(
		'B import memory survives physical restart/cancel; custom A import retains its exact account after global selection changes and preserves same-key B bytes',
		true,
	);

	await seed('MIMPORT-802');
	await command('MIMPORT-802');
	await h.waitFor(
		`app.workspace.getActiveFile()?.path===${JSON.stringify(ordinaryFolder + '/MIMPORT-802.md')}`,
		20000,
	);
	const outside = await h.readVault(ordinaryFolder + '/MIMPORT-802.md'),
		offset = (await h.ledger()).length;
	await start('MIMPORT-802');
	await submit();
	assert.equal((await h.ledger()).length, offset);
	await h.evaluate(
		`(()=>{[...document.querySelectorAll('.jira-kanban-create-modal button')].find(b=>b.textContent==='Open note').click();return null})()`,
	);
	await h.waitFor(`app.workspace.getActiveFile()?.path===${JSON.stringify(ordinaryFolder + '/MIMPORT-802.md')}`);
	assert.equal(await h.readVault(ordinaryFolder + '/MIMPORT-802.md'), outside);
	assert.deepEqual(await notes('MIMPORT-802'), [ordinaryFolder + '/MIMPORT-802.md']);
	h.check(
		'existing ordinary note outside the board folder is offered for explicit opening without GET, binding, overwrite or a duplicate',
		true,
	);

	for (const fault of ['read', 'stamp', 'binding', 'edit', 'edit-ru']) {
		const locale = fault === 'edit-ru' ? 'ru' : 'en';
		const faultKind = fault === 'edit-ru' ? 'edit' : fault;
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		const key = 'MIMPORT-' + { read: 803, stamp: 804, binding: 805, edit: 806, 'edit-ru': 808 }[fault],
			path = folder + '/' + key + '.md';
		await seed(key);
		await start(key);
		await h.evaluate(`(()=>{
			const vault=app.vault,p=${plugin},fault=${JSON.stringify(faultKind)},path=${JSON.stringify(path)};
			if(fault==='read'){
				const original=vault.read;vault.read=async function(file){if(file.path===path){vault.read=original;throw Error('Isolated import readback failure')}return original.call(this,file)};
			}else if(fault==='stamp'){
				const original=vault.create;vault.create=async function(name,...args){const file=await original.call(this,name,...args);
					if(name===path){vault.create=original;const save=p.saveData;p.saveData=async function(...args){p.saveData=save;throw Error('Isolated import stamp save failure')}}return file};
			}else if(fault==='edit'){
				const original=vault.create;vault.create=async function(name,...args){const file=await original.call(this,name,...args);
					if(name===path){vault.create=original;await vault.modify(file,(await vault.read(file))+'\\nUser edit during import.\\n')}return file};
			}else{
				const host=app.workspace.activeLeaf.view.controller.view.v2.saveHost,original=host.setRaw;
				host.setRaw=function(...args){host.setRaw=original;throw Error('Isolated binding save failure')};
			}return null})()`);
		await submit();
		assert(
			(await h.evaluate(`document.querySelector('.jira-kanban-create-modal').textContent`)).includes(
				locale === 'ru' ? 'Привязка Jira не подтверждена' : 'binding could not be confirmed',
			),
		);
		const bytes = await h.readVault(path);
		assert(bytes.includes('key: ' + key));
		if (faultKind === 'edit') {
			assert(bytes.includes('User edit during import.'));
			assert(
				(await h.evaluate(`document.querySelector('.jira-kanban-create-modal').textContent`)).includes(
					locale === 'ru' ? 'Заметка изменилась во время импорта' : 'The note changed during import',
				),
			);
			for (const theme of ['dark', 'light'])
				for (const width of [1440, 520]) {
					await h.evaluate(
						`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}')`,
					);
					await h.client.send('Emulation.setDeviceMetricsOverride', {
						width,
						height: 1000,
						deviceScaleFactor: 1,
						mobile: false,
					});
					await shot(`004-import-partial-${locale}-${theme}-${width}`);
				}
		}
		await shot('004-import-partial-' + fault);
		await close();
		await h.client.send('Emulation.clearDeviceMetricsOverride');
		if (['read', 'binding'].includes(fault)) {
			await h.saveLayout();
			await h.restart();
		}
		const beforeRetry = (await h.ledger()).length;
		await start(key);
		await submit();
		await close();
		assert.equal((await h.ledger()).length, beforeRetry);
		assert.deepEqual(await notes(key), [path]);
		assert.equal(await h.readVault(path), bytes);
		h.check(
			`post-create ${fault} failure preserves the complete note and retry${['read', 'binding'].includes(fault) ? ' after restart' : ''} opens existing without another GET or duplicate`,
			true,
		);
	}
	await h.evaluate(
		`(()=>{localStorage.setItem('language','en');document.body.classList.remove('theme-light');document.body.classList.add('theme-dark');return null})()`,
	);

	await seed('MIMPORT-807');
	const templatePath = 'Import matrix template.md';
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(templatePath)},'---\\nstatus: To Do\\n---\\nOriginal template.\\n');return null})()`,
	);
	await writeConfig((config) => {
		config.creation.templatePath = templatePath;
	});
	await start('MIMPORT-807');
	// Issue lookup skips the template, so the first read is the captured source.
	await h.evaluate(`(()=>{const vault=app.vault,read=vault.read;vault.read=async function(file){
		const content=await read.call(this,file);if(file.path===${JSON.stringify(templatePath)}){
			vault.read=read;await vault.modify(file,content+'\\nTemplate edited during import.\\n');
		}return content};return null})()`);
	await h.click('[data-action="import-jira-card"]');
	await h.waitFor(`document.querySelector('[data-action="import-jira-card"]')?.disabled===false`, 20000);
	assert.deepEqual(await notes('MIMPORT-807'), []);
	assert((await h.readVault(templatePath)).includes('Template edited during import.'));
	await close();
	await writeConfig((config) => {
		config.creation.templatePath = '';
	});
	h.check(
		'template bytes changed after the initial read abort materialization before create, without rolling back the template edit',
		true,
	);

	// Delayed original I/O makes both real entry-point orders deterministic.
	for (const kind of ['ordinary', 'batch'])
		for (const first of ['board', 'command']) {
			const key = 'MIMPORT-' + (810 + (kind === 'batch' ? 2 : 0) + (first === 'command' ? 1 : 0));
			await seed(key);
			const ownerPath = (first === 'board' ? folder : ordinaryFolder) + '/' + key + '.md';
			await h.evaluate(`(()=>{const vault=app.vault,original=vault.create;
			const state=window.__importRace={entered:false};state.held=new Promise(resolve=>state.release=resolve);
			vault.create=async function(path,...args){if(path===${JSON.stringify(ownerPath)}){vault.create=original;state.entered=true;await state.held}return original.call(this,path,...args)};
			document.querySelectorAll('.notice').forEach(n=>n.dataset.importOldNotice='');return null})()`);
			let offset = (await h.ledger()).length;
			if (first === 'board') {
				await start(key);
				await h.click('[data-action="import-jira-card"]');
				await h.waitFor('window.__importRace.entered', 20000);
				assert.equal(await h.evaluate(`document.querySelector('[data-creation-mode]').disabled`), true);
				await h.evaluate(
					`(()=>{document.querySelector('[data-action="import-jira-card"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));return null})()`,
				);
				await command(key, kind);
				await h.waitFor(
					`[...document.querySelectorAll('.notice:not([data-import-old-notice])')].some(n=>n.textContent.includes(${JSON.stringify(kind === 'batch' ? 'Processed 0 issues successfully, 1 failed' : 'Could not update the note. Check Jira access and field mappings.')}))`,
					20000,
				);
				await h.evaluate('window.__importRace.release()');
				await finish();
				await close();
			} else {
				await command(key, kind);
				await h.waitFor('window.__importRace.entered', 20000);
				await start(key);
				await h.click('[data-action="import-jira-card"]');
				await h.waitFor(`document.querySelector('[data-action="import-jira-card"]')?.disabled===false`, 20000);
				assert.equal(issued((await h.ledger()).slice(offset), key).length, kind === 'batch' ? 0 : 1);
				await close();
				await h.evaluate('window.__importRace.release()');
				await h.waitFor(
					`${plugin}.settings.issueKeyToFilePathCache && Object.values(${plugin}.settings.issueKeyToFilePathCache).some(v=>v?.path===${JSON.stringify(ownerPath)})`,
					20000,
				);
			}
			assert.deepEqual(await notes(key), [ownerPath]);
			const stampEntries = Object.entries((await h.readSettings()).issueKeyToFilePathCache).filter(
				([, entry]) => entry?.path === ownerPath,
			);
			assert.equal(stampEntries.length, 1);
			const [scope, stamp] = stampEntries[0],
				parts = JSON.parse(scope);
			assert.equal(parts[0], 'fixture-a');
			assert.equal(parts[4], key);
			assert.equal(
				stamp.ctime,
				await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(ownerPath)}).stat.ctime`),
			);
			if (first === 'board') {
				const binding = (await readConfig()).jira.connectionBindings.find((b) => b.path === ownerPath);
				assert.equal(binding?.connectionId, 'fixture-a');
				assert.equal(binding?.fileCtime, stamp.ctime);
			}
			await h.evaluate('delete window.__importRace');
			h.check(
				`${first}-first race versus actual ${kind} command uses one shared lease across different folders, creates at most one file, rejects busy work and never deadlocks`,
				true,
			);
		}

	await seed('MIMPORT-820');
	await start('MIMPORT-820');
	const offsetLate = (await h.ledger()).length;
	await h.click('[data-action="import-jira-card"]');
	await h.waitFor(`document.querySelector('[data-creation-mode]').disabled`);
	await waitRequest('MIMPORT-820', offsetLate);
	await h.evaluate(`(()=>{window.__closedImportModal=${view}.v2.activeModal;return null})()`);
	// Closing after dispatch invalidates the real modal intent; the physical GET may finish.
	await close();
	await h.evaluate(`(()=>{window.__closedImportModal.open();return null})()`);
	await settleResponse();
	assert.deepEqual(await notes('MIMPORT-820'), []);
	assert(issued((await h.ledger()).slice(offsetLate), 'MIMPORT-820').length <= 1);
	await closeIfOpen();
	await h.evaluate('delete window.__closedImportModal');
	h.check(
		'closing/reopening the native modal invalidates an older sending generation without a new note, duplicate GET or stale result',
		true,
	);

	for (const drift of ['origin', 'connection']) {
		const key = drift === 'origin' ? 'MIMPORT-822' : 'MIMPORT-823';
		await seed(key);
		await start(key);
		const saved = (await h.readSettings()).connections,
			offset = (await h.ledger()).length;
		await h.click('[data-action="import-jira-card"]');
		await waitRequest(key, offset);
		if (drift === 'origin')
			await writeConfig((config) => {
				config.creation.templatePath = templatePath;
			});
		else
			await h.evaluate(
				`(async()=>{const p=${plugin};await p.saveSettings(s=>({connections:s.connections.map(c=>c.connectionId==='fixture-a'?{...c,apiToken:'isolated-invalidated-token'}:c)}));return null})()`,
			);
		await settleResponse();
		assert.deepEqual(await notes(key), []);
		await closeIfOpen();
		if (drift === 'origin')
			await writeConfig((config) => {
				config.creation.templatePath = '';
			});
		else
			await h.evaluate(
				`(async()=>{await ${plugin}.saveSettings(()=>({connections:${JSON.stringify(saved)}}));return null})()`,
			);
		h.check(
			`changing the captured ${drift} while a real GET is pending prevents its stale note/binding commit`,
			true,
		);
	}

	// Vault-side collisions and ambiguous identity must never be treated as permission to overwrite.
	await seed('MIMPORT-824');
	const collisionPath = folder + '/Keep user note.md',
		collisionBytes = 'User-only collision content.\n';
	await h.evaluate(
		`(async()=>{await app.vault.create(${JSON.stringify(collisionPath)},${JSON.stringify(collisionBytes)});return null})()`,
	);
	await start('MIMPORT-824', 'Keep user note');
	await h.click('[data-action="import-jira-card"]');
	await h.waitFor(`document.querySelector('[data-action="import-jira-card"]')?.disabled===false`, 20000);
	assert.equal(await h.readVault(collisionPath), collisionBytes);
	assert.deepEqual(await notes('MIMPORT-824'), []);
	await change('[data-import-name]', 'Corrected name', 'input');
	await submit();
	await close();
	assert.deepEqual(await notes('MIMPORT-824'), [folder + '/Corrected name.md']);
	assert.equal(await h.readVault(collisionPath), collisionBytes);
	h.check(
		'path collision preserves user bytes; correcting the optional name imports one note without overwrite',
		true,
	);

	const ambiguousPaths = [ordinaryFolder + '/Ambiguous one.md', folder + '/Ambiguous two.md'];
	const connection = (await h.readSettings()).connections.find((c) => c.connectionId === 'fixture-a');
	const ambiguousBytes = `---\nkey: MIMPORT-825\nself: ${connection.jiraUrl.replace(/\/$/, '')}/rest/api/2/issue/MIMPORT-825\n---\nKeep duplicate evidence.\n`;
	await h.evaluate(
		`(async()=>{for(const path of ${JSON.stringify(ambiguousPaths)})await app.vault.create(path,${JSON.stringify(ambiguousBytes)});return null})()`,
	);
	await start('MIMPORT-825');
	const ambiguousOffset = (await h.ledger()).length;
	await h.click('[data-action="import-jira-card"]');
	await h.waitFor(`document.querySelector('[data-action="import-jira-card"]')?.disabled===false`, 20000);
	assert.equal((await h.ledger()).length, ambiguousOffset);
	for (const path of ambiguousPaths) assert.equal(await h.readVault(path), ambiguousBytes);
	assert.deepEqual(await notes('MIMPORT-825'), ambiguousPaths.sort());
	await close();
	h.check('ambiguous canonical duplicates across folders block before GET and preserve both notes', true);

	const savedConnections = (await h.readSettings()).connections;
	await h.evaluate(`(async()=>{await ${plugin}.saveSettings(()=>({connections:[]}));return null})()`);
	await start('MIMPORT-821');
	assert.equal(await h.evaluate(`document.querySelector('[data-action="import-jira-card"]').disabled`), true);
	assert(
		(await h.evaluate(`document.querySelector('.jira-kanban-create-modal').textContent`)).includes(
			'Configure an available',
		),
	);
	await close();
	await h.evaluate(
		`(async()=>{await ${plugin}.saveSettings(()=>({connections:${JSON.stringify(savedConnections)}}));return null})()`,
	);
	h.check('no-connection import remains explained and disabled without selecting a fallback account', true);

	// A resolved note can be hidden without being a failed or unbound import.
	await writeConfig((config) => {
		config.unlistedPolicy = 'hidden';
		config.columnsByProperty['note.status'] = config.columnsByProperty['note.status'].filter(
			(c) => c.id === 'todo',
		);
	});
	for (const locale of ['en', 'ru']) {
		const key = locale === 'en' ? 'MIMPORT-830' : 'MIMPORT-831';
		await seed(key);
		await h.patchJiraFixture('/jira-a', key, { status: { id: '4', name: 'Done' } });
		await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)})`);
		await start(key);
		await submit();
		assert.equal(await h.evaluate(`app.workspace.getActiveFile()?.path`), basePath);
		const text = await h.evaluate(`[...document.querySelectorAll('.notice')].map(n=>n.textContent).join('\\n')`);
		assert(text.includes(locale === 'en' ? 'card is not visible' : 'карточка не видна'), text);
		assert.equal(
			(await readConfig()).jira.connectionBindings.filter((b) => b.path === folder + '/' + key + '.md').length,
			1,
		);
		assert((await h.readVault(folder + '/' + key + '.md')).includes('status: Done'));
		for (const theme of ['dark', 'light'])
			for (const width of [1440, 520]) {
				await h.evaluate(
					`document.body.classList.remove('theme-dark','theme-light');document.body.classList.add('theme-${theme}')`,
				);
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height: 1000,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await shot(`004-import-hidden-${locale}-${theme}-${width}`);
			}
		await close();
		await h.client.send('Emulation.clearDeviceMetricsOverride');
	}
	await h.evaluate(`localStorage.setItem('language','en')`);
	const mutations = (await h.ledger())
		.slice(ledgerStart)
		.filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method.toUpperCase()) && /\/issue(?:\/|$)/.test(r.path));
	assert.equal(mutations.length, 0);
	h.check(
		'hidden-status imports keep confirmed bindings and real status, explain invisibility in EN/RU and never mutate Jira or auto-open notes',
		true,
	);
}
