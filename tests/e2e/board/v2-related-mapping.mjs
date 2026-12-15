import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { runRelatedAuthoring } from './related-authoring-scenario.mjs';
import { runRelatedRefresh, runRelatedCreation } from './related-refresh-scenario.mjs';

export async function run(h, { vaultPath, jiraOrigin }) {
	const plugin = "app.plugins.plugins['jira-sync']";
	const locale = process.env.E2E_LOCALE ?? 'en';
	const root = dirname(vaultPath),
		key = 'ENG-101',
		sourceKey = 'ANA-201';
	const url = 'https://specs.example.invalid/complete/specification?rev=1#details';
	const fallback = 'https://specs.example.invalid/fallback?full=yes#section';
	const ambiguousText = locale === 'ru' ? 'Настроено несколько источников' : 'More than one source is configured';
	const expression = String.raw`(issue, api_version, data_source, related) => {
	const url = related.one()?.fields.customfield_12345;
	if (url !== null && url !== undefined && url !== '') return url;
	const raw = issue.fields.description;
	const text = typeof raw === 'string' ? raw : ((raw ? adfToMarkdown(raw) : '') ?? '');
	return text.match(/https?:\/\/[^\s]+/)?.[0] ?? '';
};`;
	for (const language of ['en', 'ru']) {
		const guide = await readFile(new URL(`../../../docs/how_to_${language}.md`, import.meta.url), 'utf8');
		assert.ok(guide.includes(expression), `Exact tested example in ${language} guide`);
	}
	const path = 'Related imports/ENG-101.md';
	const change = (selector, value, event = 'input') =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};
		el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return null})()`);
	const click = (selector) =>
		h.evaluate(`(()=>{document.querySelector(${JSON.stringify(selector)}).click();return null})()`);
	const press = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers });
	};
	const source = async (text, selector = 'expression') => {
		await h.click(`[data-mapping="${selector}"] .cm-content`);
		await press('a', 'KeyA', 65, 2);
		await h.client.send('Input.insertText', { text });
	};
	const shot = async (name) => {
		await h.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(null))))');
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `related-${locale}-${name}.png`), Buffer.from(data, 'base64'));
	};
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(locale)});null`);
	await h.reload(`typeof app!=='undefined' && app.workspace.layoutReady && Boolean(${plugin})`);
	for (const k of [key, sourceKey]) await h.seedJiraFixture('/jira-a', k);
	await h.patchJiraFixture('/jira-a', key, {
		updated: '2026-01-02T03:04:05Z',
		summary: 'Main issue with a related source',
		description: {
			type: 'doc',
			version: 1,
			content: [{ type: 'paragraph', content: [{ type: 'text', text: fallback }] }],
		},
		issuelinks: [{ id: 'link-1', type: { id: '100', name: 'Relates' }, outwardIssue: { key: sourceKey } }],
	});
	await h.patchJiraFixture('/jira-a', sourceKey, {
		customfield_12345: url,
		issuelinks: [],
		issuetype: { id: '3', name: 'Task' },
	});
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await app.vault.create('related-template.md','---\\nkey: ""\\nsummary: ""\\nstatus: ""\\nspec_url: ""\\n---\\n\`jira-sync-line-spec_url\`\\nPersonal text must survive.\\n');
		await p.saveSettings(()=>({currentConnectionIndex:0,
			global:{...p.settings.global,issuesFolder:'Related imports',templatePath:'related-template.md'},
			fetchIssue:{...p.settings.fetchIssue,fields:['*all'],filenameTemplate:'{key}'}}));
		app.setting.open();app.setting.openTabById('jira-sync');
		const b=document.querySelector('[data-mapping="open"]');
		const header=b.closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();
		b.click();return null;
	})()`);
	await h.waitFor(`document.querySelector('[data-mapping="field-name"]')`);
	await source('');
	await h.waitFor(`document.querySelector('[data-mapping="expression"] .cm-placeholder')`);
	h.check(
		'From Jira placeholder exposes the fourth related argument',
		await h.evaluate(
			`document.querySelector('[data-mapping="expression"] .cm-placeholder').textContent.includes('data_source, related')`,
		),
	);
	await shot('from-placeholder');
	await change('[data-mapping="field-name"]', 'spec_url');
	await change('[data-mapping="jira-field-tag"]', 'customfield_12345');
	await change('[data-mapping="issue-key"]', key);
	await h.waitFor(
		`document.querySelector('[data-mapping="result"]')?.dataset.status==='success' || document.querySelector('[data-mapping="result"]')?.dataset.status==='unavailable'`,
		15000,
	);
	await h.evaluate(`document.querySelector('[data-mapping="related-details"]').open=true;null`);
	const ledgerBefore = (await h.ledger()).filter((r) => r.issueKey === sourceKey).length;
	await click('[data-mapping="related-enabled"]');
	await source(expression);
	await source('null', 'to-expression');
	h.check(
		'a single source hides alias controls and shows unnamed access examples',
		await h.evaluate(`!document.querySelector('[data-mapping="related-alias"]') &&
			document.querySelector('[data-mapping="related-one-help"]').textContent.includes('related.one()?.fields.summary') &&
			document.querySelector('[data-mapping="related-all-help"]').textContent.includes('related.all()') &&
			document.querySelector('[data-mapping="expression"] .cm-content').textContent.includes('related.one()')`),
	);
	const supported = await h.evaluate(
		`document.querySelector('[data-mapping="result"]').dataset.status!=='unavailable'`,
	);
	h.check(
		'configuring and typing expressions does not fetch sources implicitly',
		(await h.ledger()).filter((r) => r.issueKey === sourceKey).length === ledgerBefore,
	);
	await change('[data-mapping="issue-mode"]', 'json', 'change');
	await change(
		'[data-mapping="issue-json"]',
		JSON.stringify({ key, fields: { description: { type: 'doc', version: 1, content: [] } } }),
	);
	await change(
		'[data-mapping="related-json"]',
		JSON.stringify({
			schemaVersion: 1,
			policyRevision: 'related-read-v1',
			sources: {
				source: {
					state: 'ready',
					issues: [{ key: sourceKey, fields: { issuetype: { name: 'Task' }, customfield_12345: url } }],
					relationsByKey: {},
				},
			},
		}),
	);
	if (supported) {
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
			document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(url)})`,
			15000,
		);
		await shot('manual-json');
		h.check(
			'manual main/related JSON previews offline without persisting or fetching',
			(await h.ledger()).filter((r) => r.issueKey === sourceKey).length === ledgerBefore &&
				!(await h.readSettings()).fieldMapping.fieldMappingsStrings.spec_url,
		);
		const manualSnapshot = await h.evaluate(
			`JSON.parse(document.querySelector('[data-mapping="related-json"]').value)`,
		);
		await click('[data-mapping="related-add"]');
		await change('[data-related-index="1"] [data-mapping="related-alias"]', 'second');
		await change(
			'[data-mapping="related-json"]',
			JSON.stringify({
				...manualSnapshot,
				sources: { ...manualSnapshot.sources, second: { state: 'ready', issues: [], relationsByKey: {} } },
			}),
		);
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='related-error' &&
				document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(ambiguousText)})`,
			15000,
		);
		await shot('ambiguous-source');
		h.check('unnamed one rejects multiple sources rather than picking a first', true);
		await source('try { related.all(); } catch {} return "not allowed";');
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='related-error' &&
				document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(ambiguousText)})`,
			15000,
		);
		h.check('caught unnamed all ambiguity stays a typed related failure in the guest', true);
		await change('[data-mapping="related-json"]', JSON.stringify(manualSnapshot));
		await click('[data-related-index="1"] [data-mapping="related-remove"]');
		const descriptionUrl = 'https://confluence.example.invalid/pages/42?rev=1#details';
		await change(
			'[data-mapping="issue-json"]',
			JSON.stringify({
				key,
				fields: {
					description: {
						type: 'doc',
						version: 1,
						content: [{ type: 'paragraph', content: [{ type: 'text', text: descriptionUrl }] }],
					},
				},
			}),
		);
		await source(
			'(issue) => { const description = issue?.fields?.description || ""; return description.match(/https?:\\/\\/[^\\s]+/)?.[0] ?? ""; }',
		);
		await h.waitFor(`document.querySelector('[data-mapping="result"]').dataset.status==='expression-error'`, 15000);
		h.check('calling match on an ADF description reports an expression error', true);
		await source(
			'(issue) => { const raw = issue?.fields?.description; const description = typeof raw === "string" ? raw : (raw ? adfToMarkdown(raw) : "") ?? ""; return description.match(/https?:\\/\\/[^\\s]+/)?.[0] ?? ""; }',
		);
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
				document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(descriptionUrl)})`,
			15000,
		);
		h.check('converting ADF before match preserves the complete description URL', true);
		await change('[data-mapping="issue-json"]', JSON.stringify({ key, fields: { description: descriptionUrl } }));
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
				document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(descriptionUrl)})`,
			15000,
		);
		h.check('the same description expression also handles a plain string', true);
		await source(expression);
	}
	await change('[data-mapping="issue-mode"]', 'jira', 'change');
	await h.waitFor(`!document.querySelector('[data-mapping="related-fetch"]').disabled`, 15000);
	await click('[data-mapping="related-fetch"]');
	await h.waitFor(`!document.querySelector('[data-mapping="related-fetch"]').disabled`, 15000);
	if (supported) {
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
			document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(url)})`,
			15000,
		);
		h.check(
			'real guest preview preserves the complete source URL and source trace',
			await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent.includes('ANA-201')`),
		);
		for (const [label, text, expected] of [
			['named compatibility', 'related.one("source")?.fields.customfield_12345', url],
			['unnamed predicate', 'related.one(item => item.key === "ANA-201")?.fields.customfield_12345', url],
			['unnamed collection', 'related.all().map(item => item.key)', sourceKey],
		]) {
			await source(text);
			await h.waitFor(
				`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
				document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(expected)})`,
				15000,
			);
			h.check(`real guest supports ${label}`, true);
		}
		await source('related.one("absent")');
		await h.waitFor(`document.querySelector('[data-mapping="result"]').dataset.status==='related-error'`, 15000);
		await shot('unknown-alias');
		await source(expression);
		await h.waitFor(`document.querySelector('[data-mapping="result"]').dataset.status==='success'`, 15000);
	} else {
		h.check(
			'unsupported tuple retains both editable directions, unavailable explanation and enabled Save',
			await h.evaluate(`document.querySelectorAll('.cm-content[contenteditable="true"]').length>=2 &&
				!document.querySelector('[data-mapping="save"]').disabled &&
				document.querySelector('[data-mapping="result-source"]').textContent.length>20`),
		);
	}
	for (const theme of ['light', 'dark']) {
		await h.evaluate(`app.changeTheme(${JSON.stringify(theme === 'dark' ? 'obsidian' : 'moonstone')});null`);
		for (const width of [1440, 390]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width,
				height: 900,
				deviceScaleFactor: 1,
				mobile: false,
			});
			await h.evaluate(
				`document.querySelector('[data-mapping="related-details"]').scrollIntoView({block:'start'});null`,
			);
			await shot(`${theme}-${width}`);
			await h.click('[data-mapping="related-type"]');
			await press('Tab', 'Tab', 9);
			h.check(
				`native keyboard focus reaches the link direction ${theme}/${width}`,
				await h.evaluate(`document.activeElement?.dataset.mapping==='related-direction'`),
			);
			h.check(
				`related editor and native footer remain reachable ${theme}/${width}`,
				await h.evaluate(`(()=>{const b=document.querySelector('[data-mapping="save"]').getBoundingClientRect();
					return b.width>0&&b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight &&
					!!document.querySelector('[data-mapping="related-type"]') &&
					!document.querySelector('[data-mapping="related-alias"]')})()`),
			);
			await h.evaluate(
				`document.querySelector('[data-mapping="related-one-help"]').scrollIntoView({block:'start'});null`,
			);
			await shot(`access-help-${theme}-${width}`);
		}
	}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`, 15000);
	const saved = (await h.readSettings()).fieldMapping.fieldMappingsStrings.spec_url;
	assert.equal(saved.fromJira, expression);
	assert.equal(saved.related.sources[0].alias, 'source');
	await click('[data-mapping-record="spec_url"] [data-mapping="edit"]');
	await h.waitFor(`document.querySelector('[data-mapping="related-details"]')`);
	await h.evaluate(`document.querySelector('[data-mapping="related-details"]').open=true;null`);
	await change('[data-mapping="related-type"]', 'Unsaved link type');
	await click('[data-mapping="close"]');
	await h.waitFor(`document.querySelectorAll('.modal').length>=3`);
	await shot('dirty-close');
	await h.evaluate(
		`(()=>{[...document.querySelectorAll('.modal')].at(-1).querySelector('button').click();return null})()`,
	);
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	assert.equal(
		(await h.readSettings()).fieldMapping.fieldMappingsStrings.spec_url.related.sources[0].selector.typeName,
		'Relates',
	);
	h.check('dirty-close discards only the unsaved related draft', true);
	await h.evaluate('app.setting.close();null');
	await h.saveLayout();
	await h.restart();
	h.check(
		'explicit Save persists exact expression and related metadata across real host restart',
		await h.evaluate(`${plugin}.settings.fieldMapping.fieldMappings.spec_url.relatedState.state==='ready'`),
	);
	const importKey = async (failure = false) => {
		await h.evaluate(`document.querySelectorAll('.notice').forEach(n=>n.remove());null`);
		await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira-key');null`);
		await h.waitFor(`document.querySelector('.modal-content input[type="text"]')`);
		await h.client.send('Input.insertText', { text: key });
		await press('Enter', 'Enter', 13);
		await h.waitFor(`!document.querySelector('.modal-content input[type="text"]')`);
		if (!failure)
			await h.waitFor(
				`[...document.querySelectorAll('.notice')].some(n=>n.textContent.includes('Issue ENG-101 imported successfully'))`,
				15000,
			);
	};
	await importKey();
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(path)}))?.frontmatter?.spec_url===${JSON.stringify(url)}`,
		15000,
	);
	assert.equal((await h.readVault(path)).split(url).length - 1, 2);
	assert.ok((await h.readVault(path)).includes('Personal text must survive.'));
	h.check('production import creates main note with source URL in frontmatter and body', true);
	const next = url.replace('rev=1', 'rev=2');
	await h.patchJiraFixture('/jira-a', sourceKey, { customfield_12345: next });
	await importKey();
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(path)}))?.frontmatter?.spec_url===${JSON.stringify(next)}`,
		15000,
	);
	h.check('changing only related source data is visible on the next full pull', true);
	await h.patchJiraFixture('/jira-a', sourceKey, { customfield_12345: '' });
	await importKey();
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(path)}))?.frontmatter?.spec_url===${JSON.stringify(fallback)}`,
		15000,
	);
	h.check('confirmed empty source field uses description URL fallback', true);
	await h.patchJiraFixture('/jira-a', key, { issuelinks: [] });
	await importKey();
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(path)}))?.frontmatter?.spec_url===${JSON.stringify(fallback)}`,
		15000,
	);
	h.check('confirmed absent relation also permits fallback', true);
	await h.patchJiraFixture('/jira-a', key, {
		issuelinks: [{ type: { id: '100', name: 'Relates' }, outwardIssue: { key: sourceKey } }],
	});
	for (const kind of ['forbid-read', 'missing-read', 'rate-limit-read', 'slow-read']) {
		const before = await h.readVault(path);
		const offset = (await h.ledger()).length;
		await fetch(`${jiraOrigin}/__control`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action: 'fault', contextPath: '/jira-a', issueKey: sourceKey, kind }),
		});
		await importKey(true);
		await h.waitFor(
			`[...document.querySelectorAll('.notice')].some(n=>/Could not update the note|Не удалось обновить заметку/.test(n.textContent))`,
			26000,
		);
		await h.assertVaultUnchanged(path, before);
		assert.equal((await h.ledger()).slice(offset).filter((row) => row.issueKey === sourceKey).length, 1);
		if (kind === 'forbid-read') await shot('manual-no-write');
		h.check(`${kind}: failed source does not trigger fallback/write/false success`, true);
		await h.evaluate(`document.querySelectorAll('.notice').forEach(n=>n.remove());null`);
	}
	const ledger = await h.ledger();
	assert.equal(
		ledger.filter((r) => ['POST', 'PUT', 'DELETE'].includes(r.method) && /\/issue(?:\/|$)/.test(r.path)).length,
		0,
	);
	assert.equal(await h.evaluate(`app.vault.getMarkdownFiles().filter(f=>f.basename.includes('ANA-201')).length`), 0);
	h.check('no source note or Jira mutation is created', true);
	await runRelatedRefresh(h, { jiraOrigin, plugin, key, sourceKey, path, importKey, url, shot });
	await runRelatedAuthoring(h, { supported }, { source, change, click, press, shot });
	await runRelatedCreation(h, { jiraOrigin, plugin, sourceKey, shot });
}
