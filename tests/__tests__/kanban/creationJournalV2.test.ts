import { describe, expect, it, vi } from 'vitest';
import type JiraPlugin from '../../../src/main';
import {
	CreationJournal,
	readCreationJournal,
	type CreationRecordV1,
} from '../../../src/kanban/creation/creationJournal';
import { createField, readCreatePages } from '../../../src/kanban/creation/createMetadata';

const record: CreationRecordV1 = {
	operationId: 'create-1',
	at: 1,
	context: {
		connectionId: 'connection-1',
		expectedBaseUrl: 'https://jira.test',
		expectedAccount: 'account',
		apiVersion: '3',
	},
	boardPath: 'Board.base',
	boardCtime: 2,
	viewId: 'view-1',
	viewName: 'View',
	projectId: '100',
	issueTypeId: '101',
	initialStatusId: '1',
	notePath: 'Cards/New.md',
	state: 'dispatching',
};
function setup() {
	let disk: unknown = {};
	const plugin = {
		settings: {},
		saveSettings: vi.fn(async (update) => {
			const changes = update(plugin.settings);
			Object.assign(plugin.settings, changes);
			disk = structuredClone(plugin.settings);
		}),
		loadData: vi.fn(async () => structuredClone(disk)),
	};
	return { plugin, store: new CreationJournal(plugin as unknown as JiraPlugin) };
}
describe('durable creation journal separate from keyed move recovery', () => {
	it('durably preserves unknown initiality without accepting an invalid optional status', async () => {
		const h = setup();
		const unknown = structuredClone(record);
		delete unknown.initialStatusId;
		await h.store.begin(unknown);
		expect(h.store.read()).toEqual([unknown]);
		expect(readCreationJournal({ schemaVersion: 1, entries: [unknown] })).toEqual([unknown]);
		expect(() =>
			readCreationJournal({
				schemaVersion: 1,
				entries: [{ ...unknown, initialStatusId: '' }],
			}),
		).toThrow();
	});
	it('hydrates a reloaded owner only after the old durable writer completes and rejects late old-owner saves', async () => {
		const adapter = {},
			disposers: Array<() => void> = [];
		let disk: Record<string, unknown> = {},
			release!: () => void;
		const make = (hold: boolean) => {
			const plugin = {
				app: { vault: { adapter } },
				settings: structuredClone(disk),
				register: (dispose: () => void) => {
					disposers.push(dispose);
				},
				loadData: vi.fn(async () => structuredClone(disk)),
				saveSettings: vi.fn(async (update) => {
					const change = update(plugin.settings);
					if (hold)
						await new Promise<void>((resolve) => {
							release = resolve;
						});
					Object.assign(plugin.settings, change);
					disk = structuredClone(plugin.settings);
				}),
			};
			return { plugin, store: new CreationJournal(plugin as unknown as JiraPlugin) };
		};
		const old = make(true);
		await old.store.ready;
		const write = old.store.begin(record);
		await vi.waitFor(() => expect(release).toBeTypeOf('function'));
		disposers[0]();
		const reloaded = make(false);
		expect(reloaded.plugin.loadData).not.toHaveBeenCalled();
		release();
		await write;
		await reloaded.store.ready;
		expect(reloaded.store.read()).toEqual([record]);
		await expect(old.store.finish(record.operationId)).rejects.toThrow();
		expect(readCreationJournal(disk.pendingKanbanCreation)).toEqual([record]);
	});
	it('persists and reads back an unknown-key pre-send record, then advances without a form payload', async () => {
		const h = setup();
		await h.store.begin(record);
		expect(h.plugin.loadData).toHaveBeenCalledTimes(2);
		expect(h.store.read()).toEqual([record]);
		await h.store.advance(record.operationId, { state: 'created', issueKey: 'TEST-1' });
		expect(h.store.read()[0]).toMatchObject({ state: 'created', issueKey: 'TEST-1' });
		await h.store.finish(record.operationId);
		expect(h.store.read()).toEqual([]);
	});
	it('blocks a second creation for an unresolved originating board', async () => {
		const h = setup();
		await h.store.begin(record);
		await expect(h.store.begin({ ...record, operationId: 'different' })).rejects.toThrow();
		expect(h.store.read()).toEqual([record]);
	});
	it('does not grant dispatch authority when persistence/readback is uncertain', async () => {
		const h = setup();
		await h.store.ready;
		h.plugin.loadData.mockResolvedValueOnce({});
		await expect(h.store.begin(record)).rejects.toThrow('creation-journal-unavailable');
		expect(() => h.store.assertWritable()).toThrow();
	});
	it.each([
		{ schemaVersion: 2, entries: [] },
		{ schemaVersion: 1, entries: [{ ...record, secretBody: 'secret' }] },
		{ schemaVersion: 1, entries: [record, record] },
		{ schemaVersion: 1, entries: [{ ...record, state: 'created' }] },
		{ schemaVersion: 1, entries: [{ ...record, context: { ...record.context, apiToken: 'secret' } }] },
	])('preserves malformed/future records by rejecting writes: %j', (raw) => {
		expect(() => readCreationJournal(raw)).toThrow('creation-journal-unavailable');
	});
});
describe('complete scoped create metadata', () => {
	it('loads all pages using returned batch lengths rather than guessed page size', async () => {
		const read = vi
			.fn()
			.mockResolvedValueOnce({ startAt: 0, total: 3, values: [1, 2] })
			.mockResolvedValueOnce({ startAt: 2, total: 3, values: [3] });
		expect(await readCreatePages(read, '/scope', ['values'])).toEqual([1, 2, 3]);
		expect(read.mock.calls[1][1].startAt).toBe(2);
	});
	it('rejects missing/inconsistent pagination rather than silently omitting required fields', async () => {
		const read = vi.fn().mockResolvedValue({ values: [1] });
		await expect(readCreatePages(read, '/scope', ['values'])).rejects.toThrow();
	});
	it('normalizes Server/Cloud field IDs and retains unsupported required fields for explicit blocking', () => {
		expect(
			createField({ fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string' } }).id,
		).toBe('summary');
		expect(
			createField({ key: 'customfield_1', name: 'Unsupported', required: true, schema: { type: 'unknown' } }),
		).toMatchObject({ required: true, schema: { type: 'unknown' } });
	});
});
