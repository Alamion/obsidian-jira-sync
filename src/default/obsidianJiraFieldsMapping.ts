import { JiraIssue } from '../interfaces';
import { jiraToMarkdown, markdownToJira } from '../tools/markdownHtml';
import { adfToMarkdown, markdownToAdf } from '../tools/markdownToAdf';

export interface FieldMapping {
	toJira: (value: any, api_version?: '2' | '3', data_source?: Record<string, any>) => any;
	fromJira: (issue: JiraIssue, api_version?: '2' | '3', data_source?: Record<string, any>) => any;
	jiraFieldName?: string;
}
export const TO_JIRA_PARAMS = ['value', 'api_version', 'data_source'];
export const FROM_JIRA_PARAMS = ['issue', 'api_version', 'data_source'];

// The build substitutes a hash of authored mapping/converter sources, before minification.
const builtinRevision = /* @builtin-source-revision */ '';
const builtinSources = new WeakMap<object, string>();
export function builtinMappingIdentity(fn: object): string | undefined {
	return builtinSources.get(fn);
}

export const obsidianJiraFieldMappings: Record<string, FieldMapping> = {
	summary: {
		toJira: (value) => value,
		fromJira: (issue) => issue.fields.summary,
	},
	description: {
		toJira: (value, api_version) => (api_version === '3' ? markdownToAdf(value) : markdownToJira(value)),
		fromJira: (issue, api_version) =>
			api_version === '3' ? adfToMarkdown(issue.fields.description) : jiraToMarkdown(issue.fields.description),
	},
	key: {
		toJira: () => null,
		fromJira: (issue) => issue.key,
	},
	parent_key: {
		toJira: () => null,
		fromJira: (issue) => (issue.fields.parent ? issue.fields.parent.key || '' : ''),
		jiraFieldName: 'parent',
	},
	self: {
		toJira: () => null,
		fromJira: (issue) => issue.self,
	},
	project: {
		toJira: (value) => ({ key: value }),
		fromJira: (issue) => (issue.fields.project ? issue.fields.project.key : ''),
	},
	issuetype: {
		toJira: (value) => ({ name: value }),
		fromJira: (issue) => (issue.fields.issuetype ? issue.fields.issuetype.name : ''),
	},
	priority: {
		toJira: (value) => ({ name: value }),
		fromJira: (issue) => (issue.fields.priority ? issue.fields.priority.name : ''),
	},
	status: {
		toJira: () => null,
		fromJira: (issue) => (issue.fields.status ? issue.fields.status.name : ''),
	},
	assignee: {
		toJira: (value, api_version) =>
			value === null || value === undefined || value === ''
				? null
				: api_version === '3'
					? { accountId: value }
					: { name: value },
		fromJira: (issue, api_version) =>
			issue.fields.assignee
				? ((api_version === '3' ? issue.fields.assignee.accountId : issue.fields.assignee.name) ?? '')
				: '',
	},
	reporter: {
		toJira: (value, api_version) =>
			value === null || value === undefined || value === ''
				? null
				: api_version === '3'
					? { accountId: value }
					: { name: value },
		fromJira: (issue, api_version) =>
			issue.fields.reporter
				? ((api_version === '3' ? issue.fields.reporter.accountId : issue.fields.reporter.name) ?? '')
				: '',
	},
	creator: {
		toJira: () => null,
		fromJira: (issue, api_version) =>
			issue.fields.creator
				? ((api_version === '3' ? issue.fields.creator.accountId : issue.fields.creator.name) ?? '')
				: '',
	},
	lastViewed: {
		toJira: () => null,
		fromJira: (issue) => issue.fields.lastViewed,
	},
	updated: {
		toJira: () => null,
		fromJira: (issue) => issue.fields.updated,
	},
	created: {
		toJira: () => null,
		fromJira: (issue) => issue.fields.created,
	},
	link: {
		toJira: () => null,
		fromJira: (issue) => issue.self.replace(/(\w+:\/\/\S+?)\/.*/, `$1/browse/${issue.key}`),
	},
	openLink: {
		toJira: () => null,
		fromJira: (issue) => issue.self.replace(/(\w+:\/\/\S+?)\/.*/, `[${issue.key}]($1/browse/${issue.key})`),
	},
	progress: {
		toJira: () => null,
		fromJira: (issue) => issue.fields.aggregateprogress.percent + '%',
	},
	comments: {
		toJira: () => null,
		fromJira: (issue, api_version) => {
			const comments = issue.fields.comment?.comments;
			if (!comments?.length) return '';
			return comments
				.map((c: any) => {
					const author = c.author?.displayName ?? 'Unknown';
					const date = c.created ? c.created.replace('T', ' ').substring(0, 19) : '';
					const body = api_version === '3' ? adfToMarkdown(c.body) : c.body;
					const calloutBody = body
						.split('\n')
						.map((l: string) => (l === '' ? '>' : `> ${l}`))
						.join('\n');
					return `> [!note]+ ${author} — ${date}\n> \n${calloutBody}`;
				})
				.join('\n\n');
		},
	},
};

if (builtinRevision)
	for (const [field, mapping] of Object.entries(obsidianJiraFieldMappings))
		for (const direction of ['fromJira', 'toJira'] as const)
			builtinSources.set(
				mapping[direction],
				JSON.stringify(['builtin-mapping-v1', builtinRevision, field, direction]),
			);
