import assert from 'node:assert/strict';
import { stringify } from 'yaml';

/** Real processFrontMatter boundary proof; current-source adapter is a fixture, not board gesture acceptance. */
export async function run(h) {
	await h.waitFor(`!!app.plugins.plugins['jira-sync']?.localMoves`, 30000);
	const plugin = `app.plugins.plugins['jira-sync']`,
		name = 'Local worker probe.base',
		path = 'local-worker-note.md';
	const config = {
		schemaVersion: 2,
		viewId: 'local-worker',
		mode: 'local',
		columnsByProperty: {
			'note.local_stage': [
				{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		presentation: {},
		columnPresentation: {},
		cardPlacement: {},
		filters: {},
		jira: {
			fields: { key: 'note.key', status: 'note.status' },
			connectionBindings: [],
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const base = stringify({
		views: [{ type: 'jira-kanban', name: 'Local worker', jiraKanban: JSON.stringify(config) }],
	});
	const initial = await h.readSettings(),
		offset = (await h.ledger()).length;
	const setup = `(async()=>{
		const p=${plugin},file=app.vault.getFileByPath(${JSON.stringify(path)}),base=app.vault.getFileByPath(${JSON.stringify(name)});
		const config=${JSON.stringify(config)},raw=await app.vault.read(base);
		const {presentation,columnPresentation,cardPlacement,columnsByProperty,fallbackCollapsed,...operational}=config;
		const origin={basePath:base.path,baseCtime:base.stat.ctime,viewName:'Local worker',raw:JSON.stringify(config),sourceRevision:'fixture-source'};
		const expected=(await app.vault.read(file)).includes('local_stage: Done')?{kind:'scalar',value:'Done'}:{kind:'missing'};
		window.__localWorker={
			environment:{current:target=>target===file?{config,property:'note.local_stage',sourceToken:'fixture-generation',origin}:null,
				verifyOrigin:async()=>app.vault.getFileByPath(base.path)===base&&base.stat.ctime===origin.baseCtime&&(await app.vault.read(base))===raw},
			request:{operationId:'native-local',file,path:file.path,ctime:file.stat.ctime,property:'note.local_stage',expected,
				targetColumnId:'done',sourceToken:'fixture-generation',origin,
				operationalRevision:JSON.stringify({...operational,columnsByProperty:Object.fromEntries(Object.entries(columnsByProperty).map(([property,columns])=>[property,columns.map(({id,representedValues})=>({id,representedValues}))]))})},
		};
		return null;
	})()`;
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(name)},${JSON.stringify(base)});
		await app.vault.create(${JSON.stringify(path)},'Ordinary note, no frontmatter.\\n');
		await ${plugin}.propertyOwnership.reserve('local_stage',{basePath:${JSON.stringify(name)},viewId:'local-worker'});
		return null;
	})()`);
	try {
		await h.evaluate(setup);
		const move = () =>
			h.evaluate(`${plugin}.localMoves.move(window.__localWorker.request,window.__localWorker.environment)`);
		assert.equal((await move()).kind, 'confirmed');
		let bytes = await h.readVault(path);
		assert(bytes.includes('local_stage: Done'));
		assert(bytes.endsWith('Ordinary note, no frontmatter.\n'));
		h.check(
			'real host creates one local property on an ordinary note without frontmatter or Jira identity and preserves its body',
			true,
		);
		await h.evaluate(`(async()=>{
			const w=window.__localWorker;
			await app.fileManager.processFrontMatter(w.request.file,fm=>{delete fm.local_stage;fm.status='Independent Jira status';fm.key='BOARD-1';fm.keep='preserved';});
			w.request.expected={kind:'missing'};
			window.__localWorkerProcess=app.fileManager.processFrontMatter;
			app.fileManager.processFrontMatter=async function(file,callback){
				await window.__localWorkerProcess.call(this,file,callback);
				throw new Error('fixture lost acknowledgement');
			};
			return null;
		})()`);
		try {
			assert.equal((await move()).kind, 'local-unconfirmed');
		} finally {
			await h.evaluate(`app.fileManager.processFrontMatter=window.__localWorkerProcess`);
		}
		assert.equal((await move()).kind, 'local-unconfirmed');
		await h.evaluate(
			`(async()=>{await app.fileManager.processFrontMatter(window.__localWorker.request.file,fm=>{fm.local_stage='External';});return null;})()`,
		);
		await h.waitFor(`${plugin}.localMoves.states(window.__localWorker.request.file).length===0`);
		const observed = await h.evaluate(
			`(()=>{const r=window.__localWorker.request;return ${plugin}.localMoves.refresh(r.file,r.path,r.ctime,r.property);})()`,
		);
		assert.equal(observed.kind, 'none');
		bytes = await h.readVault(path);
		assert(bytes.includes('status: Independent Jira status'));
		assert(bytes.includes('key: BOARD-1'));
		assert(bytes.includes('keep: preserved'));
		assert(bytes.includes('local_stage: External'));
		h.check(
			'persisted write with lost acknowledgement blocks repeat; note-event observation resolves a later external value without replay, rollback or status/key changes',
			true,
		);
		await h.evaluate(`(async()=>{
			const w=window.__localWorker;
			w.request.expected={kind:'scalar',value:'External'};
			await ${plugin}.localMoves.move(w.request,w.environment);
			return null;
		})()`);
		const saved = await h.readVault(path);
		await h.restart();
		await h.waitFor(`!!${plugin}.localMoves`, 30000);
		await h.evaluate(setup);
		assert.equal((await move()).kind, 'noop');
		await h.assertVaultUnchanged(path, saved);
		assert.equal((await h.ledger()).length, offset);
		const settings = await h.readSettings();
		for (const key of ['pendingKanbanSync', 'outdatedKanbanStatus', 'connections', 'kanbanDefaults'])
			assert.deepEqual(settings[key], initial[key]);
		h.check(
			'physical host restart uses current local value with no resend, Jira requests, recovery journal or global/account changes',
			true,
		);
	} finally {
		await h.evaluate(
			`(async()=>{await ${plugin}.propertyOwnership.release('local_stage',{basePath:${JSON.stringify(name)},viewId:'local-worker'});delete window.__localWorker;delete window.__localWorkerProcess;return null;})()`,
		);
	}
}
