import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath, jiraOrigin }) {
	const plugin = `app.plugins.plugins['jira-sync']`,
		folder = 'JQL folder additions',
		key = 'JQLAUTO-701';
	await h.seedJiraFixture('/jira-b', key);
	await h.evaluate(`(async()=>{
		await ${plugin}.saveSettings(()=>({currentConnectionIndex:0}));
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create('JQL automation anchor.md','Unrelated local work.\\n');
		await app.workspace.openLinkText('JQL automation anchor.md','',false);
		app.setting.open();app.setting.openTabById('jira-sync');return null;
	})()`);
	const show = async () => {
		await h.waitFor(`!!document.querySelector('[data-section="automation"]')`);
		await h.evaluate(`(()=>{const s=document.querySelector('[data-section="automation"]');
			if(s.querySelector('.jira-collapsible-header').getAttribute('aria-expanded')==='false')s.querySelector('.jira-collapsible-header').click();
			s.scrollIntoView({block:'start'});return null})()`);
	};
	const input = async (selector, value) =>
		h.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});
		e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));return null})()`);
	const select = async (selector, value) =>
		h.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});
		e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return null})()`);
	const image = async (name) => {
		await h.evaluate(`new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(null))))`);
		const shot = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(shot.data, 'base64'));
	};
	await show();
	await h.click('[data-action="automation-add"]');
	await input('[data-automation-folder]', folder);
	await h.click('[data-jql-addition-enabled]');
	assert(
		await h.evaluate(
			`Array.from(document.querySelectorAll('[data-jql-addition-enabled],[data-jql-addition-connection],[data-jql-addition-preset],[data-jql-addition-query]')).every(e=>!!e.getAttribute('aria-label'))`,
		),
	);
	await h.evaluate(
		`(()=>{const e=document.querySelector('[data-jql-addition-enabled]');(e.querySelector('input')??e).focus();return null})()`,
	);
	h.check(
		'keyboard input targets the native checkbox, not its focusable label wrapper',
		await h.evaluate(`(()=>{
			const e=document.querySelector('[data-jql-addition-enabled]');
			return document.activeElement===(e.querySelector('input')??e);
		})()`),
	);
	for (const enabled of [false, true]) {
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key: ' ',
				code: 'Space',
				windowsVirtualKeyCode: 32,
				...(type === 'keyDown' ? { text: ' ' } : {}),
			});
		await h.waitFor(
			`document.querySelector('[data-jql-addition-enabled]').classList.contains('is-enabled')===${enabled}`,
		);
	}
	await select('[data-jql-addition-connection]', 'fixture-b');
	await input('[data-jql-addition-query]', 'key = ' + key);
	await select('[data-schedule-mode]', 'cron');
	await input('[data-automation-cron]', '* * * * *');
	await h.click('[data-action="automation-cancel"]');
	assert.equal((await h.readSettings()).jiraAutomation?.rules.length ?? 0, 0);
	await h.click('[data-action="automation-add"]');
	await input('[data-automation-folder]', folder);
	await h.click('[data-jql-addition-enabled]');
	await select('[data-jql-addition-connection]', 'fixture-b');
	await input('[data-jql-addition-query]', 'key = ' + key);
	await select('[data-schedule-mode]', 'cron');
	await input('[data-automation-cron]', '* * * * *');
	await h.click('[data-action="automation-apply"]');
	await h.waitFor(`!document.querySelector('.jira-automation-modal')`);
	const initial = (await h.readSettings()).jiraAutomation.rules[0];
	assert.equal(initial.enabled, false);
	assert.equal(initial.jqlAddition.rows[0].context.connectionId, 'fixture-b');
	h.check('folder JQL is Apply-only, Cancel discards it and new opted-in rules still start disabled', true);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(`!!${plugin}.settings.jiraAutomation?.rules[0]?.jqlAddition`);
	await h.evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');return null})()`);
	await show();
	await h.click('[data-action="automation-edit"]');
	await h.waitFor(`!!document.querySelector('[data-jql-addition-query]')`);
	assert.equal(await h.evaluate(`document.querySelector('[data-jql-addition-query]').value`), 'key = ' + key);
	for (const [locale, theme, width] of [process.env.E2E_LOCALE ?? 'en'].flatMap((locale) =>
		['dark', 'light'].flatMap((theme) => [1440, 520].map((width) => [locale, theme, width])),
	)) {
		await h.click('[data-action="automation-cancel"]');
		await h.evaluate(`(()=>{localStorage.setItem('language',${JSON.stringify(locale)});
			document.body.classList.toggle('theme-dark',${theme === 'dark'});document.body.classList.toggle('theme-light',${theme === 'light'});
			app.setting.close();app.setting.open();app.setting.openTabById('jira-sync');return null})()`);
		await h.client.send('Emulation.setDeviceMetricsOverride', {
			width,
			height: 1000,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await show();
		await h.click('[data-action="automation-edit"]');
		await h.waitFor(`!!document.querySelector('[data-jql-addition-query]')`);
		await h.click('[data-jql-addition-query]');
		await image(`006-folder-jql-${locale}-${theme}-${width}`);
		await h.evaluate(
			`(()=>{document.querySelector('[data-schedule-mode]').scrollIntoView({block:'center'});return null})()`,
		);
		await image(`006-folder-schedule-${locale}-${theme}-${width}`);
	}
	await h.click('[data-action="automation-cancel"]');
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	const offset = (await h.ledger()).length;
	await h.click('[data-automation-enabled]');
	await h.waitFor(`${plugin}.settings.jiraAutomation.rules[0].state?.lastResult?.counts.created===1`, 100000);
	const first = (await h.readSettings()).jiraAutomation.rules[0].state.lastResult;
	assert.equal(first.kind, 'success');
	const files = await h.evaluate(
		`app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(${JSON.stringify(folder + '/')})).map(f=>f.path)`,
	);
	assert.equal(files.length, 1);
	const bytes = await h.readVault(files[0]);
	assert(bytes.includes(key));
	assert.equal(await h.evaluate(`app.workspace.getActiveFile()?.path`), 'JQL automation anchor.md');
	assert.equal(await h.evaluate(`app.workspace.getLeavesOfType('bases').length`), 0);
	assert.equal(await h.evaluate(`document.querySelectorAll('.notice').length`), 0);
	assert.equal((await h.readSettings()).currentConnectionIndex, 0);
	await h.waitFor(`document.querySelector('.jira-automation-result-counts')?.textContent.includes('1')`);
	await h.evaluate(
		`(()=>{document.querySelector('.jira-automation-result-counts').scrollIntoView({block:'center'});return null})()`,
	);
	await image(`006-folder-jql-created-${process.env.E2E_LOCALE ?? 'en'}-light`);
	h.check(
		'real minute-boundary JQL on an inactive account creates one stamped note without a board, focus change or Jira mutation',
		true,
	);
	await h.waitFor(
		`${plugin}.settings.jiraAutomation.rules[0].state?.lastResult?.runId!==${JSON.stringify(first.runId)}`,
		100000,
	);
	const second = (await h.readSettings()).jiraAutomation.rules[0].state.lastResult;
	assert.equal(second.kind, 'success');
	assert.equal(second.counts.created, 0);
	assert.equal(await h.readVault(files[0]), bytes);
	const requests = (await h.ledger()).slice(offset);
	assert(requests.some((r) => r.path.includes('/search')));
	assert.equal(
		requests.filter(
			(r) =>
				['PUT', 'DELETE', 'PATCH'].includes(r.method.toUpperCase()) ||
				(r.method.toUpperCase() === 'POST' && !/\/search(?:\/jql|\/approximate-count)?(?:\?|$)/.test(r.path)),
		).length,
		0,
	);
	h.check('the next real scheduled run is duplicate-free, preserves note bytes and completes truthfully', true);
	const fault = await fetch(jiraOrigin + '/__control', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ action: 'fault', contextPath: '/jira-b', kind: 'rate-limit-search' }),
	});
	assert.equal(fault.status, 200);
	await h.waitFor(
		`${plugin}.settings.jiraAutomation.rules[0].state?.lastResult?.runId!==${JSON.stringify(second.runId)}`,
		100000,
	);
	const failed = (await h.readSettings()).jiraAutomation.rules[0];
	assert.equal(failed.state.lastResult.kind, 'partial');
	assert.equal(failed.state.lastFullSuccessAt, second.finishedAtUtc);
	assert(failed.state.lastResult.problems.some((p) => p.reason === 'jql-search-http-failed'));
	assert(
		(await h.readSettings()).jiraAutomation.accountCooldowns.some(
			(c) => c.connectionId === 'fixture-b' && c.notBeforeUtc > Date.now(),
		),
	);
	assert.equal(await h.readVault(files[0]), bytes);
	await h.click('[data-automation-enabled]');
	await h.restart();
	assert(
		(await h.readSettings()).jiraAutomation.accountCooldowns.some(
			(c) => c.connectionId === 'fixture-b' && c.notBeforeUtc > Date.now(),
		),
	);
	h.check(
		'real search 429 preserves prior full success, records a partial attempt and persists account cooldown through restart',
		true,
	);
}
