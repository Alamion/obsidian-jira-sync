import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { FIXTURE_CONNECTIONS } from '../fake-jira.mjs';

export async function run(h, { vaultPath, jiraOrigin }) {
	const plugin = `app.plugins.plugins['jira-sync']`;
	const anchor = 'Safety review anchor.md';
	await h.evaluate(
		`(async()=>{localStorage.setItem('language','en');await app.vault.create(${JSON.stringify(anchor)},'Safety review.\\n');await app.workspace.openLinkText(${JSON.stringify(anchor)},'',false);return null})()`,
	);
	const control = async (body) => {
		const response = await fetch(jiraOrigin + '/__control', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});
		assert.equal(response.status, 200);
	};
	const seed = async (folder, key, account = 'a', priority = false) => {
		const connection = FIXTURE_CONNECTIONS.find((item) => item.contextPath === '/jira-' + account);
		await h.seedJiraFixture(connection.contextPath, key);
		await control({
			action: 'patch-issue',
			contextPath: connection.contextPath,
			issueKey: key,
			fields: { summary: 'Before ' + key, updated: new Date().toISOString() },
		});
		const headers = {
			Authorization:
				connection.authMethod === 'basic'
					? 'Basic ' + Buffer.from(connection.email + ':' + connection.apiToken).toString('base64')
					: 'Bearer ' + connection.apiToken,
		};
		const response = await fetch(
			`${jiraOrigin}${connection.contextPath}/rest/api/${connection.apiVersion}/issue/${key}`,
			{ headers },
		);
		assert.equal(response.status, 200);
		const remote = await response.json();
		const path = folder + '/' + key + '.md';
		const content = `---\nkey: ${key}\nself: ${remote.self}\nsummary: Before ${key}\n${priority ? 'priority: User priority\n' : ''}---\nKeep this body.\n`;
		await h.evaluate(`(async()=>{
			const p=${plugin};
			if(!app.vault.getFolderByPath(${JSON.stringify(folder)}))await app.vault.createFolder(${JSON.stringify(folder)});
			await app.vault.create(${JSON.stringify(path)},${JSON.stringify(content)});
			await p.saveSettings(s=>({currentConnectionIndex:s.connections.findIndex(c=>c.connectionId===${JSON.stringify(connection.connectionId)})}));
			await p.setFilePathForIssueKey(${JSON.stringify(key)},${JSON.stringify(path)});
			return null;
		})()`);
		return { key, path, account, connection };
	};
	const addRule = async (folder, catchUp = true) =>
		h.evaluate(`(async()=>{
		// Persisted overdue fixture, not a patched clock/evaluator/runner. Real
		// minute-boundary scheduling remains covered by v2-folder-automation.
		const r=await ${plugin}.automation.store.add(Date.now()-120000,{
			folder:${JSON.stringify(folder)},enabled:true,cron:'* * * * *',catchUpOnResume:${catchUp}
		},Intl.DateTimeFormat().resolvedOptions().timeZone);return r.id;
	})()`);
	const due = async () =>
		h.evaluate(
			`(async()=>{await ${plugin}.automation.scheduler.evaluate();await ${plugin}.automation.scheduler.idle();return null})()`,
		);
	const result = async (id) =>
		(await h.readSettings()).jiraAutomation.rules.find((rule) => rule.id === id)?.state?.lastResult;
	const remove = async (id) =>
		h.evaluate(
			`(async()=>{const p=${plugin},r=p.automation.store.read().rules.find(r=>r.id===${JSON.stringify(id)});if(r)await p.automation.store.remove(r.id,r.revision);return null})()`,
		);
	const issueReads = (rows, account) =>
		rows.filter(
			(row) =>
				row.method === 'GET' &&
				/\/issue\/[^/]+$/.test(row.path) &&
				(!account || row.path.startsWith('/jira-' + account + '/')),
		);
	const waitRead = async (offset, key) => {
		const deadline = Date.now() + 20000;
		while (Date.now() < deadline) {
			if (issueReads((await h.ledger()).slice(offset)).some((row) => row.issueKey === key)) return;
			await new Promise((resolve) => setTimeout(resolve, 40));
		}
		throw new Error('Production issue GET did not start: ' + key);
	};
	const running = async () => h.evaluate(`(()=>{void ${plugin}.automation.scheduler.evaluate();return null})()`);

	// A rate limit on login must reach the same durable account pause as issue GET.
	await h.evaluate(`(async()=>{const p=${plugin};
		window.__safetyAConnection={...p.settings.connections.find(c=>c.connectionId==='fixture-a')};
		await p.saveSettings(s=>({connections:s.connections.map(c=>c.connectionId==='fixture-a'?{
			...c,authMethod:'session',username:'fixture-a',password:'fake-password-a',sessionCookie:''
		}:c)}));return null})()`);
	await seed('Safety session', 'SAFETY-91');
	await seed('Safety session', 'SAFETY-92');
	await control({ action: 'fault', contextPath: '/jira-a', kind: 'rate-limit-session' });
	let offset = (await h.ledger()).length;
	const sessionRule = await addRule('Safety session');
	await due();
	const sessionRows = (await h.ledger()).slice(offset);
	assert.equal(
		sessionRows.filter((row) => row.method === 'POST' && row.path.endsWith('/rest/auth/1/session')).length,
		1,
	);
	assert.equal(issueReads(sessionRows).length, 0);
	assert.equal((await result(sessionRule)).counts.skipped, 1);
	assert(
		(await h.readSettings()).jiraAutomation.accountCooldowns.some(
			(entry) =>
				entry.connectionId === 'fixture-a' &&
				JSON.parse(entry.expectedAccount)[0] === 'session' &&
				entry.notBeforeUtc > Date.now(),
		),
	);
	await remove(sessionRule);
	await h.evaluate(
		`(async()=>{const p=${plugin};await p.saveSettings(s=>({connections:s.connections.map(c=>c.connectionId==='fixture-a'?window.__safetyAConnection:c)}));delete window.__safetyAConnection;return null})()`,
	);
	h.check('session-login 429 persists account cooldown before any issue GET or subsequent login', true);

	// Auth errors halt only their account within the current folder run.
	await seed('Safety auth', 'SAFETY-101');
	await seed('Safety auth', 'SAFETY-102');
	await seed('Safety auth', 'SAFETY-103', 'b');
	await control({ action: 'fault', contextPath: '/jira-a', kind: 'forbid-read' });
	offset = (await h.ledger()).length;
	const authRule = await addRule('Safety auth');
	await due();
	assert.deepEqual((await result(authRule)).counts, {
		discovered: 3,
		local: 0,
		updated: 0,
		current: 1,
		failed: 1,
		skipped: 1,
		unprocessed: 0,
	});
	assert.equal(issueReads((await h.ledger()).slice(offset), 'a').length, 1);
	await remove(authRule);
	h.check('403 stops remaining same-account targets while the other account completes', true);

	// Three independently saved rules share a durable 429 account deadline.
	await seed('Safety rate A', 'SAFETY-201');
	await seed('Safety rate A', 'SAFETY-202');
	await seed('Safety rate B', 'SAFETY-203');
	await seed('Safety other account', 'SAFETY-204', 'b');
	await control({ action: 'fault', contextPath: '/jira-a', kind: 'rate-limit-read' });
	offset = (await h.ledger()).length;
	const a = await addRule('Safety rate A');
	const b = await addRule('Safety rate B');
	const c = await addRule('Safety other account');
	await due();
	const rows = (await h.ledger()).slice(offset);
	assert.equal(issueReads(rows, 'a').length, 1);
	assert.equal(issueReads(rows, 'b').length, 1);
	assert.equal((await result(a)).kind, 'partial');
	assert.equal((await result(b)).counts.skipped, 1);
	assert.equal((await result(c)).kind, 'success');
	const cooldown = (await h.readSettings()).jiraAutomation.accountCooldowns.find(
		(entry) => entry.connectionId === 'fixture-a' && JSON.parse(entry.expectedAccount)[0] === 'bearer',
	);
	assert(cooldown.notBeforeUtc > Date.now() + 1000000);
	for (const id of [a, b, c]) await remove(id);
	h.check('429 in one rule prevents same-account GETs in another rule, without stopping the other account', true);

	offset = (await h.ledger()).length;
	await h.saveLayout();
	await h.restart();
	const recreated = await addRule('Safety rate B');
	await due();
	assert.equal(issueReads((await h.ledger()).slice(offset), 'a').length, 0);
	assert.equal((await result(recreated)).counts.skipped, 1);
	assert.equal(
		(await h.readSettings()).jiraAutomation.accountCooldowns.find(
			(entry) => entry.expectedAccount === cooldown.expectedAccount,
		).notBeforeUtc,
		cooldown.notBeforeUtc,
	);
	await remove(recreated);
	h.check('account cooldown survives real restart and deletion/recreation of all its rules', true);

	// No-op bootstrap establishes actual production evidence. Each subsequent
	// late-response case uses a newly due rule, not a direct/mocked pull service.
	for (const [index, change] of ['edit', 'editor', 'disable', 'delete'].entries()) {
		const folder = 'Safety late ' + change;
		const note = await seed(folder, 'SAFETY-' + (301 + index), 'b');
		const initial = await addRule(folder);
		await due();
		assert.equal((await result(initial)).counts.current, 1);
		await remove(initial);
		await control({
			action: 'patch-issue',
			contextPath: '/jira-b',
			issueKey: note.key,
			fields: { summary: 'After ' + note.key, updated: new Date().toISOString() },
		});
		const before = await h.readVault(note.path);
		offset = (await h.ledger()).length;
		const id = await addRule(folder);
		await running();
		await waitRead(offset, note.key);
		let expected = before;
		if (change === 'edit') {
			expected += '\nUser work during GET.\n';
			await h.evaluate(
				`app.vault.append(app.vault.getFileByPath(${JSON.stringify(note.path)}),'\\nUser work during GET.\\n').then(()=>null)`,
			);
		} else if (change === 'editor') {
			await h.evaluate(
				`(async()=>{await app.workspace.openLinkText(${JSON.stringify(note.path)},'',true);await app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:${JSON.stringify(note.path)},mode:'source'}});return null})()`,
			);
		} else if (change === 'disable') {
			await h.evaluate(
				`(async()=>{const p=${plugin},r=p.automation.store.read().rules.find(r=>r.id===${JSON.stringify(id)});await p.automation.store.edit(r.id,r.revision,{enabled:false},Date.now(),Intl.DateTimeFormat().resolvedOptions().timeZone);return null})()`,
			);
		} else await remove(id);
		await h.evaluate(`(async()=>{await ${plugin}.automation.scheduler.idle();return null})()`);
		await h.assertVaultUnchanged(note.path, expected);
		assert.equal(issueReads((await h.ledger()).slice(offset)).length, 1);
		if (change === 'edit' || change === 'editor') {
			const last = await result(id);
			assert.equal(last.counts.updated, 0);
			assert(
				last.problems.some(
					(problem) => problem.reason === (change === 'edit' ? 'locally-modified' : 'note-being-edited'),
				),
			);
		}
		await remove(id);
		await h.evaluate(
			`(async()=>{await app.workspace.openLinkText(${JSON.stringify(anchor)},'',false);return null})()`,
		);
		h.check(`late GET cannot overwrite after ${change}`, true);
	}

	// Exercise the real ordinary command with a failing user converter, not a
	// forged success receipt or a fake baseline.
	const incomplete = await seed('Safety incomplete', 'SAFETY-401', 'b', true);
	await control({
		action: 'patch-issue',
		contextPath: '/jira-b',
		issueKey: incomplete.key,
		fields: { summary: 'Manual partial result', updated: new Date().toISOString() },
	});
	await h.evaluate(`(async()=>{
		const p=${plugin};
		window.__safetyPriorityMapping=p.settings.fieldMapping.fieldMappings.priority;
		p.settings.fieldMapping.fieldMappings.priority={jiraFieldName:'priority',toJira:()=>null,fromJira:()=>{throw new Error('Fixture converter error')}};
		await app.workspace.openLinkText(${JSON.stringify(incomplete.path)},'',false);return null;
	})()`);
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(incomplete.path)}))?.frontmatter?.key===${JSON.stringify(incomplete.key)}`,
	);
	await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira')`);
	await h.waitFor(
		`[...document.querySelectorAll('.notice')].some(el=>el.textContent.includes('Issue SAFETY-401 imported successfully'))`,
	);
	await h.evaluate(
		`(async()=>{const p=${plugin};if(window.__safetyPriorityMapping)p.settings.fieldMapping.fieldMappings.priority=window.__safetyPriorityMapping;else delete p.settings.fieldMapping.fieldMappings.priority;delete window.__safetyPriorityMapping;await app.workspace.openLinkText(${JSON.stringify(anchor)},'',false);return null})()`,
	);
	assert.equal(
		(await h.readSettings()).kanbanRefreshBaselines.entries.some((entry) => entry.key.includes(incomplete.path)),
		false,
	);
	const incompleteBytes = await h.readVault(incomplete.path);
	const incompleteRule = await addRule('Safety incomplete');
	await due();
	assert((await result(incompleteRule)).problems.some((problem) => problem.reason === 'initial-pull-required'));
	await h.assertVaultUnchanged(incomplete.path, incompleteBytes);
	await remove(incompleteRule);
	h.check('ordinary partial mapping success cannot seed evidence or authorize an automatic overwrite', true);

	// Scope ambiguity/key-only identity and a valid pending journal all block pulls.
	const duplicate = await seed('Safety exclusions', 'SAFETY-602', 'b');
	const pending = await seed('Safety exclusions', 'SAFETY-603', 'b');
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await app.vault.create('Safety exclusions/Unproven.md','---\\nkey: SAFETY-601\\n---\\nUnproven note.\\n');
		await app.vault.copy(app.vault.getFileByPath(${JSON.stringify(duplicate.path)}),'Safety exclusions/Duplicate.md');
		window.__safetyPendingJournal=p.settings.pendingKanbanSync;
		const [scope,stamp]=Object.entries(p.settings.issueKeyToFilePathCache).find(([scope,stamp])=>stamp?.path===${JSON.stringify(pending.path)});
		const [connectionId,expectedBaseUrl,expectedAccount]=JSON.parse(scope);
		await p.saveSettings(s=>({pendingKanbanSync:{schemaVersion:1,entries:[...s.pendingKanbanSync.entries,{
			operationId:'safety-pending',connectionId,expectedBaseUrl,expectedAccount,
			issueKey:${JSON.stringify(pending.key)},filePath:${JSON.stringify(pending.path)},fileCtime:stamp.ctime,
			originBasePath:'safety-not-a-board.base',originViewName:'Board',
			localProperty:'priority',jiraField:'priority',statusProperty:'status',
			mappingSignature:'fixture-pending-contract',reason:'local-sync-failed',createdAt:Date.now()
		}]}}));return null;
	})()`);
	offset = (await h.ledger()).length;
	const exclusions = await addRule('Safety exclusions');
	await due();
	const exclusionsResult = await result(exclusions);
	assert.equal(exclusionsResult.counts.skipped, 4);
	assert.equal(exclusionsResult.counts.failed, 0);
	for (const reason of ['ambiguous-issue-note', 'issue-already-pending', 'note-scope-unproven'])
		assert(exclusionsResult.problems.some((problem) => problem.reason === reason));
	assert.equal(issueReads((await h.ledger()).slice(offset)).length, 0);
	assert((await h.readSettings()).pendingKanbanSync.entries.some((entry) => entry.operationId === 'safety-pending'));
	await remove(exclusions);
	await h.evaluate(
		`(async()=>{await ${plugin}.saveSettings(()=>({pendingKanbanSync:window.__safetyPendingJournal}));delete window.__safetyPendingJournal;return null})()`,
	);
	h.check(
		'pending operation, ambiguous duplicate identity and key-only notes are skipped before GET without clearing the journal',
		true,
	);

	// Physical startup handles persisted missed slots and interrupted claims.
	for (const catchUp of [false, true]) {
		const folder = 'Safety resume ' + catchUp;
		const note = await seed(folder, catchUp ? 'SAFETY-502' : 'SAFETY-501', 'b');
		await h.evaluate(`${plugin}.automation.scheduler.dispose()`);
		const id = await addRule(folder, catchUp);
		offset = (await h.ledger()).length;
		await h.saveLayout();
		await h.restart();
		await h.waitFor(
			`${plugin}.settings.jiraAutomation.rules.find(r=>r.id===${JSON.stringify(id)})?.state?.nextSlot.atUtc>Date.now()`,
		);
		if (catchUp)
			await h.waitFor(
				`!!${plugin}.settings.jiraAutomation.rules.find(r=>r.id===${JSON.stringify(id)})?.state?.lastResult`,
			);
		await h.evaluate(`(async()=>{await ${plugin}.automation.scheduler.idle();return null})()`);
		const rule = (await h.readSettings()).jiraAutomation.rules.find((entry) => entry.id === id);
		const reads = issueReads((await h.ledger()).slice(offset)).filter((row) => row.issueKey === note.key);
		assert.equal(reads.length, catchUp ? 1 : 0);
		assert(rule.state.nextSlot.atUtc > Date.now());
		if (catchUp) assert.equal(rule.state.lastResult.trigger, 'catch-up');
		await remove(id);
		h.check(`real restart coalesces missed slots with catch-up=${catchUp}`, true);
	}
	const focusNote = await seed('Safety focus', 'SAFETY-503', 'b');
	const focusRule = await addRule('Safety focus', false);
	await h.evaluate(`window.dispatchEvent(new Event('focus'));null`);
	await h.waitFor(
		`!!${plugin}.settings.jiraAutomation.rules.find(r=>r.id===${JSON.stringify(focusRule)})?.state?.lastResult`,
	);
	assert.equal((await result(focusRule)).trigger, 'scheduled');
	assert.equal((await result(focusRule)).counts.current, 1);
	assert((await h.readVault(focusNote.path)).includes('Keep this body.'));
	await remove(focusRule);
	h.check('focus without sleep executes ordinary due work even when catch-up is off', true);
	await h.evaluate(`(async()=>{
		const p=${plugin};p.automation.scheduler.dispose();
		const r=await p.automation.store.add(Date.now()-172800000,{
			folder:'Safety resume true',enabled:true,cron:'0 0 * * *',catchUpOnResume:true
		},Intl.DateTimeFormat().resolvedOptions().timeZone);
		await p.automation.store.claim(r.id,r.revision,Date.now(),'scheduled',Intl.DateTimeFormat().resolvedOptions().timeZone);
		return null;
	})()`);
	offset = (await h.ledger()).length;
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`${plugin}.settings.jiraAutomation.rules[0]?.state?.lastResult?.kind==='interrupted'`);
	await h.evaluate(`(async()=>{await ${plugin}.automation.scheduler.idle();return null})()`);
	const interrupted = (await h.readSettings()).jiraAutomation.rules[0];
	assert.equal(interrupted.state.lastResult.kind, 'interrupted');
	assert.equal(issueReads((await h.ledger()).slice(offset)).length, 0);
	await remove(interrupted.id);
	h.check('persisted claim without a result becomes interrupted after real restart and is never replayed', true);

	// Unknown future automation stays opaque across an unrelated save and restart.
	offset = (await h.ledger()).length;
	const opaque = { schemaVersion: 90, future: { enabled: true, marker: 'preserve' } };
	await h.evaluate(
		`(async()=>{const p=${plugin};await p.saveSettings(()=>({jiraAutomation:${JSON.stringify(opaque)}}));await p.saveSettings(s=>({collapsedSections:{...s.collapsedSections,automation:true}}));await p.automation.scheduler.evaluate();return null})()`,
	);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`${plugin}.automation.scheduler.problem==='automation-store-unavailable'`);
	assert.deepEqual((await h.readSettings()).jiraAutomation, opaque);
	assert.equal(issueReads((await h.ledger()).slice(offset)).length, 0);
	const mutations = (await h.ledger()).filter(
		(row) => ['POST', 'PUT', 'DELETE'].includes(row.method) && /\/issue(?:\/|$)/.test(row.path),
	);
	assert.equal(mutations.length, 0);
	h.check(
		'future automation survives save/restart without requests; the entire safety flow makes no Jira issue mutations',
		true,
	);
	const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(vaultPath), '004-safety-final.png'), Buffer.from(image.data, 'base64'));
}
