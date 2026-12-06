import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from './moveFixtures';
import { StatusRefreshService } from '../../../src/kanban/statusRefresh';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import {
	safeStringToFunction,
	mappingFunctionIdentity,
	jiraFunctionToString,
} from '../../../src/tools/convertFunctionString';
import { kanbanMappings, kanbanMappingSignature } from '../../../src/tools/mapObsidianJiraFields';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());
function fixture() {
	const h = moveHarness(),
		note = h.add(),
		v2 = emptyBoardConfigV2();
	v2.viewId = 'compiled-contract';
	v2.mode = 'jira';
	v2.jira.fields = structuredClone(note.source.config.fields);
	v2.jira.connectionBindings = [
		{
			path: note.file.path,
			fileCtime: note.file.stat.ctime,
			issueKey: note.ref.issueKey,
			connectionId: note.ref.connectionId,
		},
	];
	note.source.boardConfigV2 = v2;
	h.remote.set(note.ref.issueKey, {
		status: { id: '4', name: 'Done' },
		priority: { id: '1', name: 'High' },
		updated: '2026-11-29T10:00:00.000Z',
		assignee: null,
	});
	const store = new PendingSyncStore(h.plugin, h.environment),
		service = new StatusRefreshService(h.plugin, h.environment, store);
	const target = { path: note.file.path, fileCtime: note.file.stat.ctime, ref: note.ref };
	return { ...h, ...note, service, target };
}
async function install(h: ReturnType<typeof fixture>, text: string) {
	const fromJira = await safeStringToFunction(text, 'fromJira', true);
	expect(fromJira).not.toBeNull();
	h.settings.fieldMapping.fieldMappings.priority = { ...kanbanMappings(h.plugin).priority, fromJira: fromJira! };
	h.settings.fieldMapping.fieldMappingsStrings.priority = { toJira: 'value', fromJira: text };
	return fromJira!;
}
describe('actual configured mapping contracts', () => {
	it('keeps a saved parent_key override authoritative over the new builtin', () => {
		const h = fixture();
		const custom = { toJira: () => null, fromJira: () => 'CUSTOM-PARENT' };
		h.settings.fieldMapping.fieldMappings.parent_key = custom;
		expect(kanbanMappings(h.plugin).parent_key).toBe(custom);
	});
	it('identifies source/direction, survives recompilation and round-trips the original expression', async () => {
		const a = await safeStringToFunction('"A"', 'fromJira', true);
		const again = await safeStringToFunction('"A"', 'fromJira', true);
		const b = await safeStringToFunction('"B"', 'fromJira', true);
		expect(mappingFunctionIdentity(a!)).toBe(mappingFunctionIdentity(again!));
		expect(mappingFunctionIdentity(a!)).not.toBe(mappingFunctionIdentity(b!));
		expect(jiraFunctionToString(a!, true)).toBe('"A"');
		expect(document.querySelector('iframe')).toBeNull();
	});
	it('invalidates a successful baseline for changed raw source even when wrapper source is identical', async () => {
		const h = fixture(),
			a = await install(h, '"Mapped A"');
		const signature = kanbanMappingSignature(h.plugin, ['priority'], '2');
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({ kind: 'updated' });
		const b = await install(h, '"Mapped B"');
		expect(a.toString()).toBe(b.toString());
		expect(kanbanMappingSignature(h.plugin, ['priority'], '2')).not.toBe(signature);
		h.ledger.length = 0;
		expect(
			await h.service.refresh(h.target, () => true, 'all', h.service.createIncrementalRun([h.target])),
		).toMatchObject({ kind: 'updated' });
		expect(h.ledger).toHaveLength(1);
		expect(new URL(h.ledger[0].url).pathname).toContain('/issue/');
		expect(await h.app.vault.read(h.file)).toContain('priority: Mapped B');
	});
	it('aborts the whole strict note projection for a converter that fails on a real nullable field', async () => {
		const h = fixture();
		await install(h, 'issue.fields.assignee.displayName.toUpperCase()');
		const before = await h.app.vault.read(h.file);
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({
			kind: 'failed',
			reason: 'mapping-failed',
		});
		expect(await h.app.vault.read(h.file)).toBe(before);
		expect(h.settings.kanbanRefreshBaselines).toBeUndefined();
	});
	it('refuses a real compiled-mapping edit during GET before any partial write', async () => {
		const h = fixture();
		await install(h, '"Before"');
		const before = await h.app.vault.read(h.file);
		h.delay(async () => {
			await install(h, '"After"');
		});
		expect(await h.service.refresh(h.target, () => true, 'all')).toMatchObject({
			kind: 'failed',
			reason: 'mapping-changed',
		});
		expect(await h.app.vault.read(h.file)).toBe(before);
		expect(h.settings.kanbanRefreshBaselines).toBeUndefined();
	});
	it('propagates toJira errors and preserves explicit null as an intentional skip', async () => {
		const fails = await safeStringToFunction('value.missing.nested', 'toJira', false);
		expect(() => fails!({})).toThrow();
		const skip = await safeStringToFunction('null', 'toJira', true);
		expect(skip!('value')).toBeNull();
	});
});
