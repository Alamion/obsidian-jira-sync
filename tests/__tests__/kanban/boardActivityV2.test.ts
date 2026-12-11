import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardActivityStore } from '../../../src/kanban/boardActivity';
import { Platform } from 'obsidian';
import fs from 'node:fs/promises';
import { join } from 'node:path';

const path = 'plugin/kanban-activity.json';
const stores: BoardActivityStore[] = [];
const ownedDirectories: string[] = [];
const event = {
	level: 'info' as const,
	kind: 'order' as const,
	result: 'success' as const,
	boardPath: 'Review.base',
	viewId: 'view-1',
	viewName: 'Review',
	notePath: 'Note.md',
	noteCtime: 12,
};
function setup(saved?: string) {
	const files = new Map<string, string>(saved === undefined ? [] : [[path, saved]]);
	const adapter = {
		exists: vi.fn(async (name: string) => files.has(name)),
		read: vi.fn(async (name: string) => files.get(name)!),
		write: vi.fn(async (name: string, raw: string) => {
			files.set(name, raw);
		}),
		process: vi.fn(async (name: string, update: (raw: string) => string) => {
			const raw = update(files.get(name)!);
			files.set(name, raw);
			return raw;
		}),
	};
	const store = new BoardActivityStore(adapter, path);
	stores.push(store);
	return { store, adapter, files };
}
afterEach(async () => {
	for (const store of stores.splice(0)) {
		store.dispose();
		await store.flush();
	}
	vi.restoreAllMocks();
	for (const directory of ownedDirectories.splice(0)) await fs.rm(directory, { recursive: true, force: true });
});
describe('separate bounded board activity', () => {
	it('uses the Vault adapter on mobile even if a base-path capability is present', async () => {
		const desktop = Platform.isDesktopApp;
		Platform.isDesktopApp = false;
		try {
			const h = setup();
			const store = new BoardActivityStore({ ...h.adapter, getBasePath: () => '/not-a-desktop-vault' }, path);
			stores.push(store);
			await store.ready;
			const write = vi.spyOn(fs, 'writeFile');
			store.append(event);
			await store.flush();
			expect(write).not.toHaveBeenCalled();
			expect(h.adapter.write).toHaveBeenCalledOnce();
			expect(store.problem).toBeNull();
		} finally {
			Platform.isDesktopApp = desktop;
		}
	});
	it('publishes desktop history by atomic replacement, keeping the old complete file until rename', async () => {
		await fs.mkdir('tmp', { recursive: true });
		const root = await fs.mkdtemp(join(process.cwd(), 'tmp/activity-atomic-'));
		ownedDirectories.push(root);
		await fs.mkdir(join(root, 'plugin'));
		const previous = JSON.stringify({ schemaVersion: 1, events: [] });
		await fs.writeFile(join(root, path), previous);
		const adapter = {
			...setup().adapter,
			getBasePath: () => root,
			exists: async () => true,
			read: async () => fs.readFile(join(root, path), 'utf8'),
		};
		const store = new BoardActivityStore(adapter, path);
		stores.push(store);
		await store.ready;
		const rename = fs.rename.bind(fs);
		let release!: () => void;
		vi.spyOn(fs, 'rename').mockImplementationOnce(async (source, destination) => {
			await new Promise<void>((resolve) => {
				release = resolve;
			});
			await rename(source, destination);
		});
		store.append(event);
		const pending = store.flush();
		await vi.waitFor(() => expect(release).toBeTypeOf('function'));
		expect(await fs.readFile(join(root, path), 'utf8')).toBe(previous);
		release();
		await pending;
		expect(JSON.parse(await fs.readFile(join(root, path), 'utf8')).events).toHaveLength(1);
		expect(adapter.process).not.toHaveBeenCalled();
		expect(store.problem).toBeNull();
	});
	it('a failed desktop rename never truncates existing history or leaves a scratch file', async () => {
		await fs.mkdir('tmp', { recursive: true });
		const root = await fs.mkdtemp(join(process.cwd(), 'tmp/activity-atomic-'));
		ownedDirectories.push(root);
		await fs.mkdir(join(root, 'plugin'));
		const previous = JSON.stringify({ schemaVersion: 1, events: [] });
		await fs.writeFile(join(root, path), previous);
		const adapter = { ...setup().adapter, getBasePath: () => root, read: async () => previous };
		const store = new BoardActivityStore(adapter, path);
		stores.push(store);
		adapter.exists.mockResolvedValue(true);
		await store.ready;
		vi.spyOn(fs, 'rename').mockRejectedValue(new Error('interrupted publication'));
		store.append(event);
		await store.flush();
		expect(store.problem).toBe('save-failed');
		expect(await fs.readFile(join(root, path), 'utf8')).toBe(previous);
		expect(await fs.readdir(join(root, 'plugin'))).toEqual(['kanban-activity.json']);
	});
	it('persists scope, severity, date and exact note identity separately from settings/journals', async () => {
		const h = setup();
		await h.store.ready;
		h.store.append(event);
		await h.store.flush();
		const saved = JSON.parse(h.files.get(path)!);
		expect(saved.schemaVersion).toBe(1);
		expect(saved.events[0]).toMatchObject(event);
		expect(Number.isFinite(saved.events[0].at)).toBe(true);
		expect(h.store.read('Other.base', 'view-1')).toEqual([]);
		expect(h.store.read('Review.base', 'other-view')).toEqual([]);
		expect(h.adapter.write.mock.calls.every((call) => call[0] === path)).toBe(true);
		h.store.append(event);
		await h.store.flush();
		expect(h.adapter.process).toHaveBeenCalled();
	});
	it('retains at most 500 events and returns independent newest-first copies', async () => {
		const h = setup();
		await h.store.ready;
		for (let index = 0; index < 505; index++) h.store.append({ ...event, operationId: String(index) });
		const rows = h.store.read(event.boardPath, event.viewId);
		expect(rows).toHaveLength(500);
		expect(rows[0].operationId).toBe('504');
		expect(rows[499].operationId).toBe('5');
		rows[0].viewName = 'tampered';
		expect(h.store.read(event.boardPath, event.viewId)[0].viewName).toBe('Review');
	});
	it.each([
		{ schemaVersion: 2, events: [] },
		{ schemaVersion: 1, events: [{ secret: 'must-preserve' }] },
		{ schemaVersion: 1, events: [], unsupported: true },
	])('preserves unsupported history instead of overwriting it: %j', async (saved) => {
		const original = JSON.stringify(saved),
			h = setup(original);
		await h.store.ready;
		h.store.append(event);
		await h.store.flush();
		expect(h.store.problem).toBe('unreadable');
		expect(h.store.read(event.boardPath, event.viewId)).toHaveLength(1);
		expect(h.files.get(path)).toBe(original);
		expect(h.adapter.write).not.toHaveBeenCalled();
	});
	it('drops raw API details and does not copy extra credential/body fields', async () => {
		const h = setup();
		await h.store.ready;
		h.store.append({
			...event,
			reason: 'jira-http-403: SECRET_RESPONSE',
			headers: { Authorization: 'Bearer SECRET_TOKEN' },
			body: 'SECRET_BODY',
		} as never);
		await h.store.flush();
		const saved = h.files.get(path)!;
		expect(saved).not.toContain('SECRET');
		expect(JSON.parse(saved).events[0].reason).toBe('jira-http-403');
	});
	it('rejects ambiguous note links without their creation identity', async () => {
		const h = setup();
		await h.store.ready;
		h.store.append({ ...event, noteCtime: undefined } as never);
		expect(h.store.read(event.boardPath, event.viewId)).toHaveLength(0);
	});
	it('keeps the original history intact when atomic processing fails', async () => {
		const original = JSON.stringify({ schemaVersion: 1, events: [] }),
			h = setup(original);
		await h.store.ready;
		h.adapter.process.mockRejectedValue(new Error('process-failed'));
		h.store.append(event);
		await h.store.flush();
		expect(h.store.problem).toBe('save-failed');
		expect(h.files.get(path)).toBe(original);
		expect(h.store.read(event.boardPath, event.viewId)).toHaveLength(1);
	});
	it('serializes old-writer completion before a reloaded store reads/merges new events', async () => {
		const h = setup();
		await h.store.ready;
		let release!: () => void;
		h.adapter.write.mockImplementationOnce(async (name, raw) => {
			await new Promise<void>((resolve) => {
				release = resolve;
			});
			h.files.set(name, raw);
		});
		h.store.append({ ...event, operationId: 'old' });
		const pending = h.store.flush();
		await vi.waitFor(() => expect(release).toBeTypeOf('function'));
		h.store.dispose();
		const reloaded = new BoardActivityStore(h.adapter, path);
		stores.push(reloaded);
		reloaded.append({ ...event, operationId: 'new' });
		release();
		await pending;
		await reloaded.ready;
		await reloaded.flush();
		expect(JSON.parse(h.files.get(path)!).events.map((item: { operationId: string }) => item.operationId)).toEqual([
			'old',
			'new',
		]);
	});
	it('contains subscriber exceptions and never turns activity failures into operation failures', async () => {
		const h = setup();
		await h.store.ready;
		h.store.subscribe(() => {
			throw new Error('bad-renderer');
		});
		expect(() => h.store.append(event)).not.toThrow();
		await expect(h.store.flush()).resolves.toBeUndefined();
	});
	it('preserves an external history edit detected inside atomic processing', async () => {
		const h = setup(JSON.stringify({ schemaVersion: 1, events: [] }));
		await h.store.ready;
		const external = '{"schemaVersion":5,"events":[]}';
		h.files.set(path, external);
		h.store.append(event);
		await h.store.flush();
		expect(h.files.get(path)).toBe(external);
		expect(h.store.problem).toBe('save-failed');
		h.store.append(event);
		await h.store.flush();
		expect(h.files.get(path)).toBe(external);
	});
});
