import { afterEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';
import { KanbanRuntime } from '../../../src/kanban/kanbanRuntime';
import { moveHarness } from './moveFixtures';
import { getPropertyOwnership } from '../../../src/kanban/moves/propertyOwnership';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const disposers: Array<() => void> = [];
afterEach(() => {
	disposers.splice(0).forEach((dispose) => dispose());
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function setup() {
	vi.useFakeTimers();
	const h = moveHarness();
	disposers.push(h.dispose);
	const source = h.add('BOARD-1', 'a', 'issues/one.md');
	const config = structuredClone(source.source.config);
	const document = {
		views: [{ name: 'Board', type: 'jira-kanban', jiraKanban: JSON.stringify(config) }],
	};
	const base = h.app.vault.seedFile('board.base', stringify(document));
	const runtime = new KanbanRuntime(h.plugin);
	await runtime.registerLifecycle();
	const view = { name: 'Board', config: () => config, source: () => ({ ...source.source, config }) };
	const unregister = runtime.registerView(view);
	const edit = () => {
		config.columnsByProperty['note.status'][0].label = 'Edited';
	};
	const save = async () => {
		document.views[0].jiraKanban = JSON.stringify(config);
		await h.app.vault.process(base, () => stringify(document));
	};
	return { h, source, config, document, base, runtime, view, unregister, edit, save };
}

describe('persisted origin readiness', () => {
	it('blocks note mutations during runtime work and blocks new runs during a note lease', async () => {
		const x = await setup();
		let release!: () => void;
		const work = new Promise<void>((resolve) => {
			release = resolve;
		});
		const running = x.runtime.run(x.view, x.source.ref, async () => {
			await work;
			return true;
		});
		expect(() => x.runtime.assertNoteMutationSafe(x.source.ref.filePath, x.source.file.stat.ctime)).toThrow(
			'note-action-busy',
		);
		release();
		await running;
		expect(() => x.runtime.assertNoteMutationSafe(x.source.ref.filePath, x.source.file.stat.ctime)).not.toThrow();
		const operation = vi.fn(async () => true);
		await getPropertyOwnership(x.h.plugin).withNoteMutation(async () => {
			expect(await x.runtime.run(x.view, x.source.ref, operation)).toBeNull();
		});
		expect(operation).not.toHaveBeenCalled();
	});
	it('fails closed on unknown journals and remembers uncertain local writes across view contexts', async () => {
		const x = await setup();
		const previous = x.h.plugin.settings.pendingKanbanSync;
		x.h.plugin.settings.pendingKanbanSync = { schemaVersion: 999 };
		expect(() => x.runtime.assertNoteMutationSafe(x.source.ref.filePath, x.source.file.stat.ctime)).toThrow();
		x.h.plugin.settings.pendingKanbanSync = previous;
		x.runtime.markNoteActionUncertain(x.source.ref.filePath);
		expect(() => x.runtime.assertNoteMutationSafe(x.source.ref.filePath, x.source.file.stat.ctime)).toThrow(
			'note-action-uncertain',
		);
	});
	it('runs an already persisted origin immediately without a timer', async () => {
		const x = await setup();
		const operation = vi.fn(async () => 'ready');
		const result = x.runtime.run(x.view, x.source.ref, operation);
		expect(operation).toHaveBeenCalledTimes(1);
		expect(await result).toBe('ready');
		expect(vi.getTimerCount()).toBe(1); // Only the production pending-refresh interval remains.
	});

	it('waits for the exact config save and completed document read, holding only its scoped lock', async () => {
		const x = await setup();
		x.edit();
		const operation = vi.fn(async () => 'ready');
		const result = x.runtime.run(x.view, x.source.ref, operation);
		expect(x.runtime.isBusy(x.source.ref)).toBe(true);
		expect(await x.runtime.run(x.view, x.source.ref, operation)).toBeNull();
		expect(x.runtime.isBusy({ ...x.source.ref, issueKey: 'BOARD-2' })).toBe(false);
		const other = x.h.add('BOARD-2', 'a', 'issues/two.md');
		await x.h.app.vault.create(
			'other.base',
			stringify({
				views: [{ name: 'Other', type: 'jira-kanban', jiraKanban: JSON.stringify(other.source.config) }],
			}),
		);
		const otherView = { name: 'Other', config: () => other.source.config, source: () => other.source };
		x.runtime.registerView(otherView);
		const independent = vi.fn(async () => 'independent');
		expect(await x.runtime.run(otherView, other.ref, independent)).toBe('independent');
		expect(independent).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(operation).not.toHaveBeenCalled();
		const intermediate = structuredClone(x.config);
		intermediate.columnsByProperty['note.status'][0].label = 'Different save';
		x.document.views[0].jiraKanban = JSON.stringify(intermediate);
		await x.h.app.vault.process(x.base, () => stringify(x.document));
		expect(operation).not.toHaveBeenCalled();
		// Publishing config alone is insufficient: readiness must wait for the vault read's actual bytes.
		const read = x.h.app.vault.read.bind(x.h.app.vault);
		let release!: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		vi.spyOn(x.h.app.vault, 'read').mockImplementation(async (file) => {
			if (file === x.base) await barrier;
			return read(file);
		});
		x.document.views[0].jiraKanban = JSON.stringify(x.config);
		x.h.app.vault.contents.set(x.base, stringify(x.document));
		x.h.app.vault.trigger('modify', x.base);
		await Promise.resolve();
		expect(operation).not.toHaveBeenCalled();
		release();
		expect(await result).toBe('ready');
		expect(operation).toHaveBeenCalledTimes(1);
		expect(x.runtime.isBusy(x.source.ref)).toBe(false);
		expect(vi.getTimerCount()).toBe(1); // Only the production pending-refresh interval remains.
	});

	it('recognizes a save already being read without authorizing its previous document', async () => {
		const x = await setup();
		x.edit();
		const read = x.h.app.vault.read.bind(x.h.app.vault);
		let release!: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		vi.spyOn(x.h.app.vault, 'read').mockImplementation(async (file) => {
			if (file === x.base) await barrier;
			return read(file);
		});
		x.document.views[0].jiraKanban = JSON.stringify(x.config);
		x.h.app.vault.contents.set(x.base, stringify(x.document));
		x.h.app.vault.trigger('modify', x.base);
		const operation = vi.fn(async () => 'ready');
		const result = x.runtime.run(x.view, x.source.ref, operation);
		expect(x.runtime.resolveSource(x.source.ref, x.source.source)).toBeNull();
		expect(operation).not.toHaveBeenCalled();
		release();
		expect(await result).toBe('ready');
		expect(operation).toHaveBeenCalledTimes(1);
	});

	it('keeps a duplicate origin ambiguous while rereading it, then accepts a freshly distinct config', async () => {
		const x = await setup();
		const second = await x.h.app.vault.create('second.base', stringify(x.document));
		const operation = vi.fn(async () => 'ready');
		expect(await x.runtime.run(x.view, x.source.ref, operation)).toBeNull();
		const read = x.h.app.vault.read.bind(x.h.app.vault);
		let release!: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		vi.spyOn(x.h.app.vault, 'read').mockImplementation(async (file) => {
			if (file === second) await barrier;
			return read(file);
		});
		const different = structuredClone(x.config);
		different.columnsByProperty['note.status'][0].label = 'Distinct persisted board';
		x.h.app.vault.contents.set(
			second,
			stringify({ views: [{ name: 'Board', type: 'jira-kanban', jiraKanban: JSON.stringify(different) }] }),
		);
		x.h.app.vault.trigger('modify', second);
		expect(await x.runtime.run(x.view, x.source.ref, operation)).toBeNull();
		expect(operation).not.toHaveBeenCalled();
		release();
		await vi.advanceTimersByTimeAsync(1);
		expect(await x.runtime.run(x.view, x.source.ref, operation)).toBe('ready');
		expect(operation).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(1);
	});

	it('cannot authorize a unique origin while a newly created Base has not been read', async () => {
		const x = await setup();
		const second = x.h.app.vault.seedFile('new.base', stringify(x.document));
		const read = x.h.app.vault.read.bind(x.h.app.vault);
		let release!: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		vi.spyOn(x.h.app.vault, 'read').mockImplementation(async (file) => {
			if (file === second) await barrier;
			return read(file);
		});
		x.h.app.vault.trigger('create', second);
		const operation = vi.fn(async () => 'unsafe');
		const result = x.runtime.run(x.view, x.source.ref, operation);
		expect(operation).not.toHaveBeenCalled();
		release();
		expect(await result).toBeNull();
		expect(operation).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(1);
	});

	it.each(['missing', 'ambiguous'] as const)('refuses a truly %s origin immediately', async (kind) => {
		const x = await setup();
		x.edit();
		if (kind === 'missing') await x.h.app.vault.delete(x.base);
		else {
			await x.h.app.vault.create('second.base', stringify(x.document));
			await Promise.resolve();
		}
		const operation = vi.fn(async () => 'unsafe');
		expect(await x.runtime.run(x.view, x.source.ref, operation)).toBeNull();
		expect(operation).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(1); // Only the production pending-refresh interval remains.
	});

	it.each([
		'delete',
		'replace',
		'rename',
		'ambiguous',
		'removed-view',
		'unregister',
		'dispose',
		'changed-config',
		'renamed-view',
	] as const)('cancels waiting on %s and releases its timer and scoped lock', async (kind) => {
		const x = await setup();
		x.edit();
		const operation = vi.fn(async () => 'unsafe');
		const result = x.runtime.run(x.view, x.source.ref, operation);
		if (kind === 'delete') await x.h.app.vault.delete(x.base);
		if (kind === 'replace') {
			const replacement = x.h.app.vault.seedFile(x.base.path, stringify(x.document), 101);
			x.h.app.vault.trigger('create', replacement);
		}
		if (kind === 'rename') await x.h.app.vault.rename(x.base, 'renamed.base');
		if (kind === 'ambiguous') await x.h.app.vault.create('second.base', stringify(x.document));
		if (kind === 'removed-view') {
			x.document.views = [];
			await x.h.app.vault.process(x.base, () => stringify(x.document));
		}
		if (kind === 'unregister') x.unregister();
		if (kind === 'dispose') x.h.dispose();
		if (kind === 'changed-config') {
			x.config.columnsByProperty['note.status'][0].label = 'Changed again';
			await x.save();
		}
		if (kind === 'renamed-view') {
			x.view.name = 'Other';
			await x.save();
		}
		expect(await result).toBeNull();
		expect(operation).not.toHaveBeenCalled();
		expect(x.runtime.isBusy(x.source.ref)).toBe(false);
		expect(vi.getTimerCount()).toBe(kind === 'dispose' ? 0 : 1);
	});

	it('times out without dispatch or polling if the host never persists the requested config', async () => {
		const x = await setup();
		x.edit();
		const operation = vi.fn(async () => 'unsafe');
		const result = x.runtime.run(x.view, x.source.ref, operation);
		await vi.advanceTimersByTimeAsync(5_000);
		expect(await result).toBeNull();
		expect(operation).not.toHaveBeenCalled();
		expect(x.runtime.isBusy(x.source.ref)).toBe(false);
		expect(vi.getTimerCount()).toBe(1); // Only the production pending-refresh interval remains.
	});
});
