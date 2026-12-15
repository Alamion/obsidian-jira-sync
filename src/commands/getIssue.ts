import { Notice, TFile } from 'obsidian';
import JiraPlugin from '../main';
import { IssueSearchModal } from '../modals';
import { fetchIssue, validateSettings } from '../api';
import { createOrUpdateIssueNote } from '../file_operations/getIssue';
import { checkCommandCallback } from '../tools/checkCommandCallback';
import { useTranslations } from '../localization/translator';
import { captureRequestContext } from '../tools/kanbanConnection';
import { captureRegularSyncFile, kanbanMappings, kanbanMappingSignature } from '../tools/mapObsidianJiraFields';
import { canonicalStatus } from '../file_operations/kanbanMove';
import type { RegularSyncEvidence } from '../interfaces/kanban';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { pullContractInput } from '../sync/pullEvidence';

const t = useTranslations('commands.get_issue').t;

export function registerGetIssueCommandWithCustomKey(plugin: JiraPlugin): void {
	plugin.addCommand({
		id: 'get-issue-jira-key',
		name: t('with_key'),
		checkCallback: (checking: boolean) => {
			const settings_are_valid = validateSettings(plugin);
			if (settings_are_valid) {
				if (!checking) openIssueModal(plugin);
				return true;
			}
			return false;
		},
	});
}

export function registerGetCurrentIssueCommand(plugin: JiraPlugin): void {
	plugin.addCommand({
		id: 'get-issue-jira',
		name: t('without_key'),
		checkCallback: (checking: boolean) => {
			return checkCommandCallback(plugin, checking, importWithNotice, ['key'], ['key']);
		},
	});
}

function openIssueModal(plugin: JiraPlugin): void {
	new IssueSearchModal(plugin.app, plugin, (issueKey: string) => {
		void importWithNotice(plugin, null, issueKey);
	}).open();
}

async function importWithNotice(plugin: JiraPlugin, file: TFile | null, issueKey: string): Promise<void> {
	try {
		await fetchAndOpenIssue(plugin, file, issueKey);
	} catch {
		new Notice(t('failed'));
	}
}

export async function fetchAndOpenIssue(plugin: JiraPlugin, file: TFile | null, issueKey: string): Promise<void> {
	const path = file?.path;
	const contract = pullContractInput(plugin, 'key', 'status');
	const connection = plugin.getCurrentConnection();
	const context = connection?.connectionId
		? captureRequestContext(plugin.settings.connections, connection.connectionId)
		: undefined;
	let evidence: RegularSyncEvidence | undefined;
	const statusProperties = Object.entries(kanbanMappings(plugin))
		.filter(([property, mapping]) => (mapping.jiraFieldName ?? property) === 'status')
		.map(([property]) => property);
	if (
		context &&
		file &&
		plugin.app.vault.getFileByPath(file.path) === file &&
		statusProperties.length === 1 &&
		plugin.app.metadataCache.getFileCache(file)?.frontmatter?.key === issueKey
	) {
		const statusProperty = statusProperties[0];
		evidence = captureRegularSyncFile(
			{
				...context,
				issueKey,
				filePath: file.path,
				fileCtime: file.stat.ctime,
				statusProperty,
				mappingSignature: kanbanMappingSignature(plugin, [statusProperty], context.apiVersion),
			},
			file,
			context,
		);
	}
	const issue = await fetchIssue(plugin, issueKey, context);
	if (contract !== pullContractInput(plugin, 'key', 'status') || file?.path !== path)
		throw new Error('mapping-changed');
	if (context) assertJiraIssueResponse(issue, context, issueKey);
	if (evidence && issue.key === issueKey)
		evidence.canonicalStatus = canonicalStatus(issue.fields?.status) ?? undefined;
	await createOrUpdateIssueNote(plugin, issue, path, evidence, context);
}
