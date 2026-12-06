import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function run(h, { vaultPath }) {
	if (process.env.E2E_AUTOMATION_DST) return dstCalendar(h, { vaultPath });
	const plugin = `app.plugins.plugins['jira-sync']`,
		folder = 'Schedule review';
	// Explicit comma matrices share a profile; retire the preceding suite's rules
	// through their real lifecycle before capturing this journey's empty baseline.
	await h.evaluate(`(async()=>{const store=${plugin}.automation.store;
		for(const rule of store.read().rules)await store.remove(rule.id,rule.revision);return null})()`);
	await h.evaluate(`(async()=>{localStorage.setItem('language','en');await app.vault.createFolder(${JSON.stringify(folder)});
		app.setting.open();app.setting.openTabById('jira-sync');await ${plugin}.saveSettings();return null})()`);
	const shot = async (name) => {
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))`);
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	const change = async (selector, value, event = 'input') =>
		h.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return null})()`);
	const keys = async (key, code) => {
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key,
				code: key === ' ' ? 'Space' : key,
				windowsVirtualKeyCode: code,
			});
	};
	const openSection = async () => {
		await h.waitFor(`!!document.querySelector('[data-section="automation"]')`);
		await h.evaluate(`(()=>{const s=document.querySelector('[data-section="automation"]');const header=s.querySelector('.jira-collapsible-header');
			if(header.getAttribute('aria-expanded')==='false')header.click();s.scrollIntoView({block:'start'});return null})()`);
	};
	const openNew = async () => {
		await h.click('[data-action="automation-add"]');
		await h.waitFor(`!!document.querySelector('.jira-automation-modal [data-automation-folder]')`);
		assert.equal(
			await h.evaluate(`(()=>{const list=document.querySelector('.jira-automation-modal .jira-kanban-inspector-list'),s=getComputedStyle(list);
			return parseFloat(s.paddingTop)>=12 && parseFloat(s.paddingBottom)>=12})()`),
			true,
		);
	};
	const cancel = async () => {
		await h.click('[data-action="automation-cancel"]');
		await h.waitFor(`!document.querySelector('.jira-automation-modal')`);
	};
	const chooseFolder = async (keyboard = false) => {
		await h.click('[data-automation-folder]');
		await change('[data-automation-folder]', 'Schedule');
		await h.waitFor(
			`[...document.querySelectorAll('.suggestion-item')].some(item=>item.textContent.includes(${JSON.stringify(folder)}))`,
		);
		await shot('004-schedule-folder-suggest');
		if (keyboard) {
			await keys('ArrowDown', 40);
			await keys('Enter', 13);
		} else {
			await h.evaluate(
				`(()=>{const item=[...document.querySelectorAll('.suggestion-item')].find(item=>item.textContent.trim()===${JSON.stringify(folder)});item.dataset.scheduleFolderChoice='';return null})()`,
			);
			await h.click('[data-schedule-folder-choice]');
		}
		await h.waitFor(`document.querySelector('[data-automation-folder]').value===${JSON.stringify(folder)}`);
	};
	await openSection();
	assert.equal(
		await h.evaluate(
			`document.querySelectorAll('.jira-sync-settings > .jira-collapsible-section .jira-settings-section-description').length`,
		),
		8,
	);
	const before = JSON.stringify((await h.readSettings()).jiraAutomation),
		offset = (await h.ledger()).length;
	await openNew();
	await chooseFolder(true);
	assert.equal(JSON.stringify((await h.readSettings()).jiraAutomation), before);
	await cancel();
	assert.equal(JSON.stringify((await h.readSettings()).jiraAutomation), before);
	h.check(
		'all major sections share noticeable descriptions; keyboard folder suggestion and Cancel do not persist a placeholder or call Jira',
		true,
	);
	await openNew();
	await chooseFolder(false);
	const families = [
		['minutes', '15', '*/15 * * * *'],
		['hours', '2', '10 */2 * * *'],
		['days', '2', '0 9 1-31/2 * *'],
		['weeks', '', '0 9 * * 1,3,5'],
		['months', '2', '0 9 15 */2 *'],
	];
	for (const [unit, step, expected] of families) {
		await change('[data-schedule-unit]', unit, 'change');
		if (step) await change('[data-schedule-field="step"]', step);
		if (unit === 'hours') await change('[data-schedule-field="minute"]', '10');
		if (['days', 'weeks', 'months'].includes(unit)) await change('[data-schedule-time]', '09:00');
		if (unit === 'weeks') {
			await h.click('[data-schedule-weekday="3"]');
			await h.click('[data-schedule-weekday="5"]');
		}
		if (unit === 'months') await change('[data-schedule-field="day"]', '15');
		const dates = await h.evaluate(
			`[...document.querySelectorAll('.jira-automation-modal time')].map(el=>el.dateTime)`,
		);
		assert.equal(dates.length, 3);
		await shot('004-schedule-family-' + unit);
		await change('[data-schedule-mode]', 'cron', 'change');
		assert.equal(await h.evaluate(`document.querySelector('[data-automation-cron]').value`), expected);
		await change('[data-schedule-mode]', 'simple', 'change');
		assert.deepEqual(
			await h.evaluate(`[...document.querySelectorAll('.jira-automation-modal time')].map(el=>el.dateTime)`),
			dates,
		);
	}
	h.check(
		'all five ordinary schedule families roundtrip through real cron controls with the same three vertical accepted dates',
		true,
	);
	await change('[data-schedule-mode]', 'cron', 'change');
	await change('[data-automation-cron]', '0 9 31 * *');
	assert.equal(await h.evaluate(`document.querySelector('[data-action="automation-apply"]').disabled`), false);
	assert.deepEqual(
		await h.evaluate(
			`[...document.querySelectorAll('.jira-automation-modal time')].map(el=>new Date(el.dateTime).getDate())`,
		),
		[31, 31, 31],
	);
	await shot('004-schedule-month-day-31');
	for (const timezoneId of ['America/New_York', 'Europe/Berlin']) {
		await h.client.send('Emulation.setTimezoneOverride', { timezoneId });
		await h.waitFor(
			`document.querySelector('.jira-automation-modal .jira-automation-preview').textContent.includes(${JSON.stringify(timezoneId)})`,
		);
		assert.deepEqual(
			await h.evaluate(
				`[...document.querySelectorAll('.jira-automation-modal time')].map(el=>new Date(el.dateTime).getHours())`,
			),
			[9, 9, 9],
		);
		await shot('004-schedule-zone-' + timezoneId.replace('/', '-'));
	}
	await h.client.send('Emulation.setTimezoneOverride', { timezoneId: '' });
	h.check(
		'day 31 skips nonexistent month days; native device zone changes update the production preview without changing saved rules',
		true,
	);
	await change('[data-automation-cron]', '0 9 15 * MON');
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-automation-modal .jira-automation-preview').textContent.includes('OR weekday')`,
		),
		true,
	);
	await change('[data-schedule-mode]', 'simple', 'change');
	await shot('004-schedule-complex-replacement');
	await h.click('[data-action="schedule-keep-cron"]');
	assert.equal(await h.evaluate(`document.querySelector('[data-automation-cron]').value`), '0 9 15 * MON');
	await change('[data-schedule-mode]', 'simple', 'change');
	await h.click('[data-action="schedule-replace"]');
	await change('[data-schedule-mode]', 'cron', 'change');
	assert.equal(await h.evaluate(`document.querySelector('[data-automation-cron]').value`), '0 9 * * *');
	await change('[data-automation-cron]', '0 9 31 FEB *');
	assert.equal(await h.evaluate(`document.querySelector('[data-action="automation-apply"]').disabled`), true);
	await shot('004-schedule-invalid');
	assert.equal(JSON.stringify((await h.readSettings()).jiraAutomation), before);
	await cancel();
	h.check(
		'complex cron needs explicit replacement; impossible draft is invalid and cancellation preserves the actual saved store',
		true,
	);

	await openNew();
	await chooseFolder(false);
	await change('[data-schedule-unit]', 'minutes', 'change');
	await change('[data-schedule-field="step"]', '15');
	await h.click('[data-action="automation-apply"]');
	await h.waitFor(
		`!document.querySelector('.jira-automation-modal') && ${plugin}.settings.jiraAutomation?.rules.length===1`,
	);
	const rule = (await h.readSettings()).jiraAutomation.rules[0];
	assert.equal(
		await h.evaluate(`(()=>{const s=getComputedStyle(document.querySelector('.jira-automation-rule-heading'));
		return parseFloat(s.paddingTop)>=12 && s.paddingTop===s.paddingBottom})()`),
		true,
	);
	assert.equal(rule.folder, folder);
	assert.equal(rule.cron, '*/15 * * * *');
	assert.equal(rule.enabled, false);
	assert.equal(
		await h.evaluate(`document.querySelectorAll('.jira-automation-settings input:not([type="checkbox"])').length`),
		0,
	);
	assert.equal(await h.evaluate(`document.querySelectorAll('[data-action="automation-save"]').length`), 0);
	assert.equal(
		await h.evaluate(`document.querySelectorAll('.jira-automation-rule .jira-automation-preview ol > li').length`),
		3,
	);
	await h.click('[data-action="automation-edit"]');
	await change('[data-schedule-field="step"]', '2');
	await cancel();
	assert.equal((await h.readSettings()).jiraAutomation.rules[0].cron, '*/15 * * * *');
	assert.equal((await h.ledger()).length, offset);
	h.check(
		'Apply creates one configured disabled rule; list has icon actions and saved history, and edit Cancel never changes the active schedule',
		true,
	);

	for (const locale of ['en', 'ru'])
		for (const theme of ['dark', 'light'])
			for (const width of [1440, 520]) {
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height: 1000,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await h.evaluate(`(()=>{localStorage.setItem('language',${JSON.stringify(locale)});document.body.classList.toggle('theme-dark',${theme === 'dark'});
			document.body.classList.toggle('theme-light',${theme === 'light'});app.setting.close();app.setting.open();app.setting.openTabById('jira-sync');
			for(const section of document.querySelectorAll('.jira-sync-settings > .jira-collapsible-section')) {
				const header=section.querySelector('.jira-collapsible-header');if(header.getAttribute('aria-expanded')==='true')header.click();
			}app.setting.activeTab.containerEl.scrollIntoView({block:'start'});return null})()`);
				await shot(`004-sections-${locale}-${theme}-${width}`);
				await openSection();
				await shot(`004-schedule-list-${locale}-${theme}-${width}`);
				await h.click('[data-action="automation-edit"]');
				await change('[data-schedule-unit]', 'weeks', 'change');
				await h.click('[data-schedule-weekday="3"]');
				await h.evaluate(
					`(()=>{const toggle=document.querySelector('[data-schedule-weekday="3"]');(toggle.tabIndex>=0?toggle:toggle.querySelector('input')).focus();return null})()`,
				);
				await keys(' ', 32);
				assert.equal(
					await h.evaluate(
						`document.querySelector('[data-schedule-weekday="3"]').classList.contains('is-enabled')`,
					),
					false,
					await h.evaluate(`document.querySelector('[data-schedule-weekday="3"]').outerHTML`),
				);
				await shot(`004-schedule-keyboard-${locale}-${theme}-${width}`);
				await h.evaluate(
					`(()=>{const list=document.querySelector('.jira-automation-modal .jira-kanban-inspector-list');list.scrollTop=list.scrollHeight;return null})()`,
				);
				await shot(`004-schedule-bottom-${locale}-${theme}-${width}`);
				await h.evaluate(
					`(()=>{document.querySelector('.jira-automation-modal .jira-kanban-inspector-list').scrollTop=0;return null})()`,
				);
				await shot(`004-schedule-modal-${locale}-${theme}-${width}`);
				await cancel();
			}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await h.evaluate(`localStorage.setItem('language','en')`);
	await h.click('[data-action="automation-remove"]');
	await h.waitFor(
		`[...document.querySelectorAll('.modal')].some(el=>el.textContent.includes('Remove the refresh rule'))`,
	);
	const confirmButton = async (label, marker) => {
		await h.waitFor(
			`[...document.querySelectorAll('.modal')].some(el=>el.textContent.includes('Remove the refresh rule') && [...el.querySelectorAll('button')].some(button=>button.textContent===${JSON.stringify(label)}))`,
		);
		await h.evaluate(`(()=>{const modal=[...document.querySelectorAll('.modal')].find(el=>el.textContent.includes('Remove the refresh rule'));
			[...modal.querySelectorAll('button')].find(button=>button.textContent===${JSON.stringify(label)}).dataset.${marker}='true';return null})()`);
		await h.click(`[data-${marker}]`);
	};
	await confirmButton('Cancel', 'canceldelete');
	await h.waitFor(`!document.querySelector('[data-canceldelete]')`);
	assert.equal((await h.readSettings()).jiraAutomation.rules.length, 1);
	await h.click('[data-action="automation-remove"]');
	await confirmButton('Remove rule', 'confirmdelete');
	await h.waitFor(`${plugin}.settings.jiraAutomation.rules.length===0`);
	assert.equal((await h.ledger()).length, offset);
	await h.evaluate(`app.setting.close()`);
	h.check(
		'localized native delete confirmation can cancel or remove only the rule, and all normal/narrow EN/RU theme views retain the same saved data',
		true,
	);
}

