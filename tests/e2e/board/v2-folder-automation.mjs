import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath, jiraOrigin }) {
	if (process.env.E2E_AUTOMATION_LOAD === '1') return workload(h, { vaultPath });
	const plugin = `app.plugins.plugins['jira-sync']`,
		folder = 'Automatic Jira notes',
		key = 'AUTOPULL-901';
	const path = folder + '/Remote.md',
		local = folder + '/Local.md';
	await h.seedJiraFixture('/jira-a', key);
	const patch = async (summary) => {
		const response = await fetch(jiraOrigin + '/__control', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'patch-issue',
				contextPath: '/jira-a',
				issueKey: key,
				fields: { summary, updated: new Date().toISOString() },
			}),
		});
		assert.equal(response.status, 200);
	};
	await patch('Before scheduled update');
	const connection = (await h.readSettings()).connections.find((item) => item.connectionId === 'fixture-a');
	const remote = await h.readIssue('/jira-a', key, { Authorization: `Bearer ${connection.apiToken}` });
	// Bootstrap compares the exact mapped projection; seed the API's actual identity
	// rather than assuming that a canonical self always ends in the public key.
	const self = remote.self;
	await h.evaluate(`(async()=>{
		localStorage.setItem('language','en');
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(path)},${JSON.stringify(`---\nkey: ${key}\nself: ${self}\nsummary: Before scheduled update\n---\nKeep this body.\n`)});
		await app.vault.create(${JSON.stringify(local)},'Local work without Jira identity.\\n');
		await Promise.all(app.workspace.getLeavesOfType('bases').map(leaf=>leaf.detach()));
		await app.workspace.openLinkText(${JSON.stringify(local)},'',false);
		app.setting.open();app.setting.openTabById('jira-sync');return null;
	})()`);
	await h.waitFor(`!!document.querySelector('[data-section="automation"]')`);
	await h.evaluate(`(()=>{const header=document.querySelector('[data-section="automation"] > .jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();return null})()`);
	await h.evaluate(
		`(()=>{document.querySelector('[data-section="automation"] > .jira-collapsible-header').focus();return null})()`,
	);
	for (const type of ['keyDown', 'keyUp'])
		await h.client.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
	await h.waitFor(
		`document.querySelector('[data-section="automation"] > .jira-collapsible-header').getAttribute('aria-expanded')==='false'`,
	);
	for (const type of ['keyDown', 'keyUp'])
		await h.client.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
	await h.waitFor(
		`document.querySelector('[data-section="automation"] > .jira-collapsible-header').getAttribute('aria-expanded')==='true'`,
	);
	const image = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		const shot = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(shot.data, 'base64'));
	};
	await h.evaluate(
		`(()=>{document.querySelector('[data-section="automation"]').scrollIntoView({block:'start'});return null})()`,
	);
	await image('004-automation-empty');
	await h.click('[data-action="automation-add"]');
	await h.waitFor(`!!document.querySelector('[data-automation-folder]')`);
	const input = async (selector, value) => {
		await h.evaluate(
			`(()=>{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));return null})()`,
		);
	};
	await input('[data-automation-folder]', folder);
	await h.evaluate(
		`(()=>{const select=document.querySelector('[data-schedule-mode]');select.value='cron';select.dispatchEvent(new Event('change',{bubbles:true}));return null})()`,
	);
	await input('[data-automation-cron]', '0 9 31 FEB *');
	assert.equal(await h.evaluate(`document.querySelector('[data-action="automation-apply"]').disabled`), true);
	assert.equal((await h.readSettings()).jiraAutomation?.rules?.length ?? 0, 0);
	await image('004-automation-invalid');
	await input('[data-automation-cron]', '* * * * *');
	await h.click('[data-action="automation-apply"]');
	await h.waitFor(`!document.querySelector('.jira-automation-modal')`);
	await h.click('[data-automation-enabled]');
	await h.waitFor(`${plugin}.settings.jiraAutomation?.rules[0]?.enabled===true`);
	const ruleId = (await h.readSettings()).jiraAutomation.rules[0].id;
	const before = await h.readVault(path),
		localBytes = await h.readVault(local);
	const mtime = await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(path)}).stat.mtime`);
	const active = await h.evaluate(`app.workspace.getActiveFile()?.path`);
	const ledgerOffset = (await h.ledger()).length;
	await image('004-automation-saved');
	await h.waitFor(`${plugin}.automation.scheduler.progress?.ruleId===${JSON.stringify(ruleId)}`, 100000);
	await h.waitFor(`document.querySelector('[data-automation-status]')?.textContent.includes('Refreshing:')`);
	await h.evaluate(
		`(()=>{document.querySelector('[data-automation-status]').scrollIntoView({block:'center'});return null})()`,
	);
	await image('004-automation-progress');
	await h.waitFor(`${plugin}.settings.jiraAutomation?.rules[0]?.state?.lastResult?.kind==='success'`, 100000);
	await h.waitFor(
		`!document.querySelector('.jira-automation-preview').textContent.includes(new Date(${plugin}.settings.jiraAutomation.rules[0].state.lastClaim.slotUtc).toLocaleString())`,
	);
	assert.equal(await h.readVault(path), before);
	assert.equal(await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(path)}).stat.mtime`), mtime);
	h.check('native rule persists and real minute-boundary no-op seeds evidence without note mtime churn', true);
	await patch('After scheduled update');
	const firstRun = (await h.readSettings()).jiraAutomation.rules[0].state.lastResult.runId;
	await h.waitFor(
		`${plugin}.settings.jiraAutomation?.rules[0]?.state?.lastResult?.runId!==${JSON.stringify(firstRun)} &&
		${plugin}.settings.jiraAutomation?.rules[0]?.state?.lastResult?.counts.updated===1`,
		100000,
	);
	assert((await h.readVault(path)).includes('summary: After scheduled update'));
	assert((await h.readVault(path)).includes('Keep this body.'));
	assert.equal(await h.readVault(local), localBytes);
	assert.equal(await h.evaluate(`app.workspace.getActiveFile()?.path`), active);
	assert.equal(await h.evaluate(`app.workspace.getLeavesOfType('bases').length`), 0);
	assert.equal(await h.evaluate(`document.querySelectorAll('.notice').length`), 0);
	const requests = (await h.ledger()).slice(ledgerOffset);
	assert(requests.filter((r) => r.path.includes('/issue/' + key)).length >= 2);
	assert.equal(requests.filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method.toUpperCase())).length, 0);
	assert((await h.readSettings()).kanbanRefreshBaselines.entries.some((entry) => entry.key.includes(path)));
	await h.waitFor(`document.querySelector('.jira-automation-result-counts')?.textContent.includes('1 updated')`);
	assert.equal(
		await h.evaluate(`!!document.querySelector('.jira-automation-result-counts').closest('details')`),
		false,
	);
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-automation-result-counts').closest('[data-automation-rule]').dataset.automationRule`,
		),
		ruleId,
	);
	await image('004-automation-result');
	h.check(
		'background production GET and atomic mapped update work without boards, focus change, Jira mutation or per-note Notice',
		true,
	);

	for (const locale of ['en', 'ru'])
		for (const theme of ['dark', 'light'])
			for (const width of [1440, 520]) {
				await h.evaluate(
					`(()=>{localStorage.setItem('language',${JSON.stringify(locale)});document.body.classList.toggle('theme-dark',${theme === 'dark'});document.body.classList.toggle('theme-light',${theme === 'light'});app.setting.close();app.setting.open();app.setting.openTabById('jira-sync');return null})()`,
				);
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height: 1000,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await h.waitFor(`!!document.querySelector('[data-section="automation"]')`);
				await h.evaluate(
					`(()=>{const section=document.querySelector('[data-section="automation"]');const header=section.querySelector('.jira-collapsible-header');if(header.getAttribute('aria-expanded')==='false')header.click();section.scrollIntoView({block:'start'});return null})()`,
				);
				await image(`004-automation-${locale}-${theme}-${width}`);
				await h.evaluate(
					`(()=>{document.querySelector('[data-automation-status]').scrollIntoView({block:'center'});return null})()`,
				);
				await image(`004-automation-status-${locale}-${theme}-${width}`);
				await h.evaluate(
					`(()=>{document.querySelector('.jira-automation-result-counts').scrollIntoView({block:'center'});return null})()`,
				);
				await image(`004-automation-counts-${locale}-${theme}-${width}`);
			}
	await h.evaluate(`(()=>{app.setting.close();localStorage.setItem('language','en');return null})()`);
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.saveLayout();
	await h.restart();
	await h.waitFor(
		`!!${plugin}.settings.jiraAutomation?.rules.find(r=>r.id===${JSON.stringify(ruleId)})?.state?.lastResult`,
	);
	const persisted = (await h.readSettings()).jiraAutomation.rules.find((rule) => rule.id === ruleId);
	assert.equal(persisted.state.lastResult.kind, 'success');
	h.check('cursor, last attempt, full success and result survive physical restart', true);
}

