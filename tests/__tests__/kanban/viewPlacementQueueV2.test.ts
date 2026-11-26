import { describe, expect, it, vi } from 'vitest';
import { emptyBoardConfigV2, encodeBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { positionCardV2 } from '../../../src/kanban/moves/manualOrder';
import { ViewPlacementQueueV2 } from '../../../src/kanban/moves/viewPlacementQueue';

const a = { path: 'a.md', fileCtime: 1 },
	b = { path: 'b.md', fileCtime: 2 },
	c = { path: 'c.md', fileCtime: 3 };
const edit =
	(source = c, anchor = a) =>
	(config: ReturnType<typeof emptyBoardConfigV2>) =>
		positionCardV2(config, {
			property: 'note.status',
			columnId: 'todo',
			source,
			anchor,
			side: 'before',
			visibleSiblings: [a, b, c],
		});
function setup() {
	const config = emptyBoardConfigV2();
	config.viewId = 'queue';
	config.mode = 'jira';
	config.columnsByProperty['note.status'] = [
		{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
	];
	let raw: unknown = encodeBoardConfigV2(config);
	let origin = { basePath: 'board.base', baseCtime: 20, viewName: 'Board', sourceRevision: 'source', raw };
	const gates: Array<() => void> = [];
	let fail = false;
	const changed = vi.fn(),
		setRaw = vi.fn((next: string) => {
			raw = next;
		});
	const host = {
		readOrigin: () => (origin.raw === raw ? { ...origin } : null),
		setRaw,
		verify: vi.fn(async (next: string) => {
			await new Promise<void>((resolve) => gates.push(resolve));
			if (fail || raw !== next) return false;
			origin = { ...origin, raw: next };
			return true;
		}),
	};
	const owner = {};
	const queue = new ViewPlacementQueueV2(owner, host, () => raw, changed);
	const order = () => queue.projection(raw)?.cardPlacement['note.status']?.manualOrder.todo.map((e) => e.path);
	return {
		queue,
		host,
		order,
		changed,
		setRaw,
		gates,
		config,
		secondQueue: () => new ViewPlacementQueueV2(owner, host, () => raw, changed),
		raw: () => raw,
		external: (next: string) => {
			raw = next;
		},
		fail: () => {
			fail = true;
		},
	};
}
describe('optimistic own-placement queue', () => {
	it('projects immediately and accepts another edit while saved origin is awaiting acknowledgement', async () => {
		const h = setup(),
			first = h.queue.enqueue(edit(), () => true);
		expect(h.order()).toEqual(['c.md', 'a.md', 'b.md']);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		expect(h.host.readOrigin()).toBeNull();
		const second = h.queue.enqueue(edit(b, c), () => true);
		expect(h.order()).toEqual(['b.md', 'c.md', 'a.md']);
		h.gates.shift()!();
		await expect(first).resolves.toEqual({ kind: 'confirmed' });
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		h.gates.shift()!();
		await expect(second).resolves.toEqual({ kind: 'confirmed' });
		await vi.waitFor(() => expect(h.queue.active).toBe(false));
		expect(h.setRaw).toHaveBeenCalledTimes(2);
		expect(
			JSON.parse(String(h.raw())).cardPlacement['note.status'].manualOrder.todo.map(
				(e: { path: string }) => e.path,
			),
		).toEqual(['b.md', 'c.md', 'a.md']);
	});
	it('coalesces same-turn edits into one verified Base save', async () => {
		const h = setup(),
			first = h.queue.enqueue(edit(), () => true),
			second = h.queue.enqueue(edit(b, c), () => true);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		h.gates.shift()!();
		await Promise.all([first, second]);
		expect(h.setRaw).toHaveBeenCalledOnce();
	});
	it('never accepts an external raw edit as acknowledgement of an own save', async () => {
		const h = setup(),
			result = h.queue.enqueue(edit(), () => true);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		h.external('external bytes');
		expect(await h.queue.enqueue(edit(b, c), () => true)).toMatchObject({ kind: 'blocked' });
		h.gates.shift()!();
		expect(await result).toEqual({ kind: 'unconfirmed' });
		expect(h.queue.unconfirmed).toBe(true);
		expect(h.queue.projection(h.raw())).toBeNull();
		expect(h.setRaw).toHaveBeenCalledOnce();
	});
	it('rechecks queued source validation after the previous save releases', async () => {
		const h = setup(),
			first = h.queue.enqueue(edit(), () => true);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		let valid = true;
		const second = h.queue.enqueue(edit(b, c), () => valid);
		valid = false;
		h.gates.shift()!();
		await first;
		expect(await second).toMatchObject({ kind: 'blocked' });
		expect(h.setRaw).toHaveBeenCalledOnce();
	});
	it('does not allow placement transforms to change operational or appearance settings', async () => {
		const h = setup();
		expect(
			await h.queue.enqueue(
				(config) => ({ ...config, mode: 'local' }),
				() => true,
			),
		).toMatchObject({ kind: 'blocked' });
		expect(
			await h.queue.enqueue(
				(config) => ({ ...config, presentation: { columnWidth: 999 } }),
				() => true,
			),
		).toMatchObject({ kind: 'blocked' });
		expect(h.setRaw).not.toHaveBeenCalled();
	});
	it('retains uncertainty and blocks repeats rather than replaying a possibly saved edit', async () => {
		const h = setup(),
			first = h.queue.enqueue(edit(), () => true);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		h.fail();
		h.gates.shift()!();
		expect(await first).toEqual({ kind: 'unconfirmed' });
		expect(await h.queue.enqueue(edit(b, c), () => true)).toMatchObject({
			kind: 'blocked',
			reason: 'board-save-unconfirmed',
		});
		expect(h.queue.reset()).toBe(false);
		expect(h.setRaw).toHaveBeenCalledOnce();
	});
	it('disposal before dispatch makes no Base write', async () => {
		const h = setup(),
			result = h.queue.enqueue(edit(), () => true);
		h.queue.dispose();
		expect(await result).toMatchObject({ kind: 'blocked' });
		expect(h.setRaw).not.toHaveBeenCalled();
	});
	it('reconciles a captured raw origin only through acknowledged own placement saves', async () => {
		const h = setup(),
			captured = h.host.readOrigin()!;
		const saved = h.queue.enqueue(edit(), () => true);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		expect(h.queue.captureOrigin()).toEqual(captured);
		expect(h.queue.reconcile(captured)).toBeNull();
		h.gates.shift()!();
		await saved;
		await h.queue.waitForIdle();
		expect(h.queue.reconcile(captured)).toEqual(h.host.readOrigin());
		expect(h.queue.owns(captured.raw)).toBe(false);
		expect(h.queue.owns(h.raw())).toBe(false);
		expect(h.queue.reconcile({ ...captured, sourceRevision: 'external-source' })).toBeNull();
		expect(h.queue.reconcile({ ...captured, baseCtime: 200 })).toBeNull();
		expect(h.queue.reconcile({ ...captured, raw: 'foreign' })).toBeNull();
		h.external('external-edit');
		expect(h.queue.reconcile(captured)).toBeNull();
	});
	it('serializes separate view instances and rejects the stale instance rather than overwriting', async () => {
		const h = setup(),
			other = h.secondQueue();
		const first = h.queue.enqueue(edit(), () => true);
		const second = other.enqueue(edit(b, c), () => true);
		await vi.waitFor(() => expect(h.gates).toHaveLength(1));
		expect(h.setRaw).toHaveBeenCalledOnce();
		h.gates.shift()!();
		await first;
		expect(await second).toMatchObject({ kind: 'blocked', reason: 'board-draft-conflict' });
		expect(h.setRaw).toHaveBeenCalledOnce();
		expect(other.unconfirmed).toBe(true);
	});
});
