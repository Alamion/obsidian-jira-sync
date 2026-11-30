export interface JiraProject {
	id: string;
	name: string;
}

export interface JiraIssueType {
	name: string;
}

export interface JiraTransitionType {
	id: string;
	action: string;
	status: string;
}

export interface JiraUser {
	name?: string;
	accountId?: string;
	displayName?: string;
}

export interface JiraIssue {
	key: string;
	self: string;
	fields: {
		summary: string;
		description: string | null;
		priority: {
			name: string;
		};
		status: {
			name: string;
		};
		project: {
			key: string;
		};
		issuetype: {
			name: string;
		};
		assignee: JiraUser | null;
		reporter: JiraUser | null;
		creator?: JiraUser | null;
		[key: string]: any;
	};
	[key: string]: any;
}