async function workload(h, { vaultPath }) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		root = 'Automation workload';
	const notes = Array.from({ length: 1000 }, (_, i) => ({
		key: `WORKLOAD-${i + 1}`,
		path: `${root}/Rule-${Math.floor(i / 50)}/${i + 1}.md`,
	}));
	for (let offset = 0; offset < notes.length; offset += 20)
		await Promise.all(notes.slice(offset, offset + 20).map((note) => h.seedJiraFixture('/jira-a', note.key)));
	const offset = (await h.ledger()).length;
	await h.evaluate(`(()=>{window.__automationLoadSetup=(async()=>{
		const p=${plugin};
		for(const r of p.automation.store.read().rules)await p.automation.store.remove(r.id,r.revision);
		await Promise.all(app.workspace.getLeavesOfType('bases').map(leaf=>leaf.detach()));
		await app.vault.create('Workload anchor.md','Unrelated local work.\\n');
		await app.workspace.openLinkText('Workload anchor.md','',false);
		await app.vault.createFolder(${JSON.stringify(root)});
		for(let i=0;i<20;i++)await app.vault.createFolder(${JSON.stringify(root)}+'/Rule-'+i);
		const notes=${JSON.stringify(notes)},stamps={};
		// Exact persisted ownership matches the ordinary import cache contract.
		// Use the existing setter to derive the canonical scope; batch only the
		// subsequent fixture stamp persistence, not the production pull.
		await app.vault.create(notes[0].path,'---\\nkey: '+notes[0].key+'\\nsummary: Fixture '+notes[0].key+'\\n---\\nWorkload body.\\n');
		await p.saveSettings(s=>({currentConnectionIndex:s.connections.findIndex(c=>c.connectionId==='fixture-a')}));
		await p.setFilePathForIssueKey(notes[0].key,notes[0].path);
		const sample=Object.keys(p.settings.issueKeyToFilePathCache).find(k=>{try{return JSON.parse(k)[4]===notes[0].key}catch{return false}});
		if(!sample)throw Error('Missing fixture ownership stamp');
		const scope=JSON.parse(sample);
		for(const note of notes.slice(1)){
			const file=await app.vault.create(note.path,'---\\nkey: '+note.key+'\\nsummary: Fixture '+note.key+'\\n---\\nWorkload body.\\n');
			stamps[JSON.stringify([...scope.slice(0,4),note.key])]={path:file.path,ctime:file.stat.ctime};
		}
		await p.saveSettings(s=>({issueKeyToFilePathCache:{...s.issueKeyToFilePathCache,...stamps}}));
		window.__automationLoad={before:[],ticks:0,maxGapMs:0,last:performance.now()};
		for(const note of notes){const f=app.vault.getFileByPath(note.path);window.__automationLoad.before.push([note.path,await app.vault.read(f),f.stat.mtime]);}
		for(let i=0;i<20;i++)await p.automation.store.add(Date.now(),{
			folder:${JSON.stringify(root)}+'/Rule-'+i,enabled:true,cron:'* * * * *',catchUpOnResume:false
		},Intl.DateTimeFormat().resolvedOptions().timeZone);
		window.__automationLoad.timer=setInterval(()=>{const s=window.__automationLoad,n=performance.now();s.maxGapMs=Math.max(s.maxGapMs,n-s.last);s.last=n;s.ticks++},50);
		window.__automationLoadSetupDone=true;
	})().catch(error=>{window.__automationLoadSetupError=String(error)});return null})()`);
	await h.waitFor(`window.__automationLoadSetupDone||window.__automationLoadSetupError`, 120000);
	assert.equal(await h.evaluate(`window.__automationLoadSetupError||null`), null);
	await h.waitFor(
		`${plugin}.settings.jiraAutomation.rules.length===20 &&
		${plugin}.settings.jiraAutomation.rules.every(r=>r.state?.lastResult?.kind==='success')`,
		180000,
	);
	const settings = await h.readSettings();
	assert.equal(settings.jiraAutomation.rules.length, 20);
	for (const rule of settings.jiraAutomation.rules) {
		assert.equal(rule.state.lastResult.counts.current, 50);
		assert.equal(rule.state.lastResult.counts.updated, 0);
		assert.equal(rule.state.lastResult.counts.discovered, 50);
		assert(
			rule.state.lastClaim.claimedAtUtc - rule.state.lastClaim.slotUtc <= 60000,
			'Free queue must claim due work within 60 seconds',
		);
	}
	const rows = (await h.ledger()).slice(offset);
	const reads = rows.filter((r) => r.method === 'GET' && /\/issue\/WORKLOAD-\d+$/.test(r.path));
	assert.equal(reads.length, 1000);
	assert.equal(new Set(reads.map((r) => r.path)).size, 1000);
	assert.equal(rows.filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method.toUpperCase())).length, 0);
	const metrics = await h.evaluate(`(async()=>{
		const s=window.__automationLoad;clearInterval(s.timer);
		for(const [path,bytes,mtime] of s.before){const f=app.vault.getFileByPath(path);if(await app.vault.read(f)!==bytes||f.stat.mtime!==mtime)throw Error('No-op changed '+path)}
		return {ticks:s.ticks,maxHeartbeatGapMs:s.maxGapMs,notes:s.before.length,
			active:app.workspace.getActiveFile()?.path,bases:app.workspace.getLeavesOfType('bases').length,
			notices:document.querySelectorAll('.notice').length};
	})()`);
	assert(metrics.ticks > 0);
	assert(metrics.maxHeartbeatGapMs < 2000, 'Renderer must remain responsive during the workload');
	assert.equal(metrics.bases, 0);
	assert.equal(metrics.active, 'Workload anchor.md');
	assert.equal(metrics.notices, 0);
	await writeFile(
		join(dirname(vaultPath), '004-automation-workload.json'),
		JSON.stringify(
			{
				...metrics,
				issueGets: reads.length,
				rules: settings.jiraAutomation.rules.map((r) => ({
					id: r.id,
					counts: r.state.lastResult.counts,
					startDelayMs: r.state.lastClaim.claimedAtUtc - r.state.lastClaim.slotUtc,
					durationMs: r.state.lastResult.finishedAtUtc - r.state.lastResult.startedAtUtc,
				})),
			},
			null,
			2,
		) + '\n',
	);
	// Stop only these isolated fixture rules; the user's working rules are untouched.
	await h.evaluate(
		`(async()=>{const p=${plugin};for(const r of p.automation.store.read().rules)await p.automation.store.edit(r.id,r.revision,{enabled:false},Date.now(),Intl.DateTimeFormat().resolvedOptions().timeZone);delete window.__automationLoad;return null})()`,
	);
	h.check(
		'1000 exact stamped notes / 20 rules run on real minute ticks with 1000 read-only GETs, unchanged bytes/mtimes and responsive renderer',
		true,
	);
}
