import { Notice, TFile } from 'obsidian';
import JiraPlugin from '../main';
import { IssueTypeModal, ProjectModal } from '../modals';
import { fetchIssueTypes, fetchProjects } from '../api';
import {
	captureRelatedCreation,
	CreatedIssueIncomplete,
	createIssueFromFile,
} from '../file_operations/createUpdateIssue';
import { checkCommandCallback } from '../tools/checkCommandCallback';
import { useTranslations } from '../localization/translator';
import { readJiraFieldsFromFile } from '../file_operations/commonPrepareData';
import { JiraIssueType, JiraProject } from '../interfaces';
import { IssueAddSummaryModal } from '../modals/IssueAddSummaryModal';

const t = useTranslations('commands.create_issue').t;
type CreationIntent = Awaited<ReturnType<typeof captureRelatedCreation>>;

export function registerCreateIssueCommand(plugin: JiraPlugin): void {
	plugin.addCommand({
		id: 'create-issue-jira',
		name: t('name'),
		checkCallback: (checking: boolean) => {
			return checkCommandCallback(plugin, checking, createIssue, []);
		},
	});
}

export async function createIssue(plugin: JiraPlugin, file: TFile): Promise<void> {
	try {
		const intent = await captureRelatedCreation(plugin, file);
		const fields = await readJiraFieldsFromFile(plugin, file);
		intent?.beforePost();
		await checkProjects(plugin, fields, intent);
		intent?.beforePost();
		await checkIssueTypes(plugin, fields, intent);
		await checkSummary(plugin, fields);
		const issueKey = await createIssueFromFile(plugin, file, fields, intent);
		new Notice(t('success', { issueKey }));
	} catch (error: unknown) {
		new Notice(
			error instanceof CreatedIssueIncomplete ? t('incomplete', { issueKey: error.issueKey }) : t('error'),
		);
	}
}

export async function checkProjects(plugin: JiraPlugin, fields: any, intent?: CreationIntent): Promise<void> {
	const projects = await fetchProjects(plugin, intent?.context, intent?.beforePost);
	if (!fields.project || !projects.map((project: any) => project.key).includes(fields.project)) {
		await new Promise<void>((resolve) => {
			new ProjectModal(
				plugin.app,
				projects.map((project: any) => ({
					id: project.key,
					name: project.name,
				})) as JiraProject[],
				(projectKey: string) => {
					fields.project = projectKey;
					resolve();
				},
			).open();
		});
	}
}

async function checkIssueTypes(plugin: JiraPlugin, fields: any, intent?: CreationIntent): Promise<void> {
	const issueTypesResponse = await fetchIssueTypes(plugin, fields.project, intent?.context, intent?.beforePost);
	const issueTypes =
		(intent?.context.apiVersion ?? plugin.getCurrentConnection()?.apiVersion) === '3'
			? issueTypesResponse.issueTypes
			: issueTypesResponse.values;
	if (!fields.issuetype || !issueTypes.map((issueType: any) => issueType.name).includes(fields.issuetype)) {
		await new Promise<void>((resolve) => {
			new IssueTypeModal(
				plugin.app,
				issueTypes.map((type: any) => ({
					name: type.name,
				})) as JiraIssueType[],
				(issueType: string) => {
					fields.issuetype = issueType;
					resolve();
				},
			).open();
		});
	}
}

async function checkSummary(plugin: JiraPlugin, fields: any): Promise<void> {
	if (!fields.summary) {
		await new Promise<void>((resolve) => {
			new IssueAddSummaryModal(plugin.app, (summary: string) => {
				fields.summary = summary;
				resolve();
			}).open();
		});
	}
}
