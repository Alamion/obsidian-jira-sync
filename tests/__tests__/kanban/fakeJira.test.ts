// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXTURE_CONNECTIONS, SAME_URL_ACCOUNT, startFakeJira } from '../../e2e/fake-jira.mjs';

let fake: Awaited<ReturnType<typeof startFakeJira>>;
let scratch: string;

function request(connectionIndex: number, path: string, method = 'GET', body?: unknown, authorization?: string) {
	const connection = FIXTURE_CONNECTIONS[connectionIndex];
	return fetch(`${fake.baseUrl}${connection.contextPath}/rest/api/${connection.apiVersion}${path}`, {
		method,
		headers: {
			Authorization: authorization ?? `Bearer ${connection.apiToken}`,
			'Content-Type': 'application/json',
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

beforeEach(async () => {
	scratch = await mkdtemp(join(tmpdir(), 'jira-foundation-'));
	fake = await startFakeJira({ ledgerPath: join(scratch, 'ledger.json') });
});

afterEach(async () => {
	if (fake?.server.listening) await fake.close();
	await rm(scratch, { recursive: true, force: true });
});

describe('shared fake Jira HTTP contract', () => {
	it('offers connection-scoped V2 status IDs, issue-type routes and mutable workflows', async () => {
		await fake.close();
		fake = await startFakeJira({
			workflowProfile: 'v2',
			issues: {
				'/jira-a': {
					'V2-1': {
						key: 'V2-1',
						fields: { status: { id: 'a-new', name: 'To Do' }, issuetype: { name: 'Task' } },
					},
					'V2-2': {
						key: 'V2-2',
						fields: { status: { id: 'a-new', name: 'To Do' }, issuetype: { name: 'Bug' } },
					},
				},
				'/jira-b': {
					'V2-1': {
						key: 'V2-1',
						fields: { status: { id: 'b-new', name: 'To Do' }, issuetype: { name: 'Task' } },
					},
				},
			},
		});
		const a = (await (await request(0, '/issue/V2-1/transitions')).json()).transitions;
		const b = (await (await request(1, '/issue/V2-1/transitions')).json()).transitions;
		const bug = (await (await request(0, '/issue/V2-2/transitions')).json()).transitions;
		expect(a.map((offer: { to: { name: string } }) => offer.to.name)).toEqual(
			b.map((offer: { to: { name: string } }) => offer.to.name),
		);
		expect(a[0].to.id).not.toBe(b[0].to.id);
		expect(bug.length).toBeLessThan(a.length);
		const changed = await fetch(`${fake.baseUrl}/__control`, {
			method: 'POST',
			body: JSON.stringify({
				action: 'patch-workflow',
				contextPath: '/jira-a',
				issueKey: 'V2-1',
				transitions: [a[0]],
			}),
		});
		expect(changed.ok).toBe(true);
		expect((await (await request(0, '/issue/V2-1/transitions')).json()).transitions).toEqual([a[0]]);
		expect((await request(0, '/issue/V2-1/transitions', 'POST', { transition: { id: a[0].id } })).status).toBe(204);
		expect((await (await request(0, '/issue/V2-1')).json()).fields.status).toEqual(a[0].to);
		expect((await (await request(1, '/issue/V2-1')).json()).fields.status.id).toBe('b-new');
	});
	it('returns distinct Cloud and Server identities from assignable-user searches', async () => {
		for (const [index, connection] of FIXTURE_CONNECTIONS.entries()) {
			const parameter = index === 0 ? 'query' : 'username';
			const response = await request(index, `/user/assignable/search?${parameter}=${connection.username}`);
			expect(response.status).toBe(200);
			const users = await response.json();
			expect(users).toContainEqual(connection.user);
			if (index === 0) expect(users.every((user: { accountId?: string }) => !!user.accountId)).toBe(true);
			else expect(users.every((user: { accountId?: string }) => user.accountId === undefined)).toBe(true);
		}
	});
	it('scopes bearer, basic and session auth to exact context paths and distinguishes accounts on one URL', async () => {
		for (const [index, connection] of FIXTURE_CONNECTIONS.entries()) {
			const bearer = await request(index, '/myself');
			expect(bearer.status).toBe(200);
			expect(await bearer.json()).toEqual(connection.user);
			const basic = `Basic ${Buffer.from(`${connection.email}:${connection.apiToken}`).toString('base64')}`;
			expect(await (await request(index, '/myself', 'GET', undefined, basic)).json()).toEqual(connection.user);
			expect(
				(await request(index, '/myself', 'GET', undefined, `Bearer ${FIXTURE_CONNECTIONS[1 - index].apiToken}`))
					.status,
			).toBe(401);
			const session = await fetch(`${fake.baseUrl}${connection.contextPath}/rest/auth/1/session`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ username: connection.username, password: connection.password }),
			});
			expect(session.status).toBe(200);
			const cookie = await session.json();
			const myself = await fetch(
				`${fake.baseUrl}${connection.contextPath}/rest/api/${connection.apiVersion}/myself`,
				{
					headers: { Cookie: `${cookie.session.name}=${cookie.session.value}` },
				},
			);
			expect(await myself.json()).toEqual(connection.user);
		}
		expect(
			await (await request(0, '/myself', 'GET', undefined, `Bearer ${SAME_URL_ACCOUNT.apiToken}`)).json(),
		).toEqual(SAME_URL_ACCOUNT.user);
		expect((await fetch(`${fake.baseUrl}/rest/api/3/myself`)).status).toBe(404);
		expect((await fetch(`${fake.baseUrl}/jira-a-extra/rest/api/3/myself`)).status).toBe(404);
		fake.injectFault({ kind: 'expired-auth', contextPath: '/jira-a' });
		expect((await request(0, '/myself')).status).toBe(401);
		expect((await request(0, '/myself')).status).toBe(200);
	});

	it('commits a transition and one-field PUT with empty 204 bodies, canonical readback and isolated same-key issues', async () => {
		const before = await (await request(0, '/issue/BOARD-1')).json();
		const transition = await request(0, '/issue/BOARD-1/transitions', 'POST', { transition: { id: 'to-4' } });
		expect(transition.status).toBe(204);
		expect(await transition.text()).toBe('');
		const afterTransition = await (await request(0, '/issue/BOARD-1')).json();
		expect(afterTransition.fields.status).toMatchObject({ id: '4', name: 'Done' });
		expect(afterTransition.fields).toEqual({ ...before.fields, status: afterTransition.fields.status });
		const update = await request(0, '/issue/BOARD-1', 'PUT', { fields: { priority: { id: '1' } } });
		expect(update.status).toBe(204);
		expect(await update.text()).toBe('');
		const afterUpdate = await (await request(0, '/issue/BOARD-1')).json();
		expect(afterUpdate.fields.priority).toEqual({ id: '1', name: 'High' });
		expect(afterUpdate.fields).toEqual({ ...afterTransition.fields, priority: afterUpdate.fields.priority });
		const other = await (await request(1, '/issue/BOARD-1')).json();
		expect(other.fields.status.id).toBe('1');
		expect(other.fields.priority.id).toBe('2');
		const sameUrlOther = await (
			await request(0, '/issue/BOARD-1', 'GET', undefined, `Bearer ${SAME_URL_ACCOUNT.apiToken}`)
		).json();
		expect(sameUrlOther.fields.status.id).toBe('1');
		expect(fake.ledger.filter((entry) => entry.method === 'POST' || entry.method === 'PUT')).toEqual([
			{
				method: 'POST',
				path: '/jira-a/rest/api/3/issue/BOARD-1/transitions',
				issueKey: 'BOARD-1',
				fields: ['status'],
			},
			{ method: 'PUT', path: '/jira-a/rest/api/3/issue/BOARD-1', issueKey: 'BOARD-1', fields: ['priority'] },
		]);
	});

	it('rejects required transition inputs, status PUTs and unrelated fields without changing an issue', async () => {
		const before = await (await request(0, '/issue/BOARD-1')).json();
		fake.injectFault({ kind: 'required-input', contextPath: '/jira-a', issueKey: 'BOARD-1' });
		const required = await request(0, '/issue/BOARD-1/transitions', 'POST', { transition: { id: 'to-4' } });
		expect(required.status).toBe(400);
		expect(await required.json()).toEqual({ errors: { resolution: 'Resolution is required' } });
		const connection = fake.connections.find((candidate) => candidate.connectionId === 'fixture-a')!;
		const issue = connection.issues.get('BOARD-1')!;
		issue.transitions = [
			{ id: 'needs-input', to: { id: '4', name: 'Done' }, fields: { resolution: { required: true } } },
		];
		const metadata = await (await request(0, '/issue/BOARD-1/transitions?expand=transitions.fields')).json();
		expect(metadata.transitions[0].fields.resolution.required).toBe(true);
		expect(
			(await request(0, '/issue/BOARD-1/transitions', 'POST', { transition: { id: 'needs-input' } })).status,
		).toBe(400);
		for (const fields of [
			{ status: { id: '4' } },
			{ parent: { key: 'BOARD-2' } },
			{ priority: { id: '1' }, summary: 'unexpected' },
		]) {
			expect((await request(0, '/issue/BOARD-1', 'PUT', { fields })).status).toBe(400);
		}
		expect(
			(
				await request(0, '/issue/BOARD-1/transitions', 'POST', {
					transition: { id: 'needs-input' },
					fields: { summary: 'unexpected' },
				})
			).status,
		).toBe(400);
		expect((await (await request(0, '/issue/BOARD-1')).json()).fields).toEqual(before.fields);
	});

	it('redacts secrets, query text, unsafe field names and payload values in memory and the persisted ledger', async () => {
		const secret = 'payload-secret-do-not-record';
		await request(0, `/myself?query=${secret}`, 'GET', undefined, `Bearer ${secret}`);
		await request(0, '/issue/BOARD-1', 'PUT', { fields: { customfield_10001: secret } });
		await request(0, '/issue/BOARD-1', 'PUT', { fields: { [`unsafe-${secret}`]: secret } });
		const response = await fetch(`${fake.baseUrl}/__ledger`);
		expect(await response.json()).toEqual(fake.ledger);
		await fake.close();
		const persisted = await readFile(join(scratch, 'ledger.json'), 'utf8');
		expect(JSON.parse(persisted)).toEqual(fake.ledger);
		for (const entry of fake.ledger)
			expect(Object.keys(entry).sort()).toEqual(['fields', 'issueKey', 'method', 'path']);
		for (const credential of [...FIXTURE_CONNECTIONS, SAME_URL_ACCOUNT].flatMap((connection) => [
			connection.apiToken,
			connection.password,
			connection.email,
			connection.sessionCookie,
		])) {
			expect(persisted).not.toContain(credential);
		}
		expect(persisted).not.toContain(secret);
		expect(persisted).not.toContain('Authorization');
		expect(persisted).not.toContain('?');
		expect(fake.ledger.at(-1)?.fields).toEqual(['<invalid-field>']);
	});
});
