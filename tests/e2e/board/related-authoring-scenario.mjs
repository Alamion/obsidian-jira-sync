import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** Continues the accepted scenario through the same real modal, command and isolated Jira. */
export async function runRelatedAuthoring(h, { supported }, { source, change, click, press, shot }) {
	const plugin = "app.plugins.plugins['jira-sync']";
	const key = 'WORK-100',
		expected = 'Parent value | 8 | Outgoing | Incoming';
	const expression = `[
		related.one("upstream")?.fields.customfield_12345,
		related.all("parts").reduce((total, item) => total + item.fields.customfield_12345, 0),
		related.one("outbound")?.fields.summary,
		related.one("incoming")?.fields.summary
	].join(" | ")`;
	for (const fixture of [key, 'WORK-10', 'WORK-101', 'WORK-102', 'WORK-200', 'WORK-300'])
		await h.seedJiraFixture('/jira-a', fixture);
	await h.patchJiraFixture('/jira-a', key, {
		summary: 'Multi-source mapping example',
		parent: { key: 'WORK-10' },
		subtasks: [{ key: 'WORK-102' }, { key: 'WORK-101' }],
		issuelinks: [
			{ type: { id: '100', name: 'Relates' }, outwardIssue: { key: 'WORK-200' } },
			{ type: { id: '101', name: 'Blocks' }, inwardIssue: { key: 'WORK-300' } },
		],
	});
	await h.patchJiraFixture('/jira-a', 'WORK-10', { customfield_12345: 'Parent value', parent: { key: 'NEVER-1' } });
	await h.patchJiraFixture('/jira-a', 'WORK-101', { customfield_12345: 3 });
	await h.patchJiraFixture('/jira-a', 'WORK-102', { customfield_12345: 5 });
	await h.patchJiraFixture('/jira-a', 'WORK-200', { summary: 'Outgoing' });
	await h.patchJiraFixture('/jira-a', 'WORK-300', { summary: 'Incoming' });
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await app.vault.create('related-multi-template.md','---\\nkey: ""\\nrelated_result: ""\\n---\\n\`jira-sync-line-related_result\`\\nPersonal multi-source text.\\n');
		await p.saveSettings(()=>({global:{...p.settings.global,templatePath:'related-multi-template.md'}}));
		app.setting.open();app.setting.openTabById('jira-sync');
		document.querySelector('[data-mapping="open"]').click();return null;
	})()`);
	await h.waitFor(`document.querySelector('[data-mapping="field-name"]')`);
	await change('[data-mapping="field-name"]', 'related_result');
	await change('[data-mapping="issue-key"]', key);
	await source(expression);
	await source('null', 'to-expression');
	await h.waitFor(`document.querySelector('[data-mapping="source"]').textContent.includes('WORK-100')`, 15000);
	await h.evaluate(`document.querySelector('[data-mapping="related-details"]').open=true;null`);
	const offset = (await h.ledger()).length;
	await click('[data-mapping="related-enabled"]');
	const at = (index, control) => `[data-related-index="${index}"] [data-mapping="${control}"]`;
	await change(at(0, 'related-kind'), 'parent', 'change');
	await click('[data-mapping="related-add"]');
	await change(at(0, 'related-alias'), 'upstream');
	await change(at(1, 'related-alias'), 'parts');
	await change(at(1, 'related-kind'), 'subtasks', 'change');
	await click('[data-mapping="related-add"]');
	await change(at(2, 'related-alias'), 'outbound');
	await click('[data-mapping="related-add"]');
	await change(at(3, 'related-alias'), 'incoming');
	await change(at(3, 'related-type'), 'Blocks');
	await change(at(3, 'related-direction'), 'inward', 'change');
	h.check(
		'four native sources include parent, subtasks and both typed link directions',
		await h.evaluate(
			`document.querySelectorAll('[data-related-index]').length===4 &&
		document.querySelector('[data-mapping="related-add"]').disabled &&
		[...document.querySelectorAll('datalist option')].some(option=>option.value==='Blocks')`,
		),
	);
	h.check('configuring four sources has not dispatched dependency reads', (await h.ledger()).length === offset);
	await change(at(3, 'related-alias'), 'parts');
	h.check(
		'duplicate source names show native field validation',
		await h.evaluate(
			`document.querySelector('[data-related-index="3"] [data-mapping="related-alias"]').getAttribute('aria-invalid')==='true'`,
		),
	);
	await click('[data-mapping="save"]');
	await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0`, 10000);
	await shot('us2-invalid-alias');
	h.check(
		'invalid four-source drafts cannot be saved',
		!(await h.readSettings()).fieldMapping.fieldMappingsStrings.related_result,
	);
	await change(at(3, 'related-alias'), 'incoming');
	await click('[data-mapping="related-fetch"]');
	await h.waitFor(`!document.querySelector('[data-mapping="related-fetch"]').disabled`, 15000);
	if (supported)
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
		document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(expected)})`,
			15000,
		);
	const dependencyReads = (await h.ledger())
		.slice(offset)
		.filter((row) => /^WORK-(10|101|102|200|300)$/.test(row.issueKey));
	h.check(
		'explicit fetch reads each immediate issue once without recursing into the parent',
		dependencyReads.length === 5 && !(await h.ledger()).some((row) => row.issueKey === 'NEVER-1'),
	);
	await h.evaluate(`document.querySelector('[data-mapping="data-selector"]').closest('details').open=true;null`);
	await change('[data-mapping="data-selector"]', 'related', 'change');
	assert.equal(
		await h.evaluate(`document.querySelectorAll('.jira-mapping-authoring .jira-json-inspector').length`),
		1,
	);
	await h.click('.jira-mapping-authoring [data-json="copy"]');
	await h.waitFor(`window.require('electron').clipboard.readText().includes('"upstream"')`);
	const snapshot = await h.evaluate(`JSON.parse(window.require('electron').clipboard.readText())`);
	assert.deepEqual(Object.keys(snapshot.sources), ['upstream', 'parts', 'outbound', 'incoming']);
	h.check('one existing inspector copies the complete related snapshot', snapshot.sources.parts.issues.length === 2);
	await change('[data-mapping="data-selector"]', 'source:parts', 'change');
	await h.click('.jira-mapping-authoring [data-json="expand"]');
	await h.waitFor(`document.querySelector('.jira-json-expanded')`);
	await shot('us2-inspector-expanded');
	await h.click('.jira-json-expanded [data-json="close-expanded"]');
	await h.waitFor(`!document.querySelector('.jira-json-expanded')`);
	h.check(
		'related inspection expands/restores without a second viewer or document copy',
		await h.evaluate(
			`document.querySelectorAll('.jira-mapping-authoring .jira-json-inspector').length===1 &&
		document.querySelector('[data-mapping="data-selector"]').value==='source:parts'`,
		),
	);
	if (supported) {
		await source('related.all("parts")');
		await press(' ', 'Space', 32, 2);
		await h.waitFor(
			`document.querySelector('.cm-tooltip-autocomplete')?.textContent.includes('related.all("parts")[0]')`,
			10000,
		);
		await shot('us2-completions');
		await press('Tab', 'Tab', 9);
		h.check(
			'native Tab inserts a real related collection path',
			await h.evaluate(
				`document.querySelector('[data-mapping="expression"] .cm-content').textContent.includes('related.all("parts")[0]')`,
			),
		);
		await press('Escape', 'Escape', 27);
		await source(expression);
		await h.evaluate(
			`document.querySelector('.mapping-authoring-tests[data-direction="fromJira"]').open=true;null`,
		);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
			document.querySelector('.mapping-authoring-tests[data-direction="fromJira"] [data-mapping="test-add"]')
				.scrollIntoView({block:'center',behavior:'instant'});resolve(null)})))`);
		await h.click('.mapping-authoring-tests[data-direction="fromJira"] [data-mapping="test-add"]');
		await source('related.all("parts").length', 'test-1');
		await h.waitFor(
			`document.querySelector('[data-mapping="test-1"] pre')?.dataset.status==='success' &&
			document.querySelector('[data-mapping="test-1"] pre').textContent.startsWith('2')`,
			15000,
		);
		h.check('temporary From Jira expressions share the prepared related snapshot', true);
		await h.evaluate(`document.querySelector('.mapping-authoring-tests[data-direction="toJira"]').open=true;null`);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
			document.querySelector('.mapping-authoring-tests[data-direction="toJira"] [data-mapping="test-add"]')
				.scrollIntoView({block:'center',behavior:'instant'});resolve(null)})))`);
		await h.click('.mapping-authoring-tests[data-direction="toJira"] [data-mapping="test-add"]');
		await source('typeof related', 'test-2');
		await h.waitFor(`document.querySelector('[data-mapping="test-2"] pre')?.textContent==='"undefined"'`, 15000);
		h.check('temporary To Jira receives no related binding', true);
		const beforeManual = (await h.ledger()).length;
		await change('[data-mapping="issue-mode"]', 'json', 'change');
		const manualMain = JSON.parse(
			await readFile(new URL('../fixtures/related-mapping/main.json', import.meta.url), 'utf8'),
		);
		const manualRelated = JSON.parse(
			await readFile(new URL('../fixtures/related-mapping/related.json', import.meta.url), 'utf8'),
		);
		await change('[data-mapping="issue-json"]', JSON.stringify(manualMain));
		await change('[data-mapping="related-json"]', JSON.stringify(manualRelated));
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
			document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(expected)})`,
			15000,
		);
		const incomplete = structuredClone(manualRelated);
		delete incomplete.sources.incoming;
		const tooDeep = structuredClone(manualRelated);
		let nested = 1;
		for (let i = 0; i < 70; i++) nested = { child: nested };
		tooDeep.sources.upstream.issues[0].fields.extra = nested;
		for (const [label, invalid] of [
			['missing source', incomplete],
			['excessive depth', tooDeep],
		]) {
			await change('[data-mapping="related-json"]', JSON.stringify(invalid));
			await h.waitFor(
				`document.querySelector('[data-mapping="result"]').dataset.status==='unsupported-input'`,
				15000,
			);
			h.check(
				`manual ${label} clears stale inspection before preview`,
				await h.evaluate(`document.querySelector('.jira-mapping-authoring .jira-json-inspector').hidden`),
			);
		}
		await change('[data-mapping="related-json"]', JSON.stringify(manualRelated));
		const smaller = structuredClone(manualRelated);
		smaller.sources.parts.issues.pop();
		await change('[data-mapping="related-json"]', JSON.stringify(smaller));
		await h.waitFor(
			`document.querySelector('[data-mapping="test-1"] pre')?.dataset.status==='success' &&
			document.querySelector('[data-mapping="test-1"] pre').textContent.startsWith('1')`,
			15000,
		);
		h.check(
			'manual source edits refresh temporary rows without network or To Jira reset',
			(await h.ledger()).length === beforeManual &&
				(await h.evaluate(`document.querySelector('[data-mapping="test-2"] pre').textContent==='"undefined"'`)),
		);
		await source('related.all("parts")');
		await press(' ', 'Space', 32, 2);
		await h.waitFor(
			`document.querySelector('.cm-tooltip-autocomplete')?.textContent.includes('related.all("parts")[0]')`,
			10000,
		);
		h.check(
			'related completion options are rebuilt after a manual source change',
			await h.evaluate(
				`!document.querySelector('.cm-tooltip-autocomplete').textContent.includes('related.all("parts")[1]')`,
			),
		);
		await press('Escape', 'Escape', 27);
		await source(expression);
		await change('[data-mapping="related-json"]', JSON.stringify(manualRelated));
		await h.waitFor(
			`document.querySelector('[data-mapping="result"]').dataset.status==='success' &&
			document.querySelector('[data-mapping="result"]').textContent.includes(${JSON.stringify(expected)})`,
			15000,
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
				`document.querySelectorAll('[data-related-index]').forEach(section=>section.open=false);
				document.querySelector('[data-mapping="related-details"]').scrollIntoView({block:'start'});null`,
			);
			await shot(`us2-sources-${theme}-${width}`);
			await h.evaluate(`document.querySelector('[data-related-index="0"]').open=true;null`);
			await h.click(at(0, 'related-kind'));
			h.check(
				`multi-source controls/footer remain reachable ${theme}/${width}`,
				await h.evaluate(
					`(()=>{const b=document.querySelector('[data-mapping="save"]').getBoundingClientRect();return b.bottom<=innerHeight &&
				b.left>=0 && b.right<=innerWidth && document.activeElement?.dataset.mapping==='related-kind'})()`,
				),
			);
			if (supported) {
				await source('related.all("parts")');
				await press(' ', 'Space', 32, 2);
				await h.waitFor(
					`document.querySelector('.cm-tooltip-autocomplete')?.textContent.includes('related.all("parts")[0]')`,
					10000,
				);
				await shot(`us2-completions-${theme}-${width}`);
				h.check(
					`related completions fit the viewport ${theme}/${width}`,
					await h.evaluate(
						`(()=>{const r=document.querySelector('.cm-tooltip-autocomplete').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight})()`,
					),
				);
				await press('Escape', 'Escape', 27);
				await source(expression);
			}
		}
	}
	await h.client.send('Emulation.clearDeviceMetricsOverride');
	await click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`, 15000);
	const saved = (await h.readSettings()).fieldMapping.fieldMappingsStrings.related_result;
	assert.equal(saved.fromJira, expression);
	assert.deepEqual(
		saved.related.sources.map((source) => source.alias),
		['upstream', 'parts', 'outbound', 'incoming'],
	);
	await h.evaluate('app.setting.close();null');
	await h.saveLayout();
	await h.restart();
	await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira-key');null`);
	await h.waitFor(`document.querySelector('.modal-content input[type="text"]')`);
	await h.client.send('Input.insertText', { text: key });
	await press('Enter', 'Enter', 13);
	const path = 'Related imports/WORK-100.md';
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(path)}))?.frontmatter?.related_result===${JSON.stringify(expected)}`,
		15000,
	);
	const note = await h.readVault(path);
	h.check(
		'four-source Save/restart/import writes the aggregate into frontmatter and body',
		note.split(expected).length === 3 && note.includes('Personal multi-source text.'),
	);
	h.check(
		'multi-source preview/import never creates source notes or mutates Jira',
		!(await h.ledger()).some((row) => ['POST', 'PUT', 'DELETE'].includes(row.method)) &&
			(await h.evaluate(
				`!app.vault.getMarkdownFiles().some(file=>/WORK-(?:10|101|102|200|300)\\.md$/.test(file.path))`,
			)),
	);
}
