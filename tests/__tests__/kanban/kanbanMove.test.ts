import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestUrl } from 'obsidian';
import { captureKanbanNote, writeKanbanProperties } from '../../../src/file_operations/kanbanMove';
import { mapSingleLocalToJira, mapSingleJiraToLocal } from '../../../src/tools/mapObsidianJiraFields';
import type { JiraIssue } from '../../../src/interfaces';
import { moveHarness, request } from './moveFixtures';
import { MoveService } from '../../../src/kanban/moveService';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

describe('strict move conversion and exact note writer', () => {
	it.each(['account', 'url', 'mapping'] as const)(
		'blocks %s reconfiguration during the first persisted capture read before sending requests',
		async (change) => {
			const h = moveHarness(),
				{ ref } = h.add();
			const service = new MoveService(h.plugin, h.environment, new PendingSyncStore(h.plugin, h.environment));
			let release!: () => void;
			const barrier = new Promise<void>((resolve) => {
				release = resolve;
			});
			let started!: () => void;
			const firstRead = new Promise<void>((resolve) => {
				started = resolve;
			});
			const read = h.app.vault.read.bind(h.app.vault);
			vi.spyOn(h.app.vault, 'read').mockImplementationOnce(async (file) => {
				started();
				await barrier;
				return read(file);
			});
			const move = service.move(request(ref));
			await firstRead;
			if (change === 'account') h.settings.connections[0].apiToken = 'replacement-account-token';
			if (change === 'url') h.settings.connections[0].jiraUrl = 'https://replacement.invalid/context';
			if (change === 'mapping')
				h.settings.fieldMapping.fieldMappings.status = {
					toJira: () => null,
					fromJira: () => 'Different status',
				};
			release();
			expect(await move).toMatchObject({
				kind: 'blocked',
				reason: change === 'mapping' ? 'mapping-changed' : 'connection-changed',
			});
			expect(h.ledger).toEqual([]);
			expect(h.app.fileManager.writes).toHaveLength(0);
			h.dispose();
		},
	);
	it('keeps body-only mappings read-only and rechecks identity inside the host write callback', async () => {
		const h = moveHarness(),
			{ ref, file } = h.add();
		await h.app.vault.process(file, (content) => content.replace('status: To Do\n', ''));
		await expect(captureKanbanNote(h.plugin, h.environment, ref, 'note.status')).rejects.toThrow('field-read-only');
		await h.app.vault.process(file, (content) => content.replace('key: BOARD-1', 'key: BOARD-1\nstatus: To Do'));
		const capture = await captureKanbanNote(h.plugin, h.environment, ref, 'note.status');
		const original = h.app.fileManager.processFrontMatter;
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, fn) => {
			await h.app.vault.process(file, (content) => content.replace('BOARD-1', 'OTHER-1'));
			return original(file, fn);
		});
		await expect(writeKanbanProperties(h.plugin, h.environment, capture, { status: 'Done' })).rejects.toThrow();
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it.each(['throws', 'null', 'different'] as const)('blocks %s outbound mapping instead of swallowing it', (kind) => {
		const mapping = {
			jiraFieldName: kind === 'different' ? 'parent' : 'priority',
			toJira: () => {
				if (kind === 'throws') throw new Error('secret');
				return kind === 'null' ? null : { id: '1' };
			},
			fromJira: () => '',
		};
		expect(() => mapSingleLocalToJira('priority', 'priority', 'High', { priority: mapping }, '2')).toThrow();
	});
	it('handles explicit null clearing and rejects missing or complex inbound results', () => {
		const mapping = {
			jiraFieldName: 'priority',
			toJira: () => {
				throw new Error();
			},
			fromJira: () => null,
		};
		expect(mapSingleLocalToJira('priority', 'priority', null, { priority: mapping }, '2', true)).toEqual({
			priority: null,
		});
		expect(() => mapSingleLocalToJira('priority', 'priority', null, { priority: mapping }, '2')).toThrow();
		expect(
			mapSingleJiraToLocal(
				'priority',
				'priority',
				{ key: 'BOARD-1', fields: { priority: null } } as JiraIssue,
				{ priority: mapping },
				'2',
				{},
			),
		).toBeNull();
		for (const value of [undefined, {}, ['one']])
			expect(() =>
				mapSingleJiraToLocal(
					'priority',
					'priority',
					{ fields: { priority: { id: '1' } } } as JiraIssue,
					{ priority: { ...mapping, fromJira: () => value } },
					'2',
					{},
				),
			).toThrow();
	});
	it('patches one confirmed property, preserves body/unrelated properties and explicitly clears', async () => {
		const h = moveHarness(),
			{ ref, file } = h.add();
		const capture = await captureKanbanNote(h.plugin, h.environment, ref, 'note.priority');
		const body = (await h.app.vault.read(file)).split('---\n')[2];
		await writeKanbanProperties(h.plugin, h.environment, capture, { priority: 'High' });
		expect(await h.app.vault.read(file)).toContain('keep: intact');
		expect((await h.app.vault.read(file)).split('---\n')[2]).toBe(body);
		await writeKanbanProperties(h.plugin, h.environment, capture, { priority: null });
		expect(await h.app.vault.read(file)).not.toMatch(/^priority:/m);
		expect(h.app.fileManager.writes.every((w) => w.file === file)).toBe(true);
		await expect(writeKanbanProperties(h.plugin, h.environment, capture, { parent: 'OTHER-1' })).rejects.toThrow();
		expect(requestUrl).not.toHaveBeenCalled();
	});
	it('passes fresh persisted and atomic frontmatter through the source-verification boundary', async () => {
		const h = moveHarness(),
			{ ref } = h.add();
		const resolve = vi.spyOn(h.environment, 'resolveSource');
		const capture = await captureKanbanNote(h.plugin, h.environment, ref, 'note.status');
		resolve.mockClear();
		await writeKanbanProperties(h.plugin, h.environment, capture, { status: 'Done' });
		expect(resolve.mock.calls).toHaveLength(3);
		for (const [currentRef, origin, frontmatter] of resolve.mock.calls) {
			expect(currentRef).toEqual(ref);
			expect(origin).toBe(capture);
			expect(frontmatter).toMatchObject({ key: ref.issueKey, keep: 'intact' });
		}
		// The atomic callback receives a mutable object, while the final read is persisted evidence.
		expect(resolve.mock.calls[0][2]?.status).toBe('To Do');
		expect(resolve.mock.calls[1][2]?.status).toBe('Done');
		expect(resolve.mock.calls[2][2]?.status).toBe('Done');
	});
	it.each(['delete', 'replace', 'key', 'rebind', 'membership', 'mapping', 'provenance'] as const)(
		'guards %s before writing without choosing a replacement',
		async (kind) => {
			const h = moveHarness(),
				{ ref, file, source } = h.add();
			const capture = await captureKanbanNote(h.plugin, h.environment, ref, 'note.status');
			if (kind === 'delete') await h.app.vault.delete(file);
			if (kind === 'replace') h.app.vault.seedFile(file.path, '---\nkey: BOARD-1\nstatus: To Do\n---\n', 101);
			if (kind === 'key') await h.app.vault.process(file, (s) => s.replace('BOARD-1', 'OTHER-1'));
			if (kind === 'rebind') source.config.connectionBindings[0].connectionId = 'b';
			if (kind === 'membership') h.sources.delete(file);
			if (kind === 'mapping')
				h.settings.fieldMapping.fieldMappings.status = { toJira: () => null, fromJira: () => 'changed' };
			if (kind === 'provenance') {
				source.config.connectionBindings = [];
				await h.app.vault.process(file, (s) =>
					s.replace('keep: intact', 'self: https://else.invalid/rest/api/2/issue/BOARD-1'),
				);
			}
			await expect(writeKanbanProperties(h.plugin, h.environment, capture, { status: 'Done' })).rejects.toThrow();
			expect(h.app.fileManager.writes).toHaveLength(0);
		},
	);
	it('follows the same renamed TFile and rejects foreign sources', async () => {
		const h = moveHarness(),
			{ ref, file, source } = h.add();
		const capture = await captureKanbanNote(h.plugin, h.environment, ref, 'note.status');
		await h.app.vault.rename(file, 'renamed.md');
		source.config.connectionBindings[0].path = file.path;
		await writeKanbanProperties(h.plugin, h.environment, capture, { status: 'Done' });
		expect(h.app.fileManager.writes[0].file).toBe(file);
		await expect(
			captureKanbanNote(h.plugin, h.environment, { ...ref, filePath: 'foreign.md' }, 'note.status'),
		).rejects.toThrow();
	});
});