async function dstCalendar(h, { vaultPath }) {
	const cases = {
		'berlin-gap': {
			zone: 'Europe/Berlin',
			from: '2027-03-28T00:59:00Z',
			cron: '30 2 * * *',
			next: ['2027-03-29T00:30:00.000Z', '2027-03-30T00:30:00.000Z', '2027-03-31T00:30:00.000Z'],
			fold: false,
		},
		'ny-gap': {
			zone: 'America/New_York',
			from: '2027-03-14T06:59:00Z',
			cron: '30 2 * * *',
			next: ['2027-03-15T06:30:00.000Z', '2027-03-16T06:30:00.000Z', '2027-03-17T06:30:00.000Z'],
			fold: false,
		},
		'berlin-fold': {
			zone: 'Europe/Berlin',
			from: '2027-10-31T00:29:00Z',
			cron: '*/15 * * * *',
			next: ['2027-10-31T00:30:00.000Z', '2027-10-31T00:45:00.000Z', '2027-10-31T02:00:00.000Z'],
			fold: true,
		},
		'ny-fold': {
			zone: 'America/New_York',
			from: '2027-11-07T05:29:00Z',
			cron: '*/15 * * * *',
			next: ['2027-11-07T05:30:00.000Z', '2027-11-07T05:45:00.000Z', '2027-11-07T07:00:00.000Z'],
			fold: true,
		},
	};
	const name = process.env.E2E_AUTOMATION_DST,
		fixture = cases[name];
	assert(fixture, 'Unknown isolated DST fixture');
	const plugin = `app.plugins.plugins['jira-sync']`,
		folder = 'DST calendar',
		key = 'DST-901';
	await h.seedJiraFixture('/jira-a', key);
	await h.client.send('Emulation.setTimezoneOverride', { timezoneId: fixture.zone });
	await h.client.send('Emulation.setVirtualTimePolicy', {
		policy: 'pause',
		initialVirtualTime: Date.parse(fixture.from) / 1000,
	});
	assert.equal(
		await h.evaluate('Date.now()'),
		Date.parse(fixture.from),
		'Only the isolated renderer uses the fixture clock',
	);
	await h.evaluate(`(async()=>{
		const p=${plugin};
		for(const r of p.automation.store.read().rules)await p.automation.store.remove(r.id,r.revision);
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(folder + '/Remote.md')},'---\\nkey: ${key}\\nsummary: Fixture ${key}\\n---\\nPreserve body.\\n');
		await p.saveSettings(s=>({currentConnectionIndex:s.connections.findIndex(c=>c.connectionId==='fixture-a')}));
		await p.setFilePathForIssueKey('${key}',${JSON.stringify(folder + '/Remote.md')});
		await Promise.all(app.workspace.getLeavesOfType('bases').map(l=>l.detach()));
		app.setting.open();app.setting.openTabById('jira-sync');
		const header=document.querySelector('[data-section="automation"] > .jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();
		document.querySelector('[data-action="automation-add"]').click();return null;
	})()`);
	await h.waitFor(`!!document.querySelector('[data-automation-folder]')`);
	await h.evaluate(`(()=>{
		const folder=document.querySelector('[data-automation-folder]');folder.value=${JSON.stringify(folder)};
		folder.dispatchEvent(new Event('input',{bubbles:true}));
		const mode=document.querySelector('[data-schedule-mode]');mode.value='cron';mode.dispatchEvent(new Event('change',{bubbles:true}));
		const cron=document.querySelector('[data-automation-cron]');cron.value=${JSON.stringify(fixture.cron)};cron.dispatchEvent(new Event('input',{bubbles:true}));return null;
	})()`);
	const dates = () => h.evaluate(`[...document.querySelectorAll('.jira-automation-modal time')].map(t=>t.dateTime)`);
	assert.deepEqual(await dates(), fixture.next);
	const withRendererTasks = async (operation) => {
		let settled = false,
			value,
			failure;
		operation.then(
			(result) => {
				value = result;
				settled = true;
			},
			(error) => {
				failure = error;
				settled = true;
			},
		);
		const deadline = Date.now() + 15000;
		while (!settled) {
			assert(Date.now() < deadline, 'Native operation did not settle with renderer tasks advancing');
			await h.client.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: 50 });
			await new Promise((resolve) => setTimeout(resolve, 25));
		}
		if (failure) throw failure;
		return value;
	};
	const image = async (suffix) => {
		if (suffix === 'rebased')
			await h.evaluate(
				`(()=>{document.querySelector('[data-automation-rule]').scrollIntoView({block:'center'});return null})()`,
			);
		const shot = await withRendererTasks(h.client.send('Page.captureScreenshot', { format: 'png' }));
		await writeFile(join(dirname(vaultPath), `004-dst-${name}-${suffix}.png`), Buffer.from(shot.data, 'base64'));
	};
	await image('preview');
	await h.evaluate(`(()=>{document.querySelector('[data-action="automation-apply"]').click();return null})()`);
	await h.waitFor(
		`${plugin}.settings.jiraAutomation.rules.length===1 && !document.querySelector('.jira-automation-modal')`,
	);
	const before = await h.readVault(folder + '/Remote.md');
	const mtime = await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(folder + '/Remote.md')}).stat.mtime`);
	await h.evaluate(`(()=>{document.querySelector('[data-automation-enabled]').click();return null})()`);
	await h.waitFor(`${plugin}.settings.jiraAutomation.rules[0].enabled`);
	assert.equal((await h.readSettings()).jiraAutomation.rules[0].state.nextSlot.atUtc, Date.parse(fixture.next[0]));
	h.check(`${name}: native preview and persisted runtime cursor agree on the exact next three accepted dates`, true);
	const offset = (await h.ledger()).length;
	const advance = async (ms) => {
		const before = await h.evaluate('Date.now()');
		await h.client.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: ms });
		await h.waitFor(`Date.now()>=${before + ms}`, 30000);
		// Older Electron delivers requestUrl IPC completions via renderer tasks.
		// Keep those tasks moving without replacing the real transport or runner.
		await withRendererTasks(
			h.evaluate(
				`(async()=>{await ${plugin}.automation.scheduler.evaluate();await ${plugin}.automation.scheduler.idle();return null})()`,
			),
		);
	};
	await advance(fixture.fold ? 60000 : 120000);
	if (fixture.fold) await h.waitFor(`${plugin}.settings.jiraAutomation.rules[0].state.lastResult?.kind==='success'`);
	const first = (await h.readSettings()).jiraAutomation.rules[0];
	if (fixture.fold) {
		assert.equal(first.state.lastClaim.slotUtc, Date.parse(fixture.next[0]));
		await advance(15 * 60000);
		const second = (await h.readSettings()).jiraAutomation.rules[0];
		assert.equal(second.state.lastClaim.slotUtc, Date.parse(fixture.next[1]));
		await advance(45 * 60000);
		assert.equal(
			(await h.readSettings()).jiraAutomation.rules[0].state.lastResult.runId,
			second.state.lastResult.runId,
		);
		await advance(30 * 60000);
		assert.equal(
			(await h.readSettings()).jiraAutomation.rules[0].state.lastClaim.slotUtc,
			Date.parse(fixture.next[2]),
		);
	}
	const reads = (await h.ledger()).slice(offset);
	assert.equal(
		reads.filter((r) => r.method === 'GET' && r.path.endsWith('/issue/' + key)).length,
		fixture.fold ? 3 : 0,
	);
	assert.equal(reads.filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method.toUpperCase())).length, 0);
	assert.equal(await h.readVault(folder + '/Remote.md'), before);
	assert.equal(
		await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(folder + '/Remote.md')}).stat.mtime`),
		mtime,
	);
	h.check(
		`${name}: actual runtime ${fixture.fold ? 'claims the first occurrence once and never repeats the second' : 'skips the nonexistent civil time without GET or shifted execution'}`,
		true,
	);
	const beforeZone = (await h.readSettings()).jiraAutomation.rules[0];
	await h.client.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
	await h.evaluate(
		`(async()=>{await ${plugin}.automation.scheduler.evaluate();await ${plugin}.automation.scheduler.idle();return null})()`,
	);
	await advance(1000);
	const rebased = (await h.readSettings()).jiraAutomation.rules[0];
	assert.equal(rebased.state.timezone, 'UTC');
	assert.equal(
		await h.evaluate(
			`document.querySelector('.jira-automation-rule .jira-automation-preview').textContent.includes('UTC')`,
		),
		true,
	);
	assert.equal(
		await h.evaluate(`document.querySelector('.jira-automation-rule .jira-automation-preview time').dateTime`),
		new Date(rebased.state.nextSlot.atUtc).toISOString(),
	);
	assert(rebased.state.nextSlot.atUtc > (await h.evaluate('Date.now()')));
	assert.deepEqual(rebased.state.lastResult, beforeZone.state.lastResult);
	assert.equal((await h.ledger()).length, offset + reads.length);
	await image('rebased');
	await writeFile(
		join(dirname(vaultPath), '004-dst-calendar.json'),
		JSON.stringify(
			{
				fixture: name,
				clock: 'CDP renderer virtual time; no OS/Date/evaluator replacement',
				zone: fixture.zone,
				expectedPreview: fixture.next,
				first: first.state,
				rebased: rebased.state,
				issueGets: fixture.fold ? 3 : 0,
			},
			null,
			2,
		) + '\n',
	);
	h.check(`${name}: changing device zone rebases future work without catch-up, replay or changed history`, true);
}
