import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';

/** Production native membership/origin adapter and coordinator; not menu/drag acceptance. */
export async function run(h) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		surface = `app.workspace.activeLeaf.view.controller?.view?.v2`;
	await h.waitFor(`!!${plugin}?.kanbanRuntime`, 30000);
	const initial = await h.readSettings(),
		offset = (await h.ledger()).length,
		account = initial.connections[0].connectionId;
	const path = 'Native local source.base',
		folder = 'local-native-source';
	const notes = [`${folder}/bound-a.md`, `${folder}/bound-b.md`, `${folder}/ordinary.md`];
	const legacy = JSON.parse(parse(await h.readVault('moves.base')).views[0].jiraKanban);
	await h.evaluate(`(async()=>{
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(notes[0])},'---\\nkey: LOCAL-1\\nstatus: Independent\\nsummary: Bound A\\nstage: Todo\\nkeep: untouched\\n---\\nBound A body.\\n');
		await app.vault.create(${JSON.stringify(notes[1])},'---\\nkey: LOCAL-1\\nstatus: Independent\\nsummary: Bound B\\nstage: Todo\\n---\\nBound B body.\\n');
		await app.vault.create(${JSON.stringify(notes[2])},'Ordinary body, no Jira identity.\\n');
		return null;
	})()`);
	const stamps = await h.evaluate(`${JSON.stringify(notes)}.map(path=>app.vault.getFileByPath(path).stat.ctime)`);
	const config = {
		schemaVersion: 2,
		viewId: 'native-local-source',
		mode: 'local',
		columnsByProperty: {
			'note.stage': [
				{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
				{ id: 'done', label: 'Done', representedValues: ['Done'], collapsed: false },
			],
		},
		unlistedPolicy: 'column',
		presentation: { cardLayout: { titleProperty: 'note.summary', blocks: [] } },
		columnPresentation: {},
		cardPlacement: {},
		filters: legacy.filters,
		jira: {
			fields: legacy.fields,
			connectionBindings: notes
				.slice(0, 2)
				.map((path, index) => ({ path, fileCtime: stamps[index], issueKey: 'LOCAL-1', connectionId: account })),
			meBindings: [],
			fieldTargets: [],
			statusBindings: [],
			routing: [],
		},
	};
	const base = stringify({
		filters: { and: [`file.inFolder("${folder}")`] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Native local source',
				groupBy: { property: 'stage', direction: 'ASC' },
				order: ['summary', 'stage', 'status', 'key'],
				jiraKanban: JSON.stringify(config),
			},
		],
	});
	const owner = { basePath: path, viewId: config.viewId };
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(path)},${JSON.stringify(base)});
		await ${plugin}.propertyOwnership.reserve('stage',${JSON.stringify(owner)});
		return null;
	})()`);
	const open = async () => {
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(path)},'',false);return null;})()`,
		);
		await h.waitFor(
			`(()=>{const s=${surface};return s?.snapshot?.cards.size===3&&s.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(notes[0])}));})()`,
			30000,
		);
	};
	const capture = async (note) =>
		h.evaluate(`(()=>{
		const s=${surface};window.__nativeLocalCoordinator=s.moveCoordinator;
		window.__nativeLocalIntent=s.moveCoordinator.capture(app.vault.getFileByPath(${JSON.stringify(note)}));
		return window.__nativeLocalIntent?{expected:window.__nativeLocalIntent.expected,mode:window.__nativeLocalIntent.mode}:null;
	})()`);
	const move = () => h.evaluate(`window.__nativeLocalCoordinator.move(window.__nativeLocalIntent,'done')`);
	try {
		await open();
		await h.waitFor(
			`${surface}.snapshot.cards.get(${JSON.stringify(notes[0])})?.readOnlyReason==='duplicate-scoped-issue'`,
			30000,
		);
		await capture(notes[0]);
		assert.equal((await move()).kind, 'confirmed');
		await h.waitFor(
			`document.querySelector('[data-column-id="done"] .jira-kanban-card[data-path="${notes[0]}"]')`,
			30000,
		);
		let bytes = await h.readVault(notes[0]);
		assert(bytes.includes('stage: Done'));
		assert(bytes.includes('status: Independent'));
		assert(bytes.includes('keep: untouched'));
		assert(bytes.endsWith('Bound A body.\n'));
		await capture(notes[1]);
		assert.equal((await move()).kind, 'confirmed');
		h.check(
			'production Bases adapter moves two same-key bound notes independently in local mode, preserves Jira status/body and consumes native regrouping',
			true,
		);

		assert.deepEqual((await capture(notes[2])).expected, { kind: 'missing' });
		const changed = await h.evaluate(`(async()=>{
			const c=${plugin}.settings.connections[0],old=c.username;c.username='Changed account context';
			try{return await window.__nativeLocalCoordinator.move(window.__nativeLocalIntent,'done');}
			finally{c.username=old;}
		})()`);
		assert.equal(changed.kind, 'confirmed');
		bytes = await h.readVault(notes[2]);
		assert(bytes.includes('stage: Done'));
		assert(bytes.endsWith('Ordinary body, no Jira identity.\n'));
		h.check(
			'native missing-value intent moves an ordinary note without adopting Jira identity or depending on an account edit',
			true,
		);

		await capture(notes[2]);
		await h.evaluate(
			`(async()=>{await app.fileManager.processFrontMatter(window.__nativeLocalIntent.file,fm=>{fm.stage='External';});return null;})()`,
		);
		assert.equal((await move()).kind, 'blocked');
		assert((await h.readVault(notes[2])).includes('stage: External'));
		h.check(
			'an external property edit after native intent capture is not adopted as a new expected value and cannot be overwritten',
			true,
		);

		await capture(notes[0]);
		const drift = await h.evaluate(`(async()=>{
			const f=app.vault.getFileByPath(${JSON.stringify(path)}),original=await app.vault.read(f);
			await app.vault.adapter.write(f.path,original.replace('file.inFolder','file.notInFolder'));
			try{return await window.__nativeLocalCoordinator.move(window.__nativeLocalIntent,'done');}
			finally{await app.vault.modify(f,original);}
		})()`);
		assert.equal(drift.kind, 'blocked');
		await open();
		await capture(notes[0]);
		await h.evaluate(`(async()=>{await app.workspace.openLinkText('moves.base','',false);return null;})()`);
		assert.equal((await move()).kind, 'blocked');
		h.check(
			'persisted source drift and a disposed originating view both block captured local commands without a closed-source fallback',
			true,
		);

		await open();
		await h.evaluate(
			`(async()=>{await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(notes[0])}),fm=>{fm.stage='Todo';});return null;})()`,
		);
		await h.waitFor(
			`${surface}.snapshot.cards.get(${JSON.stringify(notes[0])})?.actualGroupValue.value==='Todo'`,
			30000,
		);
		await capture(notes[0]);
		const uncertain = await h.evaluate(`(async()=>{
			const manager=app.fileManager,original=manager.processFrontMatter;
			manager.processFrontMatter=async function(file,callback){await original.call(this,file,callback);throw new Error('fixture lost acknowledgement');};
			try{return await window.__nativeLocalCoordinator.move(window.__nativeLocalIntent,'done');}
			finally{manager.processFrontMatter=original;}
		})()`);
		assert.equal(uncertain.kind, 'local-unconfirmed');
		assert.equal((await move()).kind, 'local-unconfirmed');
		const observed = await h.evaluate(`window.__nativeLocalCoordinator.refresh(window.__nativeLocalIntent)`);
		assert.equal(observed.kind, 'observed');
		assert.equal(observed.relation, 'target');
		h.check(
			'production coordinator retains a lost-acknowledgement barrier and resolves it through local-only persisted observation',
			true,
		);

		const saved = await h.readVault(notes[0]);
		await h.restart();
		await open();
		await capture(notes[0]);
		assert.equal((await move()).kind, 'noop');
		await h.assertVaultUnchanged(notes[0], saved);
		assert.equal((await h.ledger()).length, offset);
		const final = await h.readSettings();
		for (const key of ['pendingKanbanSync', 'outdatedKanbanStatus', 'connections', 'kanbanDefaults'])
			assert.deepEqual(final[key], initial[key]);
		h.check(
			'native source capture after physical restart observes the persisted scalar without replay, remote requests or recovery/default/account writes',
			true,
		);
	} finally {
		await h.evaluate(
			`(async()=>{await ${plugin}.propertyOwnership.release('stage',${JSON.stringify(owner)});delete window.__nativeLocalCoordinator;delete window.__nativeLocalIntent;return null;})()`,
		);
	}
}
