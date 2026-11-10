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
		accountId: `account-${id}`,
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
function defaultIssue(key) {
	return {
		key,
		id: key,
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
			accountId: `${connection.user.accountId}-other`,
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
function reply(response, status, body) {
	response.writeHead(status, { 'Content-Type': 'application/json' });
	response.end(status === 204 ? undefined : JSON.stringify(body));
}

/** Start an isolated in-memory Jira; controls never enter the request ledger. */
export async function startFakeJira({ host = '127.0.0.1', port = 0, latencyMs = 0, issues = {}, ledgerPath } = {}) {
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
	let ledgerWrite = Promise.resolve();
	let ledgerError;
	function record(method, path, issueKey = null, fields = []) {
		ledger.push({ method, path, issueKey, fields });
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
				else if (control.action === 'offline')
					scoped(control.contextPath, control.connectionId).offline = Boolean(control.value);
				else if (control.action === 'patch-issue') {
					const connection = scoped(control.contextPath, control.connectionId);
					const issue = connection.issues.get(control.issueKey);
					if (!issue || !control.fields || typeof control.fields !== 'object')
						return reply(response, 400, { error: 'Unknown fixture issue' });
					Object.assign(issue.fields, structuredClone(control.fields));
				} else return reply(response, 400, { error: 'Unknown control' });
				return reply(response, 200, { ok: true });
			}
			return reply(response, 404, { error: 'Unknown control endpoint' });
		}
		const match =
			/^(\/jira-[ab])\/rest\/(?:api\/([23])\/(myself|user\/assignable\/search|issue\/([A-Z][A-Z0-9_]*-\d+)(?:\/(transitions|editmeta))?)|auth\/1\/(session))$/.exec(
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
		record(method, url.pathname, issueKey ?? null, fields);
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
			return reply(response, 200, { session: { name: 'JSESSIONID', value: connection.sessionCookie } });
		}
		const authorized = authorizedFor(connection);
		if (!authorized) return reply(response, 401, { errorMessages: ['Fixture authentication failed'] });
		if (session && method === 'GET') return reply(response, 200, connection.user);
		if (!version) return reply(response, 405, { errorMessages: ['Unsupported method'] });
		if (resource === 'myself' && method === 'GET') return reply(response, 200, connection.user);
		if (resource === 'user/assignable/search' && method === 'GET') {
			const query = (url.searchParams.get('query') ?? url.searchParams.get('username') ?? '').toLowerCase();
			const users = assignableUsers(connection);
			return reply(
				response,
				200,
				users.filter((user) =>
					[user.name, user.displayName, user.accountId].some((value) => value.toLowerCase().includes(query)),
				),
			);
		}
		const issue = connection.issues.get(issueKey);
		if (!issue) return reply(response, 404, { errorMessages: ['Fixture issue missing'] });
		const offers =
			issue.transitions ??
			statuses
				.filter((status) => status.id !== issue.fields.status?.id)
				.map((to) => ({
					id: `to-${to.id}`,
					name: `Move to ${to.name}`,
					to,
					hasScreen: false,
					fields: {},
				}));
		if (method === 'GET') {
			if (subresource === 'transitions') return reply(response, 200, { transitions: offers });
			if (subresource === 'editmeta')
				return reply(response, 200, { fields: issue.editFields ?? editFields(connection) });
			if (connection.canonicalFailures.delete(issueKey))
				return reply(response, 503, { errorMessages: ['Fixture canonical read unavailable'] });
			const selected = url.searchParams.get('fields');
			const result = {
				...structuredClone(issue),
				self: `${baseUrl}${contextPath}/rest/api/${version}/issue/${issueKey}`,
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
				Object.keys(body).join() !== 'transition' ||
				Object.keys(body.transition).join() !== 'id'
			)
				return reply(response, 400, { errorMessages: ['Transition-only payload required'] });
			const required = Object.entries(transition.fields ?? {}).filter(([, metadata]) => metadata.required);
			if (required.length)
				return reply(response, 400, {
					errors: Object.fromEntries(required.map(([field]) => [field, 'Required input'])),
				});
			patch = { status: structuredClone(transition.to) };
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
