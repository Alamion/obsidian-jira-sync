#!/usr/bin/env node
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FIXTURE_CONNECTIONS = ['a', 'b'].map((id) => ({
	connectionId: `fixture-${id}`,
	contextPath: `/jira-${id}`,
	apiVersion: id === 'a' ? '3' : '2',
	authMethod: id === 'a' ? 'bearer' : 'basic',
	apiToken: `fake-token-${id}`,
	email: `fixture-${id}@example.invalid`,
	username: `fixture-${id}`,
	password: `fake-password-${id}`,
	sessionCookie: `fake-session-${id}`,
	user: {
		...(id === 'a' ? { accountId: `account-${id}` } : {}),
		name: `fixture-${id}`,
		key: `user-${id}`,
		displayName: `Fixture ${id.toUpperCase()}`,
	},
}));
export const SAME_URL_ACCOUNT = {
	...structuredClone(FIXTURE_CONNECTIONS[0]),
	connectionId: 'fixture-a-other',
	apiToken: 'fake-token-a-other',
	username: 'fixture-a-other',
	email: 'fixture-a-other@example.invalid',
	password: 'fake-password-a-other',
	sessionCookie: 'fake-session-a-other',
	user: {
		accountId: 'account-a-other',
		name: 'fixture-a-other',
		key: 'user-a-other',
		displayName: 'Other account at A',
	},
};
const FAULTS = new Set([
	'committed-then-drop',
	'uncommitted-drop',
	'canonical-read-failure',
	'expired-auth',
	'write-204',
	'stale-workflow',
	'required-input',
	'reject-write',
	'rate-limit-read',
	'forbid-read',
	'missing-read',
	'slow-read',
	'rate-limit-session',
	'rate-limit-search',
	'slow-search',
]);
const statuses = [
	{ id: '1', name: 'To Do', statusCategory: { id: 2, key: 'new', name: 'To Do' } },
	{ id: '2', name: 'In Progress', statusCategory: { id: 4, key: 'indeterminate', name: 'In Progress' } },
	{ id: '3', name: 'Review', statusCategory: { id: 4, key: 'indeterminate', name: 'In Progress' } },
	{ id: '4', name: 'Done', statusCategory: { id: 3, key: 'done', name: 'Done' } },
];
const priorities = [
	{ id: '1', name: 'High' },
	{ id: '2', name: 'Medium' },
	{ id: '3', name: 'Low' },
];

