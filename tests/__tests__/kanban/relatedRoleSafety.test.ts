import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from './moveFixtures';
import { transform_string_to_functions_mappings } from '../../../src/tools/convertFunctionString';
import { captureKanbanNote } from '../../../src/file_operations/kanbanMove';
import { updateStatusFromFile } from '../../../src/file_operations/createUpdateIssue';
import { assertPlainMappingRoles } from '../../../src/tools/mappingContract';
import { importBoardIssue } from '../../../src/kanban/creation/boardIssueImport';
import { createIssueFromFile, updateIssueFromFile } from '../../../src/file_operations/createUpdateIssue';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
});
describe('early-guards', () => {
	for (const role of ['key', 'status', 'custom_status', 'priority']) {
		it(`blocks related ${role} before board dispatch/local write`, async () => {
			const h = moveHarness();
			owned.push(h.dispose);
			h.settings.fieldMapping.fieldMappings = await transform_string_to_functions_mappings(
				{
					[role]: {
						fromJira: 'related.all("children").map(value => value.key).join(",")',
						toJira: 'value',
						jiraFieldName: role === 'custom_status' ? 'status' : role,
						related: {
							schemaVersion: 1,
							sources: [
								{ alias: 'children', selector: { kind: 'subtasks' } },
								{ alias: 'ancestor', selector: { kind: 'parent' } },
								{
									alias: 'source',
									selector: { kind: 'link', typeName: 'Relates', direction: 'outward' },
								},
							],
						},
					},
				},
				false,
			);
			const { ref, source, file } = h.add();
			if (role === 'custom_status') source.config.fields.status = 'note.custom_status';
			const before = await h.app.vault.read(file);
			await expect(
				captureKanbanNote(
					h.plugin,
					h.environment,
					ref,
					role === 'priority' ? 'note.priority' : source.config.fields.status,
				),
			).rejects.toThrow('field-read-only');
			expect(h.ledger).toHaveLength(0);
			expect(await h.app.vault.read(file)).toBe(before);
			const imported = await importBoardIssue(h.plugin, {
				connectionId: 'a',
				key: 'OTHER-3',
				name: 'other',
				folder: '',
				templatePath: '',
				sourceRevision: JSON.stringify([{ filters: { and: ['file.ext == "md"'] } }, {}]),
				statusProperty: role === 'key' ? 'status' : role,
				current: () => true,
				bind: async () => true,
			});
			expect(imported.kind).toBe('blocked');
			expect(h.ledger).toHaveLength(0);
			if (role === 'key' || role === 'status') {
				await expect(createIssueFromFile(h.plugin, file)).rejects.toThrow('field-read-only');
				await expect(updateIssueFromFile(h.plugin, file)).rejects.toThrow('field-read-only');
				await expect(
					updateStatusFromFile(h.plugin, file, { id: 'finish', status: 'Done' } as never),
				).rejects.toThrow('field-read-only');
				expect(h.ledger).toHaveLength(0);
			}
		});
	}
	it('allows ordinary roles and rejects unavailable metadata as well as ready metadata', () => {
		const h = moveHarness();
		owned.push(h.dispose);
		expect(() => assertPlainMappingRoles(h.plugin, ['key', 'status'])).not.toThrow();
		h.settings.fieldMapping.fieldMappings.status = {
			fromJira: () => 'x',
			toJira: () => null,
			relatedState: { state: 'unavailable', raw: { schemaVersion: 99 }, reason: 'schema' },
		};
		expect(() => assertPlainMappingRoles(h.plugin, ['note.status'])).toThrow('field-read-only');
	});
});
