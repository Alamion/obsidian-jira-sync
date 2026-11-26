import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { inspectVaultLayout } from '../../../scripts/check-vault-layout.mjs';

export async function run(h, { vaultPath }) {
	await h.evaluate(`(async()=>{
		const p=app.plugins.plugins['jira-sync'];
		await p.saveSettings(()=>({fieldMapping:{...p.settings.fieldMapping,fieldMappingsStrings:{
			custom:{toJira:'value',fromJira:'issue.fields.customfield_10202',jiraFieldName:'customfield_10202'},
			link_field:{toJira:'',fromJira:'issue.fields.customfield_10203'},
			parent_key:{toJira:'',fromJira:'issue.fields.parent.key'},
			reporter:{toJira:'',fromJira:'issue.fields.reporter.displayName'},
			assignee:{toJira:'',fromJira:'issue.fields.assignee.displayName'}
		}}}));
		return null;
	})()`);
	const profile = await h.evaluate(`(async()=>{
		const timings=[], original=document.createElement;
		let iframes=0;
		document.createElement=function(...args){if(args[0]==='iframe')iframes++;return original.apply(this,args)};
		try {
			for(let i=0;i<3;i++){
				const start=performance.now();
				await app.plugins.plugins['jira-sync'].loadSettings();
				timings.push(performance.now()-start);
			}
			await app.plugins.disablePlugin('jira-sync');
			const start=performance.now();
			await app.plugins.enablePlugin('jira-sync');
			return {loadSettingsMs:timings,enablePluginMs:performance.now()-start,iframes,mappingCount:Object.keys(app.plugins.plugins['jira-sync'].settings.fieldMapping.fieldMappingsStrings).length};
		} finally {document.createElement=original}
	})()`);
	await writeFile(join(dirname(vaultPath), 'startup-profile.json'), JSON.stringify(profile, null, 2));
	assert(profile.loadSettingsMs.every(Number.isFinite));
	assert(Number.isFinite(profile.enablePluginMs));
	assert(profile.enablePluginMs < 5000, 'plugin enable must not introduce a multi-second startup stall');
	assert(
		profile.loadSettingsMs.every((ms) => ms < 2000),
		'settings validation must not stall startup',
	);
	h.check(
		'native startup diagnostic records settings validation and full plugin enable cost without Jira requests',
		true,
	);
	if (process.env.E2E_PROFILE_PLUGINS) {
		const source = process.env.E2E_PROFILE_PLUGINS;
		const layoutCheck = await inspectVaultLayout(join(source, '../..'));
		await writeFile(join(dirname(vaultPath), 'vault-layout-check.json'), JSON.stringify(layoutCheck, null, 2));
		assert(
			!layoutCheck.overBudget,
			'working dev hidden-directory layout must not reintroduce slow source-tree traversal',
		);
		const enabled = JSON.parse(await readFile(join(source, '../community-plugins.json'), 'utf8'));
		const copied = [];
		for (const dir of await readdir(source)) {
			let manifest;
			try {
				manifest = JSON.parse(await readFile(join(source, dir, 'manifest.json'), 'utf8'));
			} catch {
				continue;
			}
			if (!enabled.includes(manifest.id) || manifest.id === 'jira-sync') continue;
			const dest = join(vaultPath, '.obsidian/plugins', manifest.id);
			await mkdir(dest, { recursive: true });
			for (const name of ['manifest.json', 'main.js', 'styles.css']) {
				try {
					await writeFile(join(dest, name), await readFile(join(source, dir, name)));
				} catch (error) {
					if (error.code !== 'ENOENT') throw error;
				}
			}
			copied.push(manifest.id);
		}
		const others = await h.evaluate(`(async()=>{
			await app.plugins.loadManifests();
			const timings=[];
			for(const id of ${JSON.stringify(copied)}){
				const start=performance.now();
				try{await app.plugins.enablePlugin(id);timings.push({id,ms:performance.now()-start,loaded:!!app.plugins.plugins[id]})}
				catch{timings.push({id,ms:performance.now()-start,loaded:false})}
			}
			return timings;
		})()`);
		await writeFile(
			join(dirname(vaultPath), 'other-plugin-startup-profile.json'),
			JSON.stringify(
				{
					kind: 'isolated installed artifacts with default settings, not working-vault startup',
					timings: others,
				},
				null,
				2,
			),
		);
		h.check(
			'optional isolated comparison profiles other enabled plugin artifacts without copying user settings',
			true,
		);
		if (process.env.E2E_PROFILE_REVIEW) {
			const sourceVault = join(source, '../../');
			for (const folder of ['Kanban Dev Review 2026-11-20', 'Jira Issues', 'templates']) {
				const copyNotes = async (relative) => {
					for (const entry of await readdir(join(sourceVault, relative), { withFileTypes: true })) {
						const name = join(relative, entry.name);
						if (entry.isDirectory()) await copyNotes(name);
						else if (/\.(md|base)$/.test(entry.name)) {
							await mkdir(join(vaultPath, relative), { recursive: true });
							await writeFile(join(vaultPath, name), await readFile(join(sourceVault, name)));
						}
					}
				};
				await copyNotes(folder);
			}
			const layout = JSON.parse(await readFile(join(sourceVault, '.obsidian/workspace.json'), 'utf8'));
			await h.evaluate(`(async()=>{await app.workspace.changeLayout(${JSON.stringify(layout)});return null})()`);
			await h.saveLayout();
			const communityPath = join(vaultPath, '.obsidian/community-plugins.json');
			const enabledIds = [...copied, 'jira-sync'];
			await writeFile(communityPath, JSON.stringify(enabledIds));
			const restarts = [];
			for (let i = 0; i < 2; i++) {
				const start = Date.now();
				await h.restart();
				restarts.push({
					wallMs: Date.now() - start,
					loaded: await h.evaluate(`Object.keys(app.plugins.plugins)`),
					rendererAgeMs: await h.evaluate('performance.now()'),
				});
			}
			await writeFile(
				join(dirname(vaultPath), 'review-layout-startup-profile.json'),
				JSON.stringify(
					{
						kind: 'physical isolated restarts with copied review notes/layout, current Jira bundle, other installed plugin artifacts and default plugin settings; not the working vault',
						restarts,
					},
					null,
					2,
				),
			);
			h.check(
				'optional review-layout startup profile uses physical isolated restarts without launching the working vault',
				true,
			);
		}
	}
}