export function assertLoopbackUrl(value) {
	const url = new URL(value);
	if (
		url.protocol !== 'http:' ||
		!['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ||
		url.username ||
		url.password ||
		url.search ||
		url.hash
	) {
		throw new Error('Only plain loopback HTTP fixture URLs are allowed');
	}
	return url;
}
let nextNumericIssueId = 100000;
function defaultIssue(key) {
	return {
		key,
		id: process.env.E2E_JIRA_NUMERIC_SELF === '1' ? String(nextNumericIssueId++) : key,
		fields: {
			summary: `Fixture ${key}`,
			status: structuredClone(statuses[0]),
			priority: structuredClone(priorities[1]),
			assignee: null,
			labels: [],
			issuetype: { id: '1', name: 'Task' },
			customfield_10001: null,
		},
	};
}
function editFields(connection) {
	return {
		priority: {
			required: false,
			name: 'Priority',
			schema: { type: 'priority', system: 'priority' },
			operations: ['set'],
			allowedValues: priorities,
		},
		assignee: {
			required: false,
			name: 'Assignee',
			schema: { type: 'user', system: 'assignee' },
			operations: ['set'],
		},
		customfield_10001: {
			required: false,
			name: 'Fixture scalar',
			schema: { type: 'string', custom: 'textfield' },
			operations: ['set'],
		},
		customfield_10002: {
			required: false,
			name: 'Fixture option',
			schema: { type: 'option' },
			operations: ['set'],
			allowedValues: [
				{ id: '10', value: 'Option A' },
				{ id: '20', value: 'Option B' },
			],
		},
		labels: { required: false, name: 'Labels', schema: { type: 'array', items: 'string' }, operations: ['set'] },
		...(connection.editFields ?? {}),
	};
}
function assignableUsers(connection) {
	const users = [
		connection.user,
		{
			...(connection.user.accountId ? { accountId: `${connection.user.accountId}-other` } : {}),
			name: `${connection.username}-other`,
			key: `${connection.user.key}-other`,
			displayName: 'Other fixture user',
		},
		...[...connection.issues.values()].map((issue) => issue.fields.assignee).filter(Boolean),
	];
	return [...new Map(users.map((user) => [user.accountId ?? user.key ?? user.name, user])).values()];
}
async function readJson(request) {
	let size = 0;
	const parts = [];
	for await (const part of request) {
		size += part.length;
		if (size > 1024 * 1024) throw new Error('Request too large');
		parts.push(part);
	}
	return JSON.parse(Buffer.concat(parts).toString() || '{}');
}
function reply(response, status, body, headers = {}) {
	response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
	response.end(status === 204 ? undefined : JSON.stringify(body));
}

/** Start an isolated in-memory Jira; controls never enter the request ledger. */
export async function startFakeJira({
	host = '127.0.0.1',
	port = 0,
	latencyMs = 0,
	issues = {},
	ledgerPath,
	workflowProfile = 'legacy',
} = {}) {
	if (!['legacy', 'v2'].includes(workflowProfile)) throw new Error('Unknown workflow profile');
	if (host !== '127.0.0.1') throw new Error('Fake Jira must bind 127.0.0.1 only');
	if (!Number.isInteger(Number(port)) || Number(port) < 0 || Number(port) > 65535) throw new Error('Invalid port');
	if (!Number.isFinite(latencyMs) || latencyMs < 0) throw new Error('Invalid latency');
	const connections = [...FIXTURE_CONNECTIONS, SAME_URL_ACCOUNT].map((fixture) => ({
		...structuredClone(fixture),
		issues: new Map(
			Object.entries(issues[fixture.connectionId] ?? issues[fixture.contextPath] ?? {}).map(([key, issue]) => [
				key,
				structuredClone(issue),
			]),
		),
		faults: [],
		canonicalFailures: new Set(),
		offline: false,
	}));
	if (Object.keys(issues).length === 0) {
		for (const connection of connections) connection.issues.set('BOARD-1', defaultIssue('BOARD-1'));
	}
	const ledger = [];
	let acceptanceLedger = false;
	let ledgerWrite = Promise.resolve();
	let ledgerError;
	function record(method, path, issueKey = null, fields = [], evidence = {}) {
		const entry = { method, path, issueKey, fields, ...(acceptanceLedger ? evidence : {}) };
		ledger.push(entry);
		if (ledgerPath) {
			const snapshot = JSON.stringify(ledger, null, 2);
			ledgerWrite = ledgerWrite
				.then(async () => {
					await mkdir(dirname(ledgerPath), { recursive: true });
					await writeFile(ledgerPath, snapshot);
				})
				.catch((error) => {
					ledgerError = error;
				});
		}
		return entry;
	}
	function scoped(contextPath, connectionId) {
		const connection = connections.find(
			(item) => item.contextPath === contextPath && (!connectionId || item.connectionId === connectionId),
		);
		if (!connection) throw new Error('Unknown fixture context');
		return connection;
	}
	function injectFault({ contextPath = '/jira-a', connectionId, issueKey, kind }) {
		if (!FAULTS.has(kind) || (issueKey !== undefined && !/^[A-Z][A-Z0-9_]*-\d+$/.test(issueKey)))
			throw new Error('Invalid fault');
		scoped(contextPath, connectionId).faults.push({ issueKey, kind });
	}
	function take(connection, issueKey, kinds) {
		const index = connection.faults.findIndex(
			(fault) => (!fault.issueKey || fault.issueKey === issueKey) && kinds.includes(fault.kind),
		);
		return index < 0 ? null : connection.faults.splice(index, 1)[0].kind;
	}
	async function handle(request, response) {
		const url = new URL(request.url, 'http://127.0.0.1');
		const method = request.method;
		if (url.pathname.startsWith('/__')) {
			if (method === 'GET' && url.pathname === '/__health')
				return reply(response, 200, { ready: true, latencyMs });
			if (method === 'GET' && url.pathname === '/__ledger') return reply(response, 200, ledger);
			if (method === 'POST' && url.pathname === '/__control') {
				const control = await readJson(request);
				if (control.action === 'fault') injectFault(control);
				else if (control.action === 'acceptance-ledger') acceptanceLedger = control.value === true;
				else if (control.action === 'offline')
					scoped(control.contextPath, control.connectionId).offline = Boolean(control.value);
				else if (control.action === 'seed-issue') {
					const connection = scoped(control.contextPath, control.connectionId);
					if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(control.issueKey) || connection.issues.has(control.issueKey))
						return reply(response, 400, { error: 'Invalid or existing fixture key' });
					connection.issues.set(control.issueKey, defaultIssue(control.issueKey));
				} else if (control.action === 'patch-issue') {
					const connection = scoped(control.contextPath, control.connectionId);
					const issue = connection.issues.get(control.issueKey);
					if (!issue || !control.fields || typeof control.fields !== 'object')
						return reply(response, 400, { error: 'Unknown fixture issue' });
					Object.assign(issue.fields, structuredClone(control.fields));
				} else if (control.action === 'patch-workflow') {
					const issue = scoped(control.contextPath, control.connectionId).issues.get(control.issueKey);
					if (!issue || !Array.isArray(control.transitions))
						return reply(response, 400, { error: 'Invalid workflow' });
					issue.transitions = structuredClone(control.transitions);
				} else return reply(response, 400, { error: 'Unknown control' });
				return reply(response, 200, { ok: true });
			}
			return reply(response, 404, { error: 'Unknown control endpoint' });
		}
		const match =
			/^(\/jira-[ab])\/rest\/(?:api\/([23])\/(myself|search(?:\/jql|\/approximate-count)?|workflowscheme\/project|workflow\/search|user\/(?:assignable\/search|search)|project(?:\/search|\/\d+\/statuses)?|issue\/createmeta\/(?:\d+|CREATE)\/issuetypes(?:\/\d+)?|issue|issue\/([A-Z][A-Z0-9_]*-\d+)(?:\/(transitions|editmeta))?)|auth\/1\/(session))$/.exec(
				url.pathname,
			);
		if (!match) {
			record(['GET', 'POST', 'PUT', 'DELETE'].includes(method) ? method : 'OTHER', '/unknown');
			return reply(response, 404, { errorMessages: ['Unknown fixture endpoint'] });
		}
		const [, contextPath, version, resource, issueKey, subresource, session] = match;
		let body = {};
		if (method === 'POST' || method === 'PUT') body = await readJson(request);
		const authorizedFor = (candidate) =>
			request.headers.authorization === `Bearer ${candidate.apiToken}` ||
			request.headers.authorization ===
				`Basic ${Buffer.from(`${candidate.email}:${candidate.apiToken}`).toString('base64')}` ||
			(request.headers.cookie ?? '')
				.split(';')
				.some((cookie) => cookie.trim() === `JSESSIONID=${candidate.sessionCookie}`);
		const connection =
			connections.find(
				(candidate) =>
					candidate.contextPath === contextPath &&
					(session && method === 'POST'
						? body.username === candidate.username && body.password === candidate.password
						: authorizedFor(candidate)),
			) ?? scoped(contextPath);
		const changedFields = method === 'POST' && subresource === 'transitions' ? ['status'] : [];
		if ((method === 'POST' || method === 'PUT') && !session) changedFields.push(...Object.keys(body.fields ?? {}));
		const fields = [
			...new Set(
				changedFields.map((field) => (/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(field) ? field : '<invalid-field>')),
			),
		];
		// Opt-in acceptance evidence contains only known fixture identities/values, never arbitrary bodies or headers.
		let payload = null;
		if (method === 'POST' && subresource === 'transitions') {
			if (
				Object.keys(body).join() === 'transition' &&
				Object.keys(body.transition ?? {}).join() === 'id' &&
				['to-1', 'to-2', 'to-3', 'to-4', 'done-one', 'done-two'].includes(body.transition.id)
			)
				payload = { transition: { id: body.transition.id } };
		} else if (method === 'PUT' && Object.keys(body).join() === 'fields' && fields.length === 1) {
			const field = fields[0],
				value = body.fields[field];
			if (
				['priority', 'assignee'].includes(field) &&
				(value === null ||
					(Object.keys(value ?? {}).join() === 'id' && ['1', '2', '3'].includes(value.id)) ||
					(Object.keys(value ?? {}).join() === 'accountId' &&
						['account-a', 'account-a-other'].includes(value.accountId)) ||
					(Object.keys(value ?? {}).join() === 'name' && value.name === 'fixture-b'))
			)
				payload = { fields: { [field]: value } };
		}
		record(method, url.pathname, issueKey ?? null, fields, {
			connectionId: connection.connectionId,
			startedAt: Date.now(),
			requestedFields: (url.searchParams.get('fields') ?? '')
				.split(',')
				.filter((field) =>
					[
						'*all',
						'status',
						'summary',
						'priority',
						'assignee',
						'key',
						'updated',
						'customfield_10001',
					].includes(field),
				),
			...((method === 'POST' || method === 'PUT') && !session ? { payload: payload ?? '<redacted>' } : {}),
		});
		if (latencyMs) await new Promise((resolveDelay) => setTimeout(resolveDelay, latencyMs));
		if (connection.offline) {
			request.socket.destroy();
			return;
		}
		if (take(connection, issueKey, ['expired-auth']))
			return reply(response, 401, { errorMessages: ['Fixture authentication expired'] });
		if (session && method === 'POST') {
			if (body.username !== connection.username || body.password !== connection.password)
				return reply(response, 401, { errorMessages: ['Fixture authentication failed'] });
			if (take(connection, undefined, ['rate-limit-session']))
				return reply(response, 429, { errorMessages: ['Fixture login paused'] }, { 'Retry-After': '1200' });
			return reply(response, 200, { session: { name: 'JSESSIONID', value: connection.sessionCookie } });
		}
		const authorized = authorizedFor(connection);
		if (!authorized) return reply(response, 401, { errorMessages: ['Fixture authentication failed'] });
		if (session && method === 'GET') return reply(response, 200, connection.user);
		if (!version) return reply(response, 405, { errorMessages: ['Unsupported method'] });
		if (resource === 'myself' && method === 'GET') return reply(response, 200, connection.user);
		if (['search', 'search/jql', 'search/approximate-count'].includes(resource) && method === 'POST') {
			if (take(connection, undefined, ['slow-search'])) await new Promise((resolve) => setTimeout(resolve, 1500));
			if (take(connection, undefined, ['rate-limit-search']))
				return reply(response, 429, { errorMessages: ['Fixture search paused'] }, { 'Retry-After': '1200' });
			if (body.jql === 'project = JQLOVERSIZE') {
				if (resource === 'search/approximate-count') return reply(response, 200, { count: 1001 });
				const start = Number(body.startAt ?? body.nextPageToken ?? 0),
					end = Math.min(start + (body.maxResults ?? 100), 1001);
				const issues = Array.from({ length: Math.max(0, end - start) }, (_, i) => ({
					key: 'JQLOVERSIZE-' + (start + i + 1),
					fields: {},
				}));
				return reply(
					response,
					200,
					resource === 'search/jql'
						? { issues, isLast: end === 1001, ...(end < 1001 ? { nextPageToken: String(end) } : {}) }
						: { issues, startAt: start, total: 1001 },
				);
			}
			const query = /^key\s*=\s*"?([A-Z][A-Z0-9_]*-\d+)"?$/.exec(body.jql ?? '');
			if (!query) return reply(response, 400, { errorMessages: ['Unsupported fixture search'] });
			const found = connection.issues.get(query[1]);
			if (resource === 'search/approximate-count') return reply(response, 200, { count: found ? 1 : 0 });
			// Jira Server drops the whole `fields` property when no real issue field is
			// requested (for example only the pseudo-field `key`). Mirror that shape so
			// key-only callers are exercised against the real response, not a richer one.
			const keyOnlySearch =
				Array.isArray(body.fields) && body.fields.length > 0 && body.fields.every((field) => field === 'key');
			const issues = found
				? [
						{
							...found,
							key: query[1],
							...(keyOnlySearch ? { fields: undefined } : {}),
							self: `${baseUrl}${contextPath}/rest/api/${version}/issue/${process.env.E2E_JIRA_NUMERIC_SELF === '1' ? found.id : query[1]}`,
						},
					]
				: [];
			return reply(
				response,
				200,
				resource === 'search/jql' ? { issues, isLast: true } : { issues, startAt: 0, total: issues.length },
			);
		}
		if (resource === 'search' && method === 'GET') {
			const query = /^key in \((("[A-Za-z][A-Za-z0-9_]*-\d+"[,]?)*)\) ORDER BY key ASC$/.exec(
				url.searchParams.get('jql') ?? '',
			);
			if (!query || url.searchParams.get('fields') !== 'updated')
				return reply(response, 400, { errorMessages: ['Unsupported fixture search'] });
			const keys = JSON.parse('[' + query[1] + ']');
			const results = keys
				.filter((key) => connection.issues.has(key))
				.map((key) => ({
					key,
					fields: { updated: connection.issues.get(key).fields.updated },
				}));
			const startAt = Number(url.searchParams.get('startAt') ?? 0);
			const maxResults = Math.min(3, Number(url.searchParams.get('maxResults') ?? 3));
			return reply(response, 200, {
				startAt,
				total: results.length,
				issues: results.slice(startAt, startAt + maxResults),
			});
		}
		if (['user/assignable/search', 'user/search'].includes(resource) && method === 'GET') {
			const query = (url.searchParams.get('query') ?? url.searchParams.get('username') ?? '').toLowerCase();
			const users = assignableUsers(connection);
			return reply(
				response,
				200,
				users.filter((user) =>
					[user.name, user.displayName, user.accountId].some(
						(value) => typeof value === 'string' && value.toLowerCase().includes(query),
					),
				),
			);
		}
		if (method === 'GET' && resource === 'workflowscheme/project') {
			return reply(response, version === '3' ? 200 : 404, {
				values: [
					{
						projectIds: ['100'],
						workflowScheme: {
							defaultWorkflow: 'Other workflow',
							issueTypeMappings: { 200: 'Creation workflow' },
						},
					},
				],
			});
		}
		if (method === 'GET' && resource === 'workflow/search') {
			return reply(response, version === '3' ? 200 : 404, {
				startAt: 0,
				total: 1,
				isLast: true,
				values: [
					{
						id: { name: 'Creation workflow' },
						transitions: [
							{ type: 'directed', from: ['1'], to: '2' },
							{ type: 'initial', from: [], to: '1' },
						],
					},
				],
			});
		}
		if (method === 'GET' && ['project', 'project/search'].includes(resource)) {
			const values = [{ id: '100', name: 'Creation fixture', key: 'CREATE' }];
			return reply(
				response,
				200,
				resource === 'project' ? values : { startAt: 0, total: 1, values, isLast: true },
			);
		}
		if (method === 'GET' && resource === 'project/100/statuses')
			return reply(response, 200, [{ id: '200', name: 'Task', statuses }]);
		if (method === 'GET' && resource === 'issue/createmeta/CREATE/issuetypes') {
			const types = [{ id: '200', name: 'Task' }];
			return reply(response, 200, version === '3' ? { issueTypes: types } : { values: types });
		}
		if (method === 'GET' && resource === 'issue/createmeta/100/issuetypes')
			return reply(response, 200, {
				startAt: 0,
				total: 1,
				issueTypes: [{ id: '200', name: 'Task', subtask: false }],
			});
		if (method === 'GET' && resource === 'issue/createmeta/100/issuetypes/200') {
			const all = [
				{ fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string' } },
				...(version === '2'
					? [{ fieldId: 'reporter', name: 'Reporter', required: true, schema: { type: 'user' } }]
					: []),
				{ fieldId: 'description', name: 'Description', required: false, schema: { type: 'string' } },
				{ fieldId: 'customfield_1', name: 'Smoke number', required: false, schema: { type: 'number' } },
				{
					fieldId: 'priority',
					name: 'Priority',
					required: false,
					schema: { type: 'priority' },
					allowedValues: [
						{ id: '3', name: 'Medium' },
						{ id: '1', name: 'Highest' },
					],
				},
			];
			const startAt = Number(url.searchParams.get('startAt') ?? 0),
				values = all.slice(startAt, startAt + 2);
			return reply(response, 200, { startAt, total: all.length, values });
		}
		if (resource === 'issue' && method === 'POST') {
			const ordinary = body.fields?.project?.key === 'CREATE' && body.fields?.issuetype?.name === 'Task';
			if (
				!body.fields?.summary ||
				(!ordinary && (body.fields.project?.id !== '100' || body.fields.issuetype?.id !== '200')) ||
				body.fields.status !== undefined ||
				body.fields.reporter !== undefined
			)
				return reply(response, 400, { errorMessages: ['Invalid fixture create fields'] });
			const key = `CREATE-${connection.issues.size + 1}`;
			const fault = take(connection, undefined, ['committed-then-drop', 'uncommitted-drop', 'reject-write']);
			if (fault === 'reject-write') return reply(response, 400, { errorMessages: ['Fixture rejected create'] });
			if (fault !== 'uncommitted-drop')
				connection.issues.set(key, {
					key,
					fields: {
						...structuredClone(body.fields),
						...(ordinary
							? {
									issuelinks: [
										{ type: { id: '100', name: 'Relates' }, outwardIssue: { key: 'ANA-201' } },
									],
								}
							: {}),
						reporter: structuredClone(connection.user),
						project: { id: '100' },
						issuetype: { id: '200', name: 'Task' },
						status: statuses[0],
					},
				});
			if (fault === 'committed-then-drop' || fault === 'uncommitted-drop') {
				request.socket.destroy();
				return;
			}
			return reply(response, 201, { key, id: String(connection.issues.size) });
		}
		const issue = connection.issues.get(issueKey);
		if (!issue) return reply(response, 404, { errorMessages: ['Fixture issue missing'] });
		const offers =
			issue.transitions ??
			(workflowProfile === 'v2'
				? statuses.map((status, index) => ({
						...status,
						id: `${connection.contextPath.slice(-1)}-${['new', 'doing', 'review', 'done'][index]}`,
					}))
				: statuses
			)
				.filter((status) => status.id !== issue.fields.status?.id)
				.filter(
					(status) =>
						workflowProfile !== 'v2' || issue.fields.issuetype?.name !== 'Bug' || status.name !== 'Review',
				)
				.map((to) => ({
					id: `to-${to.id}`,
					name: `Move to ${to.name}`,
					to,
					hasScreen: false,
					fields: {},
				}));
		if (method === 'GET') {
			const readFault =
				!subresource &&
				take(connection, issueKey, ['rate-limit-read', 'forbid-read', 'missing-read', 'slow-read']);
			if (readFault === 'rate-limit-read')
				return reply(response, 429, { errorMessages: ['Fixture read paused'] }, { 'Retry-After': '1200' });
			if (readFault === 'forbid-read') return reply(response, 403, { errorMessages: ['Fixture read forbidden'] });
			if (readFault === 'missing-read')
				return reply(response, 404, { errorMessages: ['Fixture issue unavailable'] });
			if (readFault === 'slow-read') await new Promise((resolve) => setTimeout(resolve, 21000));
			if (subresource === 'transitions') return reply(response, 200, { transitions: offers });
			if (subresource === 'editmeta')
				return reply(response, 200, { fields: issue.editFields ?? editFields(connection) });
			if (connection.canonicalFailures.delete(issueKey))
				return reply(response, 503, { errorMessages: ['Fixture canonical read unavailable'] });
			const selected = url.searchParams.get('fields');
			const result = {
				...structuredClone(issue),
				self: `${baseUrl}${contextPath}/rest/api/${version}/issue/${process.env.E2E_JIRA_NUMERIC_SELF === '1' ? issue.id : issueKey}`,
			};
			delete result.transitions;
			delete result.editFields;
			if (selected && selected !== '*all')
				result.fields = Object.fromEntries(
					Object.entries(result.fields).filter(([field]) => selected.split(',').includes(field)),
				);
			return reply(response, 200, result);
		}
		const transitionWrite = method === 'POST' && subresource === 'transitions';
		const fieldWrite = method === 'PUT' && !subresource;
		if (!transitionWrite && !fieldWrite) return reply(response, 405, { errorMessages: ['Unsupported method'] });
		const fault = take(
			connection,
			issueKey,
			[...FAULTS].filter((kind) => kind !== 'expired-auth'),
		);
		if (fault === 'stale-workflow' || fault === 'reject-write')
			return reply(response, 409, { errorMessages: ['Fixture workflow changed or permission denied'] });
		if (fault === 'required-input')
			return reply(response, 400, { errors: { resolution: 'Resolution is required' } });
		let patch;
		if (transitionWrite) {
			const transition = offers.find((offer) => offer.id === body.transition?.id);
			if (
				!transition ||
				Object.keys(body).some((key) => !['transition', 'fields'].includes(key)) ||
				Object.keys(body.transition).join() !== 'id'
			)
				return reply(response, 400, { errorMessages: ['Transition-only payload required'] });
			const required = Object.entries(transition.fields ?? {}).filter(([, metadata]) => metadata.required);
			const missing = required.filter(
				([field]) =>
					body.fields?.[field] === undefined || body.fields[field] === null || body.fields[field] === '',
			);
			if (missing.length)
				return reply(response, 400, {
					errors: Object.fromEntries(missing.map(([field]) => [field, 'Required input'])),
				});
			if (
				Object.keys(body.fields ?? {}).some((field) => !transition.fields?.[field]?.operations?.includes('set'))
			)
				return reply(response, 400, { errorMessages: ['Field not on transition screen'] });
			patch = { ...structuredClone(body.fields ?? {}), status: structuredClone(transition.to) };
		} else {
			const keys = Object.keys(body.fields ?? {});
			const metadata = issue.editFields ?? editFields(connection);
			const field = keys[0];
			const value = body.fields?.[field];
			if (
				Object.keys(body).join() !== 'fields' ||
				keys.length !== 1 ||
				!['priority', 'assignee', 'customfield_10001', 'customfield_10002'].includes(field) ||
				!metadata[field]?.operations?.includes('set') ||
				(value === null && metadata[field].required)
			)
				return reply(response, 400, { errorMessages: ['Exactly one supported editable field required'] });
			if (value !== null && field === 'priority' && !priorities.some((priority) => priority.id === value?.id))
				return reply(response, 400, { errors: { priority: 'Unknown priority' } });
			if (
				value !== null &&
				field === 'assignee' &&
				(contextPath === '/jira-a' ? !value?.accountId : !value?.name && !value?.key)
			)
				return reply(response, 400, { errors: { assignee: 'Canonical identity required' } });
			if (value !== null && field === 'customfield_10001' && typeof value !== 'string')
				return reply(response, 400, { errors: { customfield_10001: 'String required' } });
			if (
				value !== null &&
				field === 'customfield_10002' &&
				!metadata[field].allowedValues.some((option) => option.id === value?.id)
			)
				return reply(response, 400, { errors: { customfield_10002: 'Unknown option' } });
			let canonical = value;
			if (value !== null && field === 'assignee') {
				canonical = assignableUsers(connection).find((user) =>
					contextPath === '/jira-a'
						? user.accountId === value.accountId
						: user.name === value.name || user.key === value.key,
				);
				if (!canonical) return reply(response, 400, { errors: { assignee: 'Unknown assignable user' } });
			}
			if (value !== null && field === 'priority')
				canonical = priorities.find((priority) => priority.id === value.id);
			if (value !== null && field === 'customfield_10002')
				canonical = metadata[field].allowedValues.find((option) => option.id === value.id);
			patch = { [field]: structuredClone(canonical) };
		}
		if (fault === 'uncommitted-drop') {
			request.socket.destroy();
			return;
		}
		Object.assign(issue.fields, patch);
		if (fault === 'canonical-read-failure') connection.canonicalFailures.add(issueKey);
		if (fault === 'committed-then-drop') {
			request.socket.destroy();
			return;
		}
		return reply(response, 204);
	}
	const server = http.createServer((request, response) => {
		handle(request, response).catch(() => {
			if (!response.headersSent && !response.destroyed)
				reply(response, 400, { errorMessages: ['Invalid fixture request'] });
		});
	});
	await new Promise((resolveListen, reject) => {
		server.once('error', reject);
		server.listen(Number(port), host, resolveListen);
	});
	const baseUrl = `http://127.0.0.1:${server.address().port}`;
	if (ledgerPath) {
		try {
			await mkdir(dirname(ledgerPath), { recursive: true });
			await writeFile(ledgerPath, '[]');
		} catch (error) {
			await new Promise((done) => server.close(done));
			throw error;
		}
	}
	return {
		server,
		baseUrl,
		ledger,
		connections,
		injectFault,
		close: async () => {
			await new Promise((resolveClose, reject) => {
				server.close((error) => (error ? reject(error) : resolveClose()));
				server.closeAllConnections();
			});
			await ledgerWrite;
			if (ledgerError) throw new Error('Fixture ledger persistence failed');
		},
	};
}

async function main() {
	const args = process.argv.slice(2);
	const options = {};
	for (let index = 0; index < args.length; index += 2) {
		if (
			!['--host', '--port', '--latency', '--fixtures', '--ledger', '--ready'].includes(args[index]) ||
			!args[index + 1]
		)
			throw new Error('Invalid fake Jira CLI arguments');
		options[args[index].slice(2)] = args[index + 1];
	}
	const fixture = options.fixtures ? JSON.parse(await readFile(options.fixtures, 'utf8')) : {};
	const fake = await startFakeJira({
		host: options.host,
		port: Number(options.port ?? 0),
		latencyMs: Number(options.latency ?? 0),
		issues: fixture.issues,
		ledgerPath: options.ledger,
	});
	try {
		if (options.ready) await writeFile(options.ready, JSON.stringify({ baseUrl: fake.baseUrl }));
	} catch (error) {
		await fake.close();
		throw error;
	}
	console.log(`Fake Jira ready at ${fake.baseUrl}`);
	for (const signal of ['SIGINT', 'SIGTERM'])
		process.once(signal, () => {
			fake.close().then(
				() => process.exit(0),
				() => process.exit(1),
			);
		});
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	main().catch(() => {
		console.error('Fake Jira startup failed (check fixture paths and loopback configuration)');
		process.exitCode = 1;
	});
}
