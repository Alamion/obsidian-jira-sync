import JiraPlugin from '../main';
import { TFile } from 'obsidian';
import { createJiraIssue, fetchIssue, updateJiraIssue, updateJiraStatus } from '../api';
import { prepareJiraFieldsFromFile, readJiraFieldsFromFile } from './commonPrepareData';
import {
	activeRelatedConfigs,
	kanbanMappings,
	localToJiraFields,
	updateJiraToLocal,
} from '../tools/mapObsidianJiraFields';
import { currentIssueContext } from '../tools/cacheUtils';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { pullContractInput } from '../sync/pullEvidence';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { parseKanbanFrontmatter } from './kanbanMove';
import { JiraIssue, JiraTransitionType } from '../interfaces';
import { obsidianJiraFieldMappings } from '../default/obsidianJiraFieldsMapping';
import { updateJiraSyncContent } from '../tools/sectionTools';
import { assertPlainMappingRoles } from '../tools/mappingContract';

export async function updateIssueFromFile(plugin: JiraPlugin, file: TFile): Promise<string> {
	assertPlainMappingRoles(plugin, ['key', 'status']);
	let fields = await prepareJiraFieldsFromFile(plugin, file);
	const issueKey = fields.key;
	const apiVersion = plugin.getCurrentConnection()?.apiVersion;

	if (!issueKey) {
		throw new Error('No issue key found in frontmatter');
	}

	fields = localToJiraFields(
		fields,
		{
			...obsidianJiraFieldMappings,
			...plugin.settings.fieldMapping.fieldMappings,
		},
		apiVersion,
	);
	assertPlainMappingRoles(plugin, ['key', 'status']);
	await updateJiraIssue(plugin, issueKey, fields);
	return issueKey;
}

export class CreatedIssueIncomplete extends Error {
	constructor(readonly issueKey: string) {
		super('created-incomplete');
	}
}

export async function captureRelatedCreation(plugin: JiraPlugin, file: TFile) {
	if (!Object.values(kanbanMappings(plugin)).some((row) => row.relatedState && row.relatedState.state !== 'legacy'))
		return null;
	const context = currentIssueContext(plugin);
	const path = file.path,
		ctime = file.stat.ctime,
		mtime = file.stat.mtime;
	const signature = pullContractInput(plugin, 'key', 'status');
	const original = await plugin.app.vault.read(file);
	if (!Object.keys(activeRelatedConfigs(plugin, original)).length) return null;
	const check = () => {
		resolveContextConnection(plugin.settings.connections, context);
		if (
			file.path !== path ||
			file.stat.ctime !== ctime ||
			plugin.app.vault.getFileByPath(path) !== file ||
			signature !== pullContractInput(plugin, 'key', 'status')
		)
			throw new Error('creation-source-changed');
	};
	const beforePost = () => {
		check();
		if (file.stat.mtime !== mtime || plugin.getCurrentConnection()?.connectionId !== context.connectionId)
			throw new Error('creation-source-changed');
	};
	beforePost();
	return { context, original, check, beforePost };
}

export async function createIssueFromFile(
	plugin: JiraPlugin,
	file: TFile,
	fields?: Record<string, any>,
	captured?: Awaited<ReturnType<typeof captureRelatedCreation>>,
): Promise<string> {
	assertPlainMappingRoles(plugin, ['key', 'status']);
	const intent = captured === undefined ? await captureRelatedCreation(plugin, file) : captured;
	const apiVersion = intent?.context.apiVersion ?? plugin.getCurrentConnection()?.apiVersion;
	if (!fields) {
		fields = intent ? await readJiraFieldsFromFile(plugin, file) : await prepareJiraFieldsFromFile(plugin, file);
	}
	fields = localToJiraFields(
		fields,
		{
			...obsidianJiraFieldMappings,
			...plugin.settings.fieldMapping.fieldMappings,
		},
		apiVersion,
	);
	// Create the issue
	assertPlainMappingRoles(plugin, ['key', 'status']);
	if (intent) {
		const { context, original, check, beforePost } = intent;
		if ((await plugin.app.vault.read(file)) !== original || parseKanbanFrontmatter(original, true).key)
			throw new Error('creation-source-changed');
		beforePost();
		const { key } = await createJiraIssue(plugin, fields, context, beforePost);
		try {
			check();
			if ((await plugin.app.vault.read(file)) !== original) throw new Error('creation-source-changed');
			await plugin.app.fileManager.processFrontMatter(file, (fm) => {
				check();
				if (fm.key) throw new Error('creation-source-changed');
				fm.key = key;
			});
			const keyed = await plugin.app.vault.read(file);
			const guard = () => {
				check();
				if (parseKanbanFrontmatter(keyed).key !== key) throw new Error('creation-source-changed');
			};
			guard();
			const created = await fetchIssue(plugin, key, context, ['*all'], guard);
			assertJiraIssueResponse(created, context, key);
			const written = await updateJiraToLocal(
				plugin,
				file,
				created,
				undefined,
				(content, projected) => {
					guard();
					if (content !== keyed || (projected && projected.key !== key))
						throw new Error('creation-source-changed');
				},
				context,
			);
			if ((await plugin.app.vault.read(file)) !== written) throw new Error('commit-unverifiable');
			check();
			return key;
		} catch {
			throw new CreatedIssueIncomplete(key);
		}
	}
	const issueData = await createJiraIssue(plugin, fields);
	const issueKey = issueData.key;

	// Update frontmatter with the new issue key
	await plugin.app.fileManager.processFrontMatter(file, (frontmatter) => {
		frontmatter['key'] = issueKey;
	});

	// Pull the created issue back from Jira to populate all remaining synced fields
	const createdIssue = await fetchIssue(plugin, issueKey);
	await updateJiraToLocal(plugin, file, createdIssue);

	return issueKey;
}

export async function updateStatusFromFile(
	plugin: JiraPlugin,
	file: TFile,
	transition: JiraTransitionType,
): Promise<string> {
	assertPlainMappingRoles(plugin, ['key', 'status']);
	const fields = await prepareJiraFieldsFromFile(plugin, file);

	if (!fields.key) {
		throw new Error('No issue key found in frontmatter');
	}

	assertPlainMappingRoles(plugin, ['key', 'status']);
	await updateJiraStatus(plugin, fields.key, transition.id);

	// Only update the status field. Calling updateJiraToLocal with a partial issue
	// causes all fromJira mappings to run with undefined inputs, producing empty strings
	// that overwrite description and comments.
	const allMappings = { ...obsidianJiraFieldMappings, ...plugin.settings.fieldMapping.fieldMappings };
	const statusMapping = allMappings['status'];
	const minimalIssue = { fields: { status: { name: transition.status } } } as JiraIssue;
	const localStatusValue = statusMapping
		? statusMapping.fromJira(minimalIssue, plugin.getCurrentConnection()?.apiVersion)
		: transition.status;

	if (localStatusValue !== null && localStatusValue !== undefined) {
		await plugin.app.fileManager.processFrontMatter(file, (frontmatter: any) => {
			frontmatter['status'] = localStatusValue;
		});
		await plugin.app.vault.process(file, (fileContent) => {
			return updateJiraSyncContent(fileContent, { status: String(localStatusValue) });
		});
	}
	return fields.key;
}
