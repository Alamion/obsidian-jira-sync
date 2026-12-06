import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const fixtures = ['edge'];

export async function run(h, { jiraOrigin, vaultPath }) {
	const plugin = "app.plugins.plugins['jira-sync']",
		folder = 'Scoped ordinary imports',
		// Shared board fixtures already contain canonical SHARED-1 notes outside this
		// folder. Vault-wide duplicate detection must refuse those, not pick one.
		key = 'ORDINARY-901';
	const aPath = folder + '/Server A.md',
		bPath = folder + '/Server B.md';
	const control = async (connection, summary) => {
		const response = await fetch(`${jiraOrigin}/__control`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'patch-issue',
				contextPath: `/jira-${connection}`,
				issueKey: key,
				fields: { summary },
			}),
		});
		assert.equal(response.status, 200);
	};
	for (const connection of ['a', 'b']) await h.seedJiraFixture(`/jira-${connection}`, key);
	await control('a', 'Server A');
	await control('b', 'Server B');
	await h.evaluate(`(async()=>{
		const p=${plugin};
		await p.saveSettings(()=>({
			global:{...p.settings.global,issuesFolder:${JSON.stringify(folder)},templatePath:''},
			fetchIssue:{...p.settings.fetchIssue,filenameTemplate:'{summary}',fields:['*all']},
			issueKeyToFilePathCache:{${JSON.stringify(key)}:${JSON.stringify(aPath)}},currentConnectionIndex:0
		}));
		// Exercise real restart hydration, not a manually patched in-memory map.
		await app.vault.createFolder(${JSON.stringify(folder)});
		await app.vault.create(${JSON.stringify(aPath)},${JSON.stringify(`---\nkey: ${key}\nself: ${jiraOrigin}/jira-a/rest/api/3/issue/${key}\nsummary: Original A\n---\nA body must survive.\n`)});
		return null;
	})()`);
	await h.saveLayout();
	await h.restart();
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(aPath)}))?.frontmatter?.key===${JSON.stringify(key)}`,
	);
	const originalA = await h.readVault(aPath);
	const importByKey = async (index) => {
		await h.evaluate(
			`(async()=>{await ${plugin}.saveSettings(()=>({currentConnectionIndex:${index}}));app.commands.executeCommandById('jira-sync:get-issue-jira-key');})()`,
		);
		await h.waitFor(`document.querySelector('.modal-content input[type="text"]')`);
		await h.click('.modal-content input[type="text"]');
		await h.client.send('Input.insertText', { text: key });
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyDown',
			key: 'Enter',
			code: 'Enter',
			windowsVirtualKeyCode: 13,
		});
		await h.client.send('Input.dispatchKeyEvent', {
			type: 'keyUp',
			key: 'Enter',
			code: 'Enter',
			windowsVirtualKeyCode: 13,
		});
		await h.waitFor(`!document.querySelector('.modal-content input[type="text"]')`);
	};
	await importByKey(1);
	await h.waitFor(`app.workspace.getActiveFile()?.path===${JSON.stringify(bPath)}`, 15000);
	await h.assertVaultUnchanged(aPath, originalA);
	const bBytes = await h.readVault(bPath);
	assert(bBytes.includes(`key: ${key}`) && bBytes.includes('summary: Server B'));
	h.check(
		'ordinary key-search command imports server B without touching the same-key legacy note from server A',
		true,
	);

	await importByKey(0);
	await h.waitFor(
		`app.workspace.getActiveFile()?.path===${JSON.stringify(aPath)}&&app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(aPath)}))?.frontmatter?.summary==='Server A'`,
		15000,
	);
	await h.assertVaultUnchanged(bPath, bBytes);
	const aBytes = await h.readVault(aPath);
	assert(aBytes.includes('A body must survive.'));
	h.check(
		'returning to server A updates its exact canonical note and preserves the new server B note byte-for-byte',
		true,
	);

	await h.evaluate(`(async()=>{
		const p=${plugin},file=app.vault.getFileByPath(${JSON.stringify(bPath)});
		await app.vault.rename(file,${JSON.stringify(folder + '/Renamed B.md')});
		await p.rebuildCache();
		await p.saveSettings(()=>({currentConnectionIndex:1}));
	})()`);
	const renamed = folder + '/Renamed B.md';
	await h.saveLayout();
	await h.restart();
	await importByKey(1);
	await h.waitFor(`app.workspace.getActiveFile()?.path===${JSON.stringify(renamed)}`, 15000);
	await h.assertVaultUnchanged(aPath, aBytes);
	assert.equal(
		await h.evaluate(
			`app.vault.getMarkdownFiles().filter(f=>f.path.startsWith(${JSON.stringify(folder + '/')})).length`,
		),
		2,
	);
	const snapshot = await h.readSettings();
	const entries = Object.values(snapshot.issueKeyToFilePathCache);
	assert(entries.some((entry) => entry?.path === aPath));
	assert(entries.some((entry) => entry?.path === renamed));
	assert(entries.every((entry) => typeof entry === 'object' && Number.isFinite(entry.ctime)));
	const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
	await writeFile(join(dirname(vaultPath), 'ordinary-scoped-import.png'), Buffer.from(image.data, 'base64'));
	h.check(
		'stamped ownership for a default-template note survives rename, cache rebuild and physical restart without duplicate creation',
		true,
	);
	await control('b', 'Batch B');
	await h.evaluate(
		`(async()=>{await ${plugin}.saveSettings(()=>({currentConnectionIndex:1}));app.commands.executeCommandById('jira-sync:batch-fetch-issues-jira');})()`,
	);
	await h.waitFor(`document.querySelector('.modal-content textarea')`);
	await h.evaluate(
		`(()=>{const text=document.querySelector('.modal-content textarea');text.value=${JSON.stringify('key = ' + key)};text.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.modal-content button.mod-cta').click();${plugin}.settings.currentConnectionIndex=0;})()`,
	);
	await h.waitFor(
		`app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(renamed)}))?.frontmatter?.summary==='Batch B'`,
		15000,
	);
	await h.assertVaultUnchanged(aPath, aBytes);
	h.check('native JQL batch retains server B through search and write after immediate global selection change', true);
	const writes = (await h.ledger()).filter(
		(row) => ['POST', 'PUT', 'DELETE'].includes(row.method) && /\/issue(?:\/|$)/.test(row.path),
	);
	assert.equal(writes.length, 0);
	h.check('ordinary import journey makes no Jira mutation and preserves notes across the other account', true);
}
