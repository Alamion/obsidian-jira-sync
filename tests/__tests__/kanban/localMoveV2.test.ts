import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse, stringify } from 'yaml';
import { moveHarness } from './moveFixtures';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { boardRevisionsV2 } from '../../../src/kanban/config/operationConfig';
import { getPropertyOwnership } from '../../../src/kanban/moves/propertyOwnership';
import {
	LocalMoveService,
	getLocalMoveService,
	type LocalMoveEnvironment,
	type LocalMoveRequest,
} from '../../../src/kanban/moves/localMoveService';
import { localSourceValue, type LocalSourceValue } from '../../../src/file_operations/localKanbanMove';
import type { Scalar } from '../../../src/interfaces/kanban';
import type { SavedBoardOriginV2 } from '../../../src/kanban/kanbanRuntime';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const cleanup: Array<() => void> = [];
afterEach(() => {
	cleanup.splice(0).forEach((fn) => fn());
	vi.restoreAllMocks();
});
function deferred() {
	let resolve!: () => void;
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}
async function setup(value: LocalSourceValue = { kind: 'scalar', value: 'Todo' }, target: Scalar = 'Done') {
	const h = moveHarness();
	cleanup.push(h.dispose);
	// No connection, account or issue identity is necessary for local mode.
	h.settings.connections = [];
	const note = h.add();
	const fields: Record<string, unknown> = { key: 'BOARD-1', status: 'To Do', keep: 'intact' };
	if (value.kind === 'scalar') fields.stage = value.value;
	else if (value.kind === 'null') fields.stage = null;
	else if (value.kind === 'empty-string') fields.stage = '';
	h.app.vault.contents.set(note.file, `---\n${stringify(fields)}---\nBody stays intact.\n`);
	const config = emptyBoardConfigV2();
	config.viewId = 'local-view';
	config.mode = 'local';
	config.columnsByProperty['note.stage'] = [
		{ id: 'todo', label: 'Todo', representedValues: ['Todo'], collapsed: false },
		{ id: 'done', label: 'Done', representedValues: [target], collapsed: false },
	];
	const ownership = getPropertyOwnership(h.plugin);
	await ownership.reserve('stage', { basePath: 'local.base', viewId: config.viewId });
	const origin: SavedBoardOriginV2 = {
		basePath: 'local.base',
		baseCtime: 200,
		viewName: 'Local',
		raw: JSON.stringify(config),
		sourceRevision: 'source-v1',
	};
	let member = true,
		token = 'generation-1';
	const environment: LocalMoveEnvironment = {
		current: (file) =>
			member && file === note.file ? { config, property: 'note.stage', sourceToken: token, origin } : null,
		verifyOrigin: vi.fn(async () => true),
	};
	const request: LocalMoveRequest = {
		operationId: 'local-1',
		file: note.file,
		path: note.file.path,
		ctime: note.file.stat.ctime,
		property: 'note.stage',
		expected: value,
		targetColumnId: 'done',
		operationalRevision: boardRevisionsV2(config).operational,
		sourceToken: token,
		origin: { ...origin },
	};
	const service = getLocalMoveService(h.plugin);
	const fm = () =>
		parse(/^---\n([\s\S]*?)\n---/.exec(h.app.vault.contents.get(note.file)!)![1]) as Record<string, unknown>;
	const setValue = (next: unknown) => {
		const fields = fm();
		fields.stage = next;
		h.app.vault.contents.set(note.file, `---\n${stringify(fields)}---\nBody stays intact.\n`);
	};
	return {
		...h,
		note,
		config,
		origin,
		ownership,
		environment,
		request,
		service,
		fm,
		setValue,
		remove: () => {
			member = false;
		},
		invalidate: () => {
			token = 'generation-2';
		},
	};
}
describe('local-only move worker (not yet connected to board)', () => {
	it('preflight publishes guarded scalar destinations without writes or Jira reads', async () => {
		const h = await setup();
		const before = h.app.vault.contents.get(h.note.file);
		const permissions = await h.service.preflight(h.request, ['done', 'no-value'], h.environment);
		expect(permissions.map((p) => p.state)).toEqual(['allowed', 'blocked']);
		expect(h.app.fileManager.writes).toHaveLength(0);
		expect(h.app.vault.contents.get(h.note.file)).toBe(before);
		expect(h.http).not.toHaveBeenCalled();
		await h.ownership.release('stage', { basePath: 'local.base', viewId: 'local-view' });
		expect(await h.service.preflight(h.request, ['done'], h.environment)).toMatchObject([
			{ state: 'blocked', reason: 'local-property-not-owned' },
		]);
	});
	it('publishes exact-file uncertainty, protects note mutations and observes a later modify event without replay', async () => {
		const h = await setup(),
			notify = vi.fn();
		const off = h.service.subscribe(notify);
		h.service.subscribe(() => {
			throw new Error('broken view');
		});
		const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			await original(file, callback);
			throw new Error('lost ack');
		});
		expect((await h.service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		expect(h.service.states(h.note.file)).toMatchObject([{ kind: 'local-unconfirmed', property: 'note.stage' }]);
		expect(h.service.blocksNoteMutation(h.request.path, h.request.ctime)).toBe(true);
		expect(await h.service.preflight(h.request, ['done'], h.environment)).toMatchObject([
			{ state: 'blocked', reason: 'local-verification-required' },
		]);
		h.setValue('External');
		h.app.vault.trigger('modify', h.note.file);
		await h.service.refresh(h.note.file, h.request.path, h.request.ctime, h.request.property);
		expect(h.service.states(h.note.file)).toEqual([]);
		expect(h.service.blocksNoteMutation(h.request.path, h.request.ctime)).toBe(false);
		expect(h.fm().stage).toBe('External');
		expect(h.app.fileManager.writes).toHaveLength(1);
		expect(notify).toHaveBeenCalled();
		off();
	});
	it.each<Scalar>(['Done', 0, false])(
		'writes only the saved scalar target %j without credentials, journal or Jira calls',
		async (target) => {
			const h = await setup(undefined, target);
			const protectedSettings = JSON.stringify(h.settings),
				before = h.fm();
			expect(await h.service.move(h.request, h.environment)).toEqual({
				kind: 'confirmed',
				operationId: 'local-1',
				observed: { kind: 'scalar', value: target },
			});
			expect(h.fm()).toEqual({ ...before, stage: target });
			expect(h.app.vault.contents.get(h.note.file)).toContain('Body stays intact.\n');
			expect(JSON.stringify(h.settings)).toBe(protectedSettings);
			expect(h.ledger).toEqual([]);
			expect(h.http).not.toHaveBeenCalled();
		},
	);
	it.each<LocalSourceValue>([{ kind: 'missing' }, { kind: 'null' }, { kind: 'empty-string' }])(
		'moves out of the tagged no-value source %j',
		async (value) => {
			const h = await setup(value);
			expect((await h.service.move(h.request, h.environment)).kind).toBe('confirmed');
		},
	);
	it('creates frontmatter for an ordinary note without a header', async () => {
		const h = await setup({ kind: 'missing' });
		h.app.vault.contents.set(h.note.file, 'An ordinary note.\n');
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			const frontmatter: Record<string, unknown> = {};
			callback(frontmatter);
			h.app.fileManager.writes.push({ file, frontmatter });
			await h.app.vault.process(file, (body) => `---\n${stringify(frontmatter)}---\n${body}`);
		});
		expect((await h.service.move(h.request, h.environment)).kind).toBe('confirmed');
		expect(h.app.vault.contents.get(h.note.file)).toContain('An ordinary note.\n');
	});
	it('rejects missing → null races despite the shared No value display bucket', async () => {
		const h = await setup({ kind: 'missing' });
		h.setValue(null);
		expect(await h.service.move(h.request, h.environment)).toMatchObject({
			kind: 'blocked',
			reason: 'local-source-changed',
		});
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it('same scalar is a no-op with no host write or remote access', async () => {
		const h = await setup({ kind: 'scalar', value: 'Done' });
		expect((await h.service.move(h.request, h.environment)).kind).toBe('noop');
		expect(h.app.fileManager.writes).toHaveLength(0);
		expect(h.http).not.toHaveBeenCalled();
	});
	it.each(['missing', 'empty', 'multiple', 'duplicate'])(
		'rejects unsupported target %s before any write',
		async (kind) => {
			const h = await setup();
			if (kind === 'missing') h.request.targetColumnId = 'no-value';
			if (kind === 'empty') h.config.columnsByProperty['note.stage'][1].representedValues = [''];
			if (kind === 'multiple') h.config.columnsByProperty['note.stage'][1].representedValues = ['Done', 'Review'];
			if (kind === 'duplicate') h.config.columnsByProperty['note.stage'][0].representedValues = ['Done'];
			h.request.operationalRevision = boardRevisionsV2(h.config).operational;
			expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
			expect(h.app.fileManager.writes).toHaveLength(0);
		},
	);
	it.each(['formula.stage', 'file.name'])('rejects non-note grouping %s', async (property) => {
		const h = await setup();
		h.request.property = property;
		expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
	});
	it.each(['membership', 'generation', 'configuration', 'mode', 'origin'])('rejects stale %s', async (kind) => {
		const h = await setup();
		if (kind === 'membership') h.remove();
		if (kind === 'generation') h.invalidate();
		if (kind === 'configuration') h.config.columnsByProperty['note.stage'][1].representedValues = ['Different'];
		if (kind === 'mode') h.config.mode = 'jira';
		if (kind === 'origin') vi.mocked(h.environment.verifyOrigin).mockResolvedValue(false);
		expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it('rechecks ownership, current source and expected scalar inside processFrontMatter', async () => {
		for (const fault of ['ownership', 'source', 'value']) {
			const h = await setup();
			const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
			vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
				if (fault === 'ownership') h.settings.localStageProperties = { schemaVersion: 1, properties: {} };
				if (fault === 'source') h.invalidate();
				if (fault === 'value') h.setValue('External');
				await original(file, callback);
			});
			expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
			expect(h.app.fileManager.writes).toHaveLength(0);
		}
	});
	it.each(['registry', 'mapping', 'pending', 'released'])('blocks %s policy conflicts', async (kind) => {
		const h = await setup();
		if (kind === 'registry') h.settings.localStageProperties = { schemaVersion: 9 };
		if (kind === 'mapping')
			h.settings.fieldMapping.fieldMappingsStrings.stage = { fromJira: '()=>1', toJira: '()=>1' };
		if (kind === 'pending')
			h.settings.pendingKanbanSync = {
				schemaVersion: 1,
				entries: [{ localProperty: 'stage', statusProperty: 'status' }],
			} as never;
		if (kind === 'released') await h.ownership.release('stage', { basePath: 'local.base', viewId: 'local-view' });
		expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it('does not select a replacement note with the same path/key or accept a renamed target', async () => {
		for (const replace of [true, false]) {
			const h = await setup();
			if (replace) h.app.vault.seedFile(h.request.path, h.app.vault.contents.get(h.note.file), h.request.ctime);
			else h.note.file.path = 'renamed.md';
			expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
			expect(h.app.fileManager.writes).toHaveLength(0);
		}
	});
	it('a known pre-assignment host failure is blocked, not an unconfirmed move', async () => {
		const h = await setup();
		h.app.fileManager.failNext = new Error('disk not opened');
		expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
		expect(await h.service.refresh(h.note.file, h.request.path, h.request.ctime, 'note.stage')).toEqual({
			kind: 'none',
		});
	});
	it('a persisted write with lost acknowledgement blocks repeats until a read-only observation', async () => {
		const h = await setup();
		const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			await original(file, callback);
			throw new Error('lost acknowledgement with secret');
		});
		expect(await h.service.move(h.request, h.environment)).toMatchObject({
			kind: 'local-unconfirmed',
			reason: 'local-operation-failed',
		});
		expect(h.fm().stage).toBe('Done');
		expect((await h.service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		expect(h.app.fileManager.writes).toHaveLength(1);
		expect(await h.service.refresh(h.note.file, h.request.path, h.request.ctime, 'note.stage')).toEqual({
			kind: 'observed',
			operationId: 'local-1',
			observed: { kind: 'scalar', value: 'Done' },
			relation: 'target',
		});
		expect(
			(await h.service.move({ ...h.request, expected: { kind: 'scalar', value: 'Done' } }, h.environment)).kind,
		).toBe('noop');
		expect(h.ledger).toEqual([]);
	});
	it('assignment followed by failed commit observes source without replay', async () => {
		const h = await setup();
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (_file, callback) => {
			callback(h.fm());
			throw new Error('write failed');
		});
		expect((await h.service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		expect(await h.service.refresh(h.note.file, h.request.path, h.request.ctime, 'note.stage')).toMatchObject({
			kind: 'observed',
			relation: 'source',
		});
		expect(h.fm().stage).toBe('Todo');
		expect(h.app.fileManager.writes).toHaveLength(0);
	});
	it('failed readback retains an unconfirmed barrier; refresh coalesces, reports external edits and never writes', async () => {
		const h = await setup(),
			original = h.app.vault.read.bind(h.app.vault);
		let fail = false;
		vi.spyOn(h.app.vault, 'read').mockImplementation(async (file) => {
			if (fail) throw new Error('disk offline');
			return original(file);
		});
		const write = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			await write(file, callback);
			fail = true;
		});
		expect((await h.service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		expect((await h.service.refresh(h.note.file, h.request.path, h.request.ctime, 'note.stage')).kind).toBe(
			'local-unconfirmed',
		);
		expect((await h.service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		fail = false;
		h.setValue('External');
		const gate = deferred();
		vi.mocked(h.app.vault.read).mockImplementationOnce(async (file) => {
			await gate.promise;
			return original(file);
		});
		const one = h.service.refresh(h.note.file, h.request.path, h.request.ctime, 'note.stage');
		const two = h.service.refresh(h.note.file, h.request.path, h.request.ctime, 'note.stage');
		expect(two).toBe(one);
		gate.resolve();
		expect(await one).toMatchObject({
			kind: 'observed',
			relation: 'external',
			observed: { kind: 'scalar', value: 'External' },
		});
		expect(h.app.fileManager.writes).toHaveLength(1);
	});
	it('holds ownership through verification; release waits and repeats do not queue', async () => {
		const h = await setup(),
			entered = deferred(),
			release = deferred();
		const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			entered.resolve();
			await release.promise;
			await original(file, callback);
		});
		const moving = h.service.move(h.request, h.environment);
		await entered.promise;
		let released = false;
		const releasing = h.ownership.release('stage', { basePath: 'local.base', viewId: 'local-view' }).then(() => {
			released = true;
		});
		expect((await h.service.move(h.request, h.environment)).kind).toBe('blocked');
		expect(released).toBe(false);
		release.resolve();
		expect((await moving).kind).toBe('confirmed');
		await releasing;
		expect(released).toBe(true);
	});
	it('a wrong-file refresh cannot stick a failed coalesced read or select a replacement', async () => {
		const h = await setup();
		const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			await original(file, callback);
			throw new Error('lost ack');
		});
		expect((await h.service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		const other = h.app.vault.seedFile('other.md', 'Other', 101);
		expect((await h.service.refresh(other, h.request.path, h.request.ctime, h.request.property)).kind).toBe(
			'local-unconfirmed',
		);
		expect(await h.service.refresh(h.note.file, h.request.path, h.request.ctime, h.request.property)).toMatchObject(
			{ kind: 'observed', relation: 'target' },
		);
	});
	it('bounds uncertain state without evicting an unsafe target, and restart reads data without replay', async () => {
		const h = await setup(),
			service = new LocalMoveService(h.plugin, 1);
		const original = h.app.fileManager.processFrontMatter.bind(h.app.fileManager);
		vi.spyOn(h.app.fileManager, 'processFrontMatter').mockImplementationOnce(async (file, callback) => {
			await original(file, callback);
			throw new Error('unknown');
		});
		expect((await service.move(h.request, h.environment)).kind).toBe('local-unconfirmed');
		expect(await service.move({ ...h.request, path: 'other.md' }, h.environment)).toMatchObject({
			kind: 'blocked',
			reason: 'local-verification-capacity',
		});
		const restarted = new LocalMoveService(h.plugin);
		expect(
			(await restarted.move({ ...h.request, expected: localSourceValue(h.fm(), 'note.stage') }, h.environment))
				.kind,
		).toBe('noop');
		expect(h.app.fileManager.writes).toHaveLength(1);
	});
});
