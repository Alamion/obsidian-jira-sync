import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { createIssueFromFile, captureRelatedCreation } from '../../../src/file_operations/createUpdateIssue';
import { transform_string_to_functions_mappings } from '../../../src/tools/convertFunctionString';
import * as transport from '../../../src/api/nodeMutationTransport';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const dispose: Array<() => void> = [];
afterEach(() => {
	dispose.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
});
async function setup() {
	vi.clearAllMocks();
	const h = moveHarness();
	dispose.push(h.dispose);
	h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
		{
			value: {
				fromJira: 'related.one()?.fields.summary',
				toJira: 'null',
				related: { schemaVersion: 1, sources: [{ alias: 'source', selector: { kind: 'parent' } }] },
			},
		},
		false,
	);
	const fields = { summary: 'New', project: 'PROJECT', issuetype: 'Task', value: 'old' };
	const file = h.app.vault.seedFile('draft.md', '---\nkey: ""\nvalue: old\n---\nPersonal text');
	const allowed = vi.spyOn(transport, 'canRequestScopedMutation').mockReturnValue(true);
	const post = vi
		.spyOn(transport, 'requestScopedMutation')
		.mockResolvedValue({ status: 201, text: '', json: { key: 'NEW-1' } });
	h.remote.set('NEW-1', { parent: { key: 'OTHER-2' } });
	h.remote.set('OTHER-2', { summary: 'ready' });
	return { ...h, file, fields, post, allowed, create: () => createIssueFromFile(h.plugin, file, fields) };
}
describe('scoped post-create', () => {
	it('sends one primary POST and reads both resources on the captured account', async () => {
		const h = await setup();
		h.settings.connections[1].jiraUrl = 'https://other.invalid';
		h.delay(async () => {
			h.settings.currentConnectionIndex = 1;
		});
		expect(await h.create()).toBe('NEW-1');
		expect(h.post).toHaveBeenCalledTimes(1);
		expect(h.ledger.map((r) => r.key)).toEqual(['NEW-1', 'OTHER-2']);
		expect(h.ledger.every((r) => r.method === 'get' && r.url.startsWith('https://jira.invalid/context/'))).toBe(
			true,
		);
		expect(await h.app.vault.read(h.file)).toContain('value: ready');
	});
	it('retains the key and previous data after failed enrichment; no automatic replay', async () => {
		const h = await setup();
		h.remote.set('NEW-1', { parent: { key: 'invalid' } });
		await expect(h.create()).rejects.toMatchObject({ issueKey: 'NEW-1' });
		expect(await h.app.vault.read(h.file)).toContain('key: NEW-1\nvalue: old');
		await expect(h.create()).rejects.toThrow('creation-source-changed');
		expect(h.post).toHaveBeenCalledTimes(1);
	});
	it('blocks unavailable transport and a stale captured draft before mutation', async () => {
		const h = await setup();
		h.allowed.mockReturnValue(false);
		await expect(h.create()).rejects.toThrow('mutation-transport-unavailable');
		h.allowed.mockReturnValue(true);
		const captured = await captureRelatedCreation(h.plugin, h.file);
		h.settings.currentConnectionIndex = 1;
		await expect(createIssueFromFile(h.plugin, h.file, h.fields, captured)).rejects.toThrow(
			'creation-source-changed',
		);
		expect(h.post).not.toHaveBeenCalled();
		expect(h.ledger).toHaveLength(0);
	});
});
