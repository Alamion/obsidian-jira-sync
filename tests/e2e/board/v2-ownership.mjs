import assert from 'node:assert/strict';
import { createSuite, plugin, runtime, mutations } from './us3-common.mjs';

/** Service/real-writer foundation proof, not the future Mapping Apply button acceptance. */
export async function run(h, context) {
	const s = await createSuite(h, context, 'v2-ownership', 'us3-source-fixtures');
	const base = await s.makeBoard('ownership'),
		item = s.cards[0];
	const owner = { basePath: base, viewId: 'ownership-probe' };
	const initial = await h.readSettings(),
		offset = (await h.ledger()).length;
	const ownership = `${plugin}.propertyOwnership`;
	try {
		await h.evaluate(
			`(async()=>{await ${ownership}.reserve('local_stage',${JSON.stringify(owner)});return null;})()`,
		);
		assert.deepEqual((await h.readSettings()).localStageProperties.properties['note.local_stage'], [owner]);
		h.check('reservation is durable before local ownership is visible', true);
		await h.evaluate(`(async()=>{
			const file=app.vault.getFileByPath(${JSON.stringify(item.path)});
			await app.fileManager.processFrontMatter(file,fm=>{fm.local_stage='Local';fm.summary='Old';});
			await app.vault.process(file,text=>text+${JSON.stringify('\n`jira-sync-line-local_stage` Local\n`jira-sync-line-summary` Old\n')});
			await app.workspace.openLinkText(file.path,'',false);
			return null;
		})()`);
		await s.control({
			action: 'patch-issue',
			contextPath: item.account.contextPath,
			issueKey: item.key,
			fields: { summary: 'Ownership remote summary', local_stage: 'Remote' },
		});
		await s.patchSettings({ currentConnectionIndex: 0, fetchIssue: { ...initial.fetchIssue, fields: ['*all'] } });
		await h.waitFor(
			`app.workspace.getActiveFile()?.path===${JSON.stringify(item.path)}&&app.metadataCache.getFileCache(app.vault.getFileByPath(${JSON.stringify(item.path)}))?.frontmatter?.key===${JSON.stringify(item.key)}&&app.commands.commands['jira-sync:get-issue-jira'].checkCallback(true)`,
			30000,
		);
		assert.equal(await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira')`), true);
		await h.waitFor(
			`(async()=>{const text=await app.vault.read(app.vault.getFileByPath(${JSON.stringify(item.path)}));return text.includes('\u0060jira-sync-line-summary\u0060Ownership remote summary');})()`,
			15000,
		);
		let bytes = await h.readVault(item.path);
		assert(bytes.includes('local_stage: Local'));
		assert(bytes.includes('`jira-sync-line-local_stage` Local'));
		h.check(
			'real normal-sync command preserves reserved frontmatter and exact body marker bytes under direct-field fallback',
			true,
		);
		const failed = await h.evaluate(`(async()=>{
			const p=${plugin},save=p.saveData;
			p.saveData=async function(data){if(data.localStageProperties?.properties?.['note.failed_stage']) throw new Error('injected fixture save failure');return save.call(this,data);};
			try {await p.propertyOwnership.reserve('failed_stage',${JSON.stringify(owner)});return 'unexpected success';}
			catch {return JSON.stringify(p.propertyOwnership.state().properties);}
			finally {p.saveData=save;}
		})()`);
		assert(!JSON.parse(failed)['note.failed_stage']);
		assert(!(await h.readSettings()).localStageProperties.properties['note.failed_stage']);
		h.check('failed durable reservation never publishes permission in memory or on disk', true);
		const mapping = await h.evaluate(`(async()=>{
			const p=${plugin};try {await p.propertyOwnership.applyMappings({...p.settings.fieldMapping,fieldMappingsStrings:{...p.settings.fieldMapping.fieldMappingsStrings,local_stage:{fromJira:'() => 1',toJira:'() => 1'}}});return 'unexpected success';}catch(error){return error.message;}
		})()`);
		assert.equal(mapping, 'property-mapping-conflict');
		assert(!(await h.readSettings()).fieldMapping.fieldMappingsStrings.local_stage);
		h.check('mapping Apply service rejects a reserved property before settings mutation', true);
		await s.patchSettings({ localStageProperties: { schemaVersion: 99, opaque: { keep: [1, 2] } } });
		bytes = await h.readVault(item.path);
		assert.equal(await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira')`), true);
		await h.waitFor(
			`Array.from(document.querySelectorAll('.notice')).some(el=>el.textContent.includes('local-stage-registry-unavailable'))`,
			15000,
		);
		await h.assertVaultUnchanged(item.path, bytes);
		h.check('unreadable registry blocks the actual regular writer before note changes', true);
		await h.saveLayout();
		await h.restart();
		assert.deepEqual((await h.readSettings()).localStageProperties, {
			schemaVersion: 99,
			opaque: { keep: [1, 2] },
		});
		await s.open(base);
		const permissions = await h.evaluate(
			`(async()=>await ${runtime}.service.preflight(${JSON.stringify({ connectionId: item.account.connectionId, issueKey: item.key, filePath: item.path })},['status-3']))()`,
		);
		assert(
			permissions.every(
				(permission) =>
					permission.state === 'blocked' && permission.reason === 'local-stage-registry-unavailable',
			),
		);
		h.check(
			'opaque ownership survives physical restart; board remains readable but new Jira dispatch is blocked',
			true,
		);
		await s.patchSettings({
			localStageProperties: { schemaVersion: 1, properties: { 'note.local_stage': [owner] } },
		});
		await h.evaluate(
			`(async()=>{await ${ownership}.release('local_stage',${JSON.stringify(owner)});return null;})()`,
		);
		assert.deepEqual((await h.readSettings()).localStageProperties, { schemaVersion: 1, properties: {} });
		h.check('explicit release durably removes only the requested owner', true);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
		h.check('ownership and normal-sync acceptance emits zero Jira issue mutations or recovery replay', true);
	} finally {
		await s.patchSettings({
			localStageProperties: initial.localStageProperties,
			fieldMapping: initial.fieldMapping,
			currentConnectionIndex: initial.currentConnectionIndex,
			fetchIssue: initial.fetchIssue,
		});
	}
}
