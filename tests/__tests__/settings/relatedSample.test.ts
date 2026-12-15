import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { MappingSampleController } from '../../../src/settings/mappings/sampleController';
import { RelatedSampleController } from '../../../src/settings/mappings/relatedSampleController';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const owned: Array<() => void> = [];
afterEach(() => {
	owned.splice(0).forEach((f) => f());
	vi.restoreAllMocks();
});
describe('explicit related sample', () => {
	it('does not publish an error for an obsolete fetch after a main-sample switch', async () => {
		const h = moveHarness();
		owned.push(h.dispose);
		h.remote.set('ENG-101', {
			issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ANA-1' } }],
		});
		const samples = new MappingSampleController(h.plugin);
		owned.push(() => samples.dispose());
		await samples.load('ENG-101', 'a');
		const related = new RelatedSampleController(h.plugin, samples, () => ({
			schemaVersion: 1,
			sources: [{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } }],
		}));
		owned.push(() => related.dispose());
		let release!: () => void;
		h.delay(
			() =>
				new Promise<void>((r) => {
					release = r;
				}),
		);
		const pending = related.fetch();
		while (!release) await Promise.resolve();
		samples.select('ENG-102', 'a');
		release();
		expect(await pending).toBe(false);
		expect(related.status).toBe('idle');
		expect(related.snapshot).toBeUndefined();
	});
	it('does no implicit reads and recaptures its own full-main upgrade', async () => {
		const h = moveHarness();
		owned.push(h.dispose);
		h.settings.fetchIssue.fields = ['summary'];
		h.remote.set('ENG-101', {
			issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ANA-1' } }],
		});
		const samples = new MappingSampleController(h.plugin);
		owned.push(() => samples.dispose());
		let metadata: unknown = {
			schemaVersion: 1,
			sources: [{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } }],
		};
		const related = new RelatedSampleController(h.plugin, samples, () => metadata);
		owned.push(() => related.dispose());
		expect(h.ledger).toHaveLength(0);
		await samples.load('ENG-101', 'a');
		expect(h.ledger).toHaveLength(1);
		await related.fetch();
		expect(related.status).toBe('ready');
		expect(related.snapshot?.sources.source).toMatchObject({ state: 'ready' });
		expect(h.ledger).toHaveLength(3);
		metadata = { schemaVersion: 99 };
		expect(related.snapshot).toBeUndefined();
		expect(h.plugin.saveSettings).not.toHaveBeenCalled();
	});
	it('drops late source responses after sample switch/cancel/dispose', async () => {
		const h = moveHarness();
		owned.push(h.dispose);
		h.remote.set('ENG-101', {
			issuelinks: [{ type: { id: '1', name: 'Relates' }, outwardIssue: { key: 'ANA-1' } }],
		});
		const samples = new MappingSampleController(h.plugin);
		owned.push(() => samples.dispose());
		await samples.load('ENG-101', 'a');
		const related = new RelatedSampleController(h.plugin, samples, () => ({
			schemaVersion: 1,
			sources: [{ alias: 'source', selector: { kind: 'link', typeName: 'Relates', direction: 'outward' } }],
		}));
		let release!: () => void;
		h.delay(
			() =>
				new Promise<void>((r) => {
					release = r;
				}),
		);
		const pending = related.fetch();
		while (!release) await Promise.resolve();
		samples.select('ENG-102', 'a');
		related.dispose();
		release();
		expect(await pending).toBe(false);
		expect(related.snapshot).toBeUndefined();
	});
});
