import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parse, stringify } from 'yaml';

async function fault(jiraOrigin, issueKey, kind) {
	const res = await fetch(`${jiraOrigin}/__control`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ action: 'fault', contextPath: '/jira-a', issueKey, kind }),
	});
	assert.equal(res.status, 200);
}
export async function runRelatedRefresh(h, { jiraOrigin, plugin, key, sourceKey, path, importKey, url, shot }) {
	const file = `app.vault.getFileByPath(${JSON.stringify(path)})`;
	const run = () =>
		h.evaluate(`(async()=>{const p=${plugin};
		const result=await p.automation.scheduler.run({id:'related',folder:'Related imports'},
		{runId:'related',revision:1,slotUtc:Date.now(),claimedAtUtc:Date.now(),trigger:'scheduled'},()=>true);
		p.automation.scheduler.progress=null;return result})()`);
	const baseline = async () => {
		const entry = (await h.readSettings()).kanbanRefreshBaselines?.entries.find((row) => row.key.includes(path));
		assert.ok(entry, 'missing exact baseline');
		assert.equal(
			entry.contentHash,
			createHash('sha256')
				.update(await h.readVault(path))
				.digest('hex'),
		);
		return entry;
	};
	await h.seedJiraFixture('/jira-b', sourceKey);
	await h.patchJiraFixture('/jira-b', sourceKey, { customfield_12345: 'wrong account' });
	await h.patchJiraFixture('/jira-a', sourceKey, { customfield_12345: url });
	await importKey();
	await h.waitFor(`app.metadataCache.getFileCache(${file})?.frontmatter?.spec_url===${JSON.stringify(url)}`);
	await h.waitFor(
		`${plugin}.settings.kanbanRefreshBaselines?.entries.some(row=>row.key.includes(${JSON.stringify(path)}))`,
	);
	await h.waitFor(`app.workspace.getActiveFile()===${file}`);
	await h.evaluate(
		`(async()=>{await app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:${JSON.stringify(path)},mode:'source'}});return null})()`,
	);
	const before = await h.readVault(path);
	const first = await baseline();
	const offset = (await h.ledger()).length;
	assert.equal((await run()).problems[0]?.reason, 'note-being-edited');
	assert.equal((await h.ledger()).length, offset);
	await h.evaluate(
		`app.workspace.getLeavesOfType('markdown').filter(l=>l.view.file===${file}).forEach(l=>l.detach());null`,
	);
	await fault(jiraOrigin, sourceKey, 'forbid-read');
	assert.equal((await run()).problems[0]?.reason, 'related-read-failed');
	await h.assertVaultUnchanged(path, before);
	assert.deepEqual(await baseline(), first);
	h.check('editor and failed source preserve exact bytes and baseline after manual recovery', true);
	await h.patchJiraFixture('/jira-a', sourceKey, { customfield_12345: 'background value' });
	assert.equal((await run()).counts.updated, 1);
	assert.equal((await h.readVault(path)).split('background value').length, 3);
	assert.equal((await baseline()).updated, first.updated);
	h.check('folder runner commits both source-only changes with unchanged primary timestamp', true);
	const clean = await h.readVault(path);
	await h.evaluate(`app.vault.modify(${file},${JSON.stringify(clean + 'local edit')})`);
	assert.equal((await run()).problems[0]?.reason, 'locally-modified');
	await h.assertVaultUnchanged(path, clean + 'local edit');
	await h.evaluate(`app.vault.modify(${file},${JSON.stringify(clean)})`);
	await fault(jiraOrigin, sourceKey, 'rate-limit-read');
	const throttled = await h.evaluate(`(async()=>{
		const {store,scheduler}=${plugin}.automation,now=Date.now();
		const rule=await store.add(now-65000,{folder:'Related imports',enabled:true,cron:'* * * * *',catchUpOnResume:false});
		const claim=await store.claim(rule.id,rule.revision,now,'scheduled',rule.state.timezone);
		const result=await scheduler.run(rule,claim,()=>true);
		scheduler.progress=null;
		await store.complete(rule.id,rule.revision,result,Date.now());
		return {id:rule.id,revision:rule.revision,result};
	})()`);
	assert.equal(throttled.result.counts.failed, 1);
	assert.equal((await run()).problems[0]?.reason, 'account-cooldown');
	assert.ok(
		(await h.readSettings()).jiraAutomation.accountCooldowns.some(
			(c) => c.connectionId === 'fixture-a' && c.notBeforeUtc > Date.now() + 1000000,
		),
	);
	await h.assertVaultUnchanged(path, clean);
	await baseline();
	h.check('local drift and persistent source Retry-After block folder writes', true);
	for (const theme of ['light', 'dark']) {
		await h.evaluate(
			`app.changeTheme('${theme === 'dark' ? 'obsidian' : 'moonstone'}');app.setting.open();app.setting.openTabById('jira-sync');null`,
		);
		await h.waitFor(`document.querySelector('[data-section="automation"] .jira-collapsible-header')`);
		await h.evaluate(`(()=>{const s=document.querySelector('[data-section="automation"]'),header=s.querySelector('.jira-collapsible-header');
			if(header.getAttribute('aria-expanded')==='false')header.click();
			s.querySelector('.jira-automation-details-list').closest('details').open=true;return null})()`);
		for (const width of [1440, 520]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width,
				height: 900,
				deviceScaleFactor: 1,
				mobile: false,
			});
			await h.evaluate(
				`(()=>{const list=document.querySelector('.jira-automation-details-list');list.focus();list.scrollIntoView({block:'center'});return null})()`,
			);
			await h.waitFor(
				`/Could not read a related issue|Не удалось прочитать связанную задачу/.test(document.querySelector('.jira-automation-details-list').textContent)`,
			);
			await shot(`cooldown-${theme}-${width}`);
		}
		await h.client.send('Emulation.clearDeviceMetricsOverride');
		await h.evaluate('app.setting.close();null');
	}
	await h.evaluate(`${plugin}.automation.store.remove('${throttled.id}',${throttled.revision})`);
	const board = parse(await h.readVault('moves.base'));
	const view = board.views[0],
		config = JSON.parse(view.jiraKanban);
	config.connectionBindings = [{ path, issueKey: key, connectionId: 'fixture-a' }];
	view.jiraKanban = JSON.stringify(config);
	const text = stringify({ filters: { and: ['file.inFolder("Related imports")'] }, views: [view] });
	await h.evaluate(`(async()=>{await app.vault.create('Related refresh.base',${JSON.stringify(text)});
		await app.workspace.openLinkText('Related refresh.base','',false);return null})()`);
	await h.waitFor(`app.workspace.activeLeaf.view.controller?.view.latest?.snapshot.cards.size===1`, 30000);
	await h.patchJiraFixture('/jira-a', sourceKey, { customfield_12345: 'changed only' });
	const refresh = (role = false) =>
		h.evaluate(`(async()=>{
		const view=app.workspace.activeLeaf.view.controller.view,p=${plugin},r=p.kanbanRuntime;
		const ref=[...view.latest.snapshot.cards.values()][0].issueRef;
		const target={ref,path:ref.filePath,fileCtime:${file}.stat.ctime};
		const mappings=p.settings.fieldMapping.fieldMappings,previous=mappings.status;
		if(${role})mappings.status=mappings.spec_url;
		try{return await r.run(view.sourceView,ref,()=>r.statusRefresh.refresh(target,()=>true,
			${role}?'status':'all',${role}?undefined:r.statusRefresh.createIncrementalRun([target])))}
		finally{if(previous)mappings.status=previous;else delete mappings.status}
	})()`);
	const blockedOffset = (await h.ledger()).length;
	assert.equal((await refresh(true))?.reason, 'field-read-only');
	assert.equal((await h.ledger()).length, blockedOffset);
	assert.equal((await refresh())?.kind, 'updated');
	assert.equal((await h.readVault(path)).split('changed only').length, 3);
	assert.equal((await baseline()).updated, first.updated);
	const requests = (await h.ledger()).slice(offset).filter((row) => row.issueKey === sourceKey);
	assert.ok(requests.length >= 4 && requests.every((row) => row.method === 'GET' && row.path.startsWith('/jira-a/')));
	await shot('changed-only');
	h.check('actual board rejects derived status before dispatch and refreshes the captured account only', true);
}
export async function runRelatedCreation(h, { jiraOrigin, plugin, sourceKey, shot }) {
	const path = 'Related draft.md';
	await h.evaluate(`(async()=>{await app.vault.create('${path}','---\\nproject: CREATE\\nissuetype: Task\\nsummary: Related draft\\nspec_url: original\\n---\\nPersonal text\\n');
		await app.workspace.openLinkText('${path}','',false);return null})()`);
	await h.waitFor(
		`app.workspace.getActiveFile()?.path==='${path}'&&app.metadataCache.getFileCache(app.workspace.getActiveFile())?.frontmatter?.summary==='Related draft'`,
	);
	const offset = (await h.ledger()).length;
	await fault(jiraOrigin, sourceKey, 'forbid-read');
	assert.equal(await h.evaluate(`app.commands.executeCommandById('jira-sync:create-issue-jira')`), true);
	await h.waitFor(
		`[...document.querySelectorAll('.notice')].some(n=>/CREATE-\\d+/.test(n.textContent)&&/not be fully|не полностью/.test(n.textContent))`,
		15000,
	);
	await shot('created-incomplete');
	const bytes = await h.readVault(path);
	assert.match(bytes, /key: CREATE-\d+/);
	assert.ok(bytes.includes('spec_url: original') && bytes.includes('Personal text'));
	const rows = (await h.ledger()).slice(offset);
	assert.equal(rows.filter((row) => row.method !== 'GET').length, 1);
	assert.equal(rows.filter((row) => row.method === 'POST' && row.path.endsWith('/issue')).length, 1);
	assert.equal(rows.filter((row) => row.issueKey === sourceKey && row.method === 'GET').length, 1);
	h.check('one primary POST retains key on source denial with no replay or source mutation', true);
}
