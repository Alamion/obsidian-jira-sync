import { describe, expect, it } from 'vitest';
import { PresentationDraftV2 } from '../../../src/kanban/config/settingsDraft';
import { KanbanDefaultsStore } from '../../../src/kanban/config/defaultsStore';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import type { JiraSettingsInterface } from '../../../src/settings/default';
import type { KanbanPresentationV2 } from '../../../src/interfaces/kanban';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const layout = {
	titleProperty: 'note.summary',
	blocks: [{ id: 'status', property: 'note.status', kind: 'text' as const, showLabel: true, empty: 'omit' as const }],
};
function hostFixture() {
	const settings = copy(DEFAULT_SETTINGS);
	settings.connections = [{ connectionId: 'protected', apiToken: 'sentinel' } as never];
	let disk: unknown = copy(settings),
		failWrite = false,
		failRead = false,
		persistOnError = false,
		notifications = 0;
	let chain = Promise.resolve();
	const writes: JiraSettingsInterface[] = [];
	const store = new KanbanDefaultsStore({
		settings: () => settings,
		serialize: <T>(operation: () => Promise<T>): Promise<T> => {
			const result = chain.then(operation);
			chain = result.then(
				() => {},
				() => {},
			);
			return result;
		},
		readData: async () => {
			if (failRead) throw new Error('read');
			return copy(disk);
		},
		writeData: async (value) => {
			writes.push(copy(value));
			if (!failWrite || persistOnError) disk = copy(value);
			if (failWrite) throw new Error('write');
		},
		changed: () => {
			notifications++;
		},
	});
	return {
		settings,
		store,
		writes,
		disk: () => disk,
		setDisk: (value: unknown) => {
			disk = value;
		},
		fault: (write: boolean, read = false, persist = false) => {
			failWrite = write;
			failRead = read;
			persistOnError = persist;
		},
		notifications: () => notifications,
	};
}
describe('shared presentation-only settings drafts', () => {
	it('uses one sparse owner for global/view controls and resolves sources without materializing defaults', () => {
		const global = { presentation: { columnWidth: 320, cardLayout: layout } },
			local: { presentation: Partial<KanbanPresentationV2> } = { presentation: {} };
		const draft = new PresentationDraftV2(local, 'view', { schemaVersion: 1, ...global }, ['note.summary']);
		expect(draft.effective().columnWidth).toBe(320);
		expect(draft.source('columnWidth')).toBe('global');
		expect(local.presentation).toEqual({});
		draft.set('columnWidth', 400);
		expect(local.presentation).toEqual({ columnWidth: 400 });
		expect(draft.source('columnWidth')).toBe('view');
		draft.reset('columnWidth');
		expect(draft.effective().columnWidth).toBe(320);
		expect(local.presentation).toEqual({});
		const defaults = new PresentationDraftV2(global, 'global');
		defaults.reset('columnWidth');
		expect(defaults.effective().columnWidth).toBe(280);
		expect(defaults.source('columnWidth')).toBe('built-in');
		expect(local.presentation).toEqual({});
	});
	it('replaces layouts/maps atomically and reset restores whole inheritance independently', () => {
		const owner = {
			presentation: { cardLayout: layout, fallbackColors: { unlisted: '#112233', noValue: '#445566' } },
		};
		const draft = new PresentationDraftV2(owner, 'view', {
			schemaVersion: 1,
			presentation: { cardLayout: { titleProperty: null, blocks: [] }, fallbackColors: { noValue: '#ffffff' } },
		});
		draft.set('fallbackColors', { unlisted: '#abcdef' });
		expect(owner.presentation.fallbackColors).toEqual({ unlisted: '#abcdef' });
		draft.reset('fallbackColors');
		expect(draft.effective().fallbackColors).toEqual({ noValue: '#ffffff' });
		draft.reset('cardLayout');
		expect(draft.effective().cardLayout).toEqual({ titleProperty: null, blocks: [] });
		expect(owner.presentation).toEqual({});
	});
	it('validates before changing the owner and seeds native layout only when neither layer supplies one', () => {
		const owner = { presentation: {} };
		const draft = new PresentationDraftV2(owner, 'view', undefined, ['summary', 'status']);
		expect(draft.effective().cardLayout.blocks.map((block) => block.property)).toEqual([
			'note.summary',
			'note.status',
		]);
		for (const width of [159, 641, NaN]) expect(() => draft.set('columnWidth', width)).toThrow();
		expect(() => draft.set('fallbackColors', { unlisted: 'red;display:none' })).toThrow();
		expect(owner.presentation).toEqual({});
	});
});
describe('serialized global defaults commits', () => {
	it('recognizes readable absent storage as unchanged built-in defaults after a failed first write', async () => {
		const h = hostFixture();
		h.setDisk(null);
		h.fault(true);
		expect(await h.store.save(h.store.capture(), { schemaVersion: 1, presentation: { columnWidth: 320 } })).toEqual(
			{ kind: 'not-applied' },
		);
		expect(h.store.unconfirmed).toBe(false);
		expect(h.writes).toHaveLength(1);
	});
	it('saves only validated defaults, preserves protected/unrelated state and publishes after persisted verification', async () => {
		const h = hostFixture(),
			expected = h.store.capture();
		h.settings.currentConnectionIndex = 3;
		expect(
			await h.store.save(expected, { schemaVersion: 1, presentation: { columnWidth: 350, cardLayout: layout } }),
		).toEqual({ kind: 'confirmed' });
		expect(h.writes).toHaveLength(1);
		expect(h.writes[0].connections).toEqual(h.settings.connections);
		expect(h.writes[0].currentConnectionIndex).toBe(3);
		expect(h.settings.kanbanDefaults).toEqual({
			schemaVersion: 1,
			presentation: { columnWidth: 350, cardLayout: layout },
		});
		expect(h.notifications()).toBe(1);
	});
	it('rejects stale drafts, invalid input and unknown/future defaults before writing', async () => {
		const h = hostFixture(),
			expected = h.store.capture();
		h.settings.kanbanDefaults = { schemaVersion: 1, presentation: { columnWidth: 300 } };
		await expect(h.store.save(expected, { schemaVersion: 1, presentation: {} })).rejects.toThrow(
			'defaults-draft-conflict',
		);
		await expect(
			h.store.save(h.store.capture(), { schemaVersion: 1, presentation: { columnWidth: 900 } }),
		).rejects.toThrow();
		h.settings.kanbanDefaults = { schemaVersion: 99, presentation: {}, future: 'keep' };
		expect(() => h.store.capture()).toThrow();
		expect(h.writes).toHaveLength(0);
		expect(h.settings.kanbanDefaults).toHaveProperty('future', 'keep');
	});
	it('keeps uncertain writes guarded across views, refreshes by reading, and never replays or rolls back', async () => {
		const h = hostFixture(),
			expected = h.store.capture(),
			next = { schemaVersion: 1 as const, presentation: { columnWidth: 320 } };
		h.fault(true, true, true);
		expect(await h.store.save(expected, next)).toEqual({ kind: 'unconfirmed' });
		expect(() => h.store.assertWritable()).toThrow('defaults-save-unconfirmed');
		await expect(h.store.save(expected, next)).rejects.toThrow('defaults-save-unconfirmed');
		h.fault(false);
		expect(await h.store.refresh()).toEqual({ kind: 'confirmed' });
		expect(h.settings.kanbanDefaults).toEqual(next);
		expect(h.writes).toHaveLength(1);
		expect(() => h.store.assertWritable()).not.toThrow();
	});
	it('recognizes a verified non-write without retrying and preserves external opaque state on refresh', async () => {
		const h = hostFixture(),
			next = { schemaVersion: 1 as const, presentation: { columnWidth: 320 } };
		h.fault(true);
		expect(await h.store.save(h.store.capture(), next)).toEqual({ kind: 'not-applied' });
		expect(h.writes).toHaveLength(1);
		h.fault(true, true);
		expect(await h.store.save(h.store.capture(), next)).toEqual({ kind: 'unconfirmed' });
		h.fault(false);
		h.setDisk({ ...h.settings, kanbanDefaults: { schemaVersion: 99, future: 'opaque' } });
		expect(await h.store.refresh()).toEqual({ kind: 'conflict' });
		expect(h.settings.kanbanDefaults).toEqual({ schemaVersion: 99, future: 'opaque' });
		expect(h.writes).toHaveLength(2);
	});
});
