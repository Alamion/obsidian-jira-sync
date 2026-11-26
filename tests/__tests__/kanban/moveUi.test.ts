import { afterEach, describe, expect, it, vi } from 'vitest';
import { stringify } from 'yaml';
import { BasesEntry, BasesQueryResult, BasesView, BasesViewConfig, QueryController, StringValue } from 'obsidian';
import { KanbanColumnsModal } from '../../../src/modals/kanbanColumns';
import { snapshotResults } from '../../../src/kanban/boardModel';
import { KanbanRuntime } from '../../../src/kanban/kanbanRuntime';
import { createJiraKanbanViewClass } from '../../../src/kanban/JiraKanbanView';
import { KanbanMoveModal } from '../../../src/modals/kanbanMove';
import { moveReason } from '../../../src/kanban/moveMessages';
import { moveHarness, request } from './moveFixtures';
import { fetchAndOpenIssue } from '../../../src/commands/getIssue';
import { captureKanbanNote } from '../../../src/file_operations/kanbanMove';
import { canRequestScopedMutation } from '../../../src/api/nodeMutationTransport';
import type { KanbanViewSource } from '../../../src/kanban/kanbanRuntime';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
const disposers: Array<() => void> = [];
afterEach(() => {
	disposers.splice(0).forEach((dispose) => dispose());
	vi.useRealTimers();
	vi.restoreAllMocks();
	window.localStorage.removeItem('language');
	document.body.replaceChildren();
});
async function setup() {
	vi.useFakeTimers();
	const h = moveHarness();
	disposers.push(h.dispose);
	const source = h.add('BOARD-1', 'a', 'issues/one.md');
	const document = {
		filters: { and: ['file.inFolder("issues")', 'file.ext == "md"'] },
		views: [
			{
				type: 'jira-kanban',
				name: 'Board',
				jiraKanban: JSON.stringify(source.source.config),
				groupBy: { property: 'note.status' },
			},
		],
	};
	const base = h.app.vault.seedFile('board.base', stringify(document));
	const runtime = new KanbanRuntime(h.plugin);
	await runtime.registerLifecycle();
	const config = new BasesViewConfig({ name: 'Board', jiraKanban: JSON.stringify(source.source.config) });
	const controller = new QueryController(h.app, config);
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const View = createJiraKanbanViewClass(BasesView, () => 'https://jira.invalid/context', runtime);
	const view = new View(controller, root);
	view.load();
	disposers.push(() => view.unload());
	const entry = () =>
		new BasesEntry(source.file, {
			key: new StringValue('BOARD-1'),
			status: new StringValue('To Do'),
			summary: new StringValue('One'),
		});
	controller.replaceResults(new BasesQueryResult([entry()]));
	await vi.advanceTimersByTimeAsync(20);
	return { h, runtime, source, base, document, controller, root, view, entry };
}
describe('shared board move UI and origin guards', () => {
	it('invalidates captured membership when a newer query cannot be read', async () => {
		const x = await setup();
		const provider = (x.view as unknown as { sourceView: KanbanViewSource }).sourceView;
		const version = provider.source(x.source.ref)!.dataGeneration;
		const results = new BasesQueryResult([x.entry()]);
		Object.defineProperty(results, 'groupedData', {
			get: () => {
				throw new Error('unreadable query');
			},
		});
		x.controller.replaceResults(results);
		expect(provider.source(x.source.ref)).toBeNull();
		expect(
			await x.runtime.run(provider, x.source.ref, (service) =>
				service.move({ ...request(x.source.ref), dataGeneration: version }),
			),
		).toMatchObject({ kind: 'blocked', reason: 'not-a-board-member' });
		expect(x.h.ledger).toEqual([]);
		x.controller.replaceResults(new BasesQueryResult([x.entry()]));
		expect(provider.source(x.source.ref)!.dataGeneration).not.toBe(version);
	});
	it('retains an issue intent across unrelated query changes and invalidates its own changes or removal', async () => {
		const x = await setup();
		const other = x.h.add('BOARD-2', 'a', 'issues/two.md');
		const entry = (value: string) =>
			new BasesEntry(other.file, {
				key: new StringValue('BOARD-2'),
				status: new StringValue(value),
			});
		const provider = (x.view as unknown as { sourceView: KanbanViewSource }).sourceView;
		x.controller.replaceResults(new BasesQueryResult([x.entry(), entry('To Do')]));
		const version = provider.source(x.source.ref)!.dataGeneration;
		x.controller.replaceResults(new BasesQueryResult([x.entry(), entry('Done')]));
		expect(provider.source(x.source.ref)!.dataGeneration).toBe(version);
		const result = await x.runtime.run(provider, x.source.ref, (service) =>
			service.move({ ...request(x.source.ref), dataGeneration: version }),
		);
		expect(result?.kind).toBe('success');
		expect(x.h.ledger.filter((call) => call.method.toUpperCase() !== 'GET')).toHaveLength(1);
		x.controller.replaceResults(
			new BasesQueryResult([
				new BasesEntry(x.source.file, {
					key: new StringValue('BOARD-1'),
					status: new StringValue('Done'),
				}),
				entry('Done'),
			]),
		);
		expect(provider.source(x.source.ref)!.dataGeneration).not.toBe(version);
		const changed = provider.source(x.source.ref)!.dataGeneration;
		x.controller.replaceResults(new BasesQueryResult([entry('Done')]));
		expect(provider.source(x.source.ref)).toBeNull();
		x.controller.replaceResults(new BasesQueryResult([x.entry(), entry('Done')]));
		expect(provider.source(x.source.ref)!.dataGeneration).not.toBe(changed);
	});
	it('keeps cards visible but disables mutation controls when the device has no supported transport', async () => {
		vi.mocked(canRequestScopedMutation).mockReturnValue(false);
		try {
			const x = await setup();
			expect(x.root.querySelector('.jira-kanban-card')).not.toBeNull();
			expect(x.root.querySelector('.jira-kanban-drag-handle')).toBeNull();
			expect(x.root.querySelector<HTMLButtonElement>('[data-action="move-to"]')?.disabled).toBe(true);
			expect(x.root.querySelector('.jira-kanban-readonly')?.textContent?.trim()).toBeTruthy();
			expect(x.h.ledger).toEqual([]);
		} finally {
			vi.mocked(canRequestScopedMutation).mockReturnValue(true);
		}
	});
	it('resolves a pinned exact view, moves through production service and recovers after view closure without replay', async () => {
		const x = await setup();
		const provider = {
			name: 'Board',
			config: () => x.source.source.config,
			source: () => ({ ...x.source.source, dataGeneration: 1 }),
		};
		const unregister = x.runtime.registerView(provider);
		x.h.fault({ lost: true });
		const result = await x.runtime.run(provider, x.source.ref, (service) => service.move(request(x.source.ref)));
		expect(result?.kind).toBe('pending-sync');
		unregister();
		x.view.unload();
		x.h.fault({});
		const mutations = x.h.ledger.filter((call) => call.method.toUpperCase() !== 'GET').length;
		expect(await x.runtime.service.refreshPending('explicit')).toMatchObject([{ kind: 'reconciled' }]);
		expect(x.runtime.store.pending()).toEqual([]);
		expect(x.h.ledger.filter((call) => call.method.toUpperCase() !== 'GET')).toHaveLength(mutations);
	});
	it('restores pending and outdated warnings before rendering, disables repeat moves and retains notices when a card disappears', async () => {
		const x = await setup();
		const capture = await captureKanbanNote(x.h.plugin, x.h.environment, x.source.ref, 'note.status');
		await x.runtime.store.recordOutdated({
			connectionId: 'a',
			expectedBaseUrl: capture.context.expectedBaseUrl,
			expectedAccount: capture.context.expectedAccount,
			issueKey: 'BOARD-1',
			filePath: x.source.file.path,
			fileCtime: x.source.file.stat.ctime,
			statusProperty: 'status',
			mappingSignature: capture.statusMappingSignature,
			observedLocalStatus: 'To Do',
			observedJiraStatus: { id: '2', name: 'In Progress' },
			observedAt: 1,
		});
		x.h.fault({ lost: true });
		const provider = { name: 'Board', config: () => x.source.source.config, source: () => x.source.source };
		disposers.push(x.runtime.registerView(provider));
		await x.runtime.run(provider, x.source.ref, (service) => service.move(request(x.source.ref)));
		x.controller.replaceResults(new BasesQueryResult([x.entry()]));
		await vi.advanceTimersByTimeAsync(20);
		expect(x.root.querySelector('.jira-kanban-pending-badge')?.textContent).toContain('Pending synchronization');
		expect(x.root.querySelector('.jira-kanban-outdated-status')?.textContent).toContain('Local status is outdated');
		expect(x.root.querySelector<HTMLButtonElement>('[data-action="move-to"]')?.disabled).toBe(true);
		const reopenedRoot = document.createElement('div');
		const Reopened = createJiraKanbanViewClass(BasesView, () => 'https://jira.invalid/context', x.runtime);
		const reopened = new Reopened(x.controller, reopenedRoot);
		expect(reopenedRoot.querySelector('.jira-kanban-issue-notice')?.textContent).toContain('BOARD-1');
		expect(reopenedRoot.querySelector('[data-action="refresh-pending"]')).not.toBeNull();
		reopened.load();
		reopened.onDataUpdated();
		await vi.advanceTimersByTimeAsync(20);
		expect(reopenedRoot.querySelector('.jira-kanban-pending-badge')).not.toBeNull();
		expect(reopenedRoot.querySelector('.jira-kanban-outdated-status')).not.toBeNull();
		reopened.unload();
		x.controller.replaceResults(new BasesQueryResult());
		await vi.advanceTimersByTimeAsync(20);
		expect(x.root.querySelector('.jira-kanban-issue-notice')?.textContent).toContain('BOARD-1');
		expect(x.root.querySelector('[data-action="refresh-pending"]')).not.toBeNull();
	});
	it('withholds completed board presentation until an authoritative query consumes a successful move', async () => {
		const x = await setup();
		const provider = { name: 'Board', config: () => x.source.source.config, source: () => x.source.source };
		disposers.push(x.runtime.registerView(provider));
		x.runtime.report(
			x.source.ref,
			{ kind: 'success', operationId: 'paint-1', confirmedLocalValue: 'Done' },
			{ view: provider, file: x.source.file, property: 'note.status' },
		);
		expect(x.runtime.isBusy(x.source.ref)).toBe(true);
		expect(x.root.querySelector('.jira-kanban-issue-notice')?.textContent).toContain('Waiting for the board');
		x.controller.replaceResults(
			new BasesQueryResult([
				new BasesEntry(x.source.file, { key: new StringValue('BOARD-1'), status: new StringValue('Done') }),
			]),
		);
		await vi.advanceTimersByTimeAsync(20);
		expect(x.runtime.isBusy(x.source.ref)).toBe(false);
		expect(x.root.querySelector('[data-column-id="done"] .jira-kanban-card')?.getAttribute('data-path')).toBe(
			x.source.file.path,
		);
		expect(x.root.querySelector('.jira-kanban-issue-notice')?.textContent).toContain('Move synchronized');
	});

	it('clears a retained warning through the real regular-sync observer without an active move or open view', async () => {
		const x = await setup();
		x.h.remote.set('BOARD-1', { status: { id: '2', name: 'In Progress' } });
		const provider = { name: 'Board', config: () => x.source.source.config, source: () => x.source.source };
		const unregister = x.runtime.registerView(provider);
		x.h.fault({ reject: true });
		await x.runtime.run(provider, x.source.ref, (service) => service.move(request(x.source.ref)));
		expect(x.runtime.store.outdated()).toHaveLength(1);
		x.view.unload();
		unregister();
		x.h.fault({});
		await fetchAndOpenIssue(x.h.plugin, x.source.file, 'BOARD-1');
		expect(x.runtime.store.outdated()).toEqual([]);
		expect(await x.h.app.vault.read(x.source.file)).toContain('status: In Progress');
	});

	it('performs no scheduled reads without pending records and refuses removed membership on recovery', async () => {
		const x = await setup();
		x.view.unload();
		const origin = { originBasePath: 'board.base', originViewName: 'Board' };
		expect(x.runtime.resolveSource(x.source.ref, origin)?.file).toBe(x.source.file);
		x.document.filters = { and: ['file.inFolder("elsewhere")'] };
		await x.h.app.vault.process(x.base, () => stringify(x.document));
		await vi.advanceTimersByTimeAsync(1);
		expect(x.runtime.resolveSource(x.source.ref, origin)).toBeNull();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(x.h.ledger).toEqual([]);
	});
});
describe('connection and canonical target controls', () => {
	it('saves an explicit account binding using the current exact note/key without credentials', async () => {
		const x = await setup();
		const cards = () => [
			...snapshotResults(x.controller.data, x.source.source.config, 'note.status', []).cards.values(),
		];
		const modal = new KanbanColumnsModal(x.h.app, x.controller.config, [], () => {}, x.h.plugin, cards);
		modal.onOpen();
		const connection = modal.contentEl.querySelector<HTMLSelectElement>('[name="binding-connection"]')!;
		connection.value = 'b';
		modal.contentEl.querySelector<HTMLButtonElement>('[data-action="bind-note"]')!.click();
		await vi.advanceTimersByTimeAsync(1);
		const saved = JSON.parse(String(x.controller.config.get('jiraKanban')));
		expect(saved.connectionBindings).toEqual([
			{ path: x.source.file.path, issueKey: 'BOARD-1', connectionId: 'b' },
		]);
		expect(JSON.stringify(saved)).not.toContain('secret-');
		expect(x.h.ledger).toEqual([]);
		modal.onClose();
	});
	it('offers validated priority IDs and rejects a changed key when saving a note binding', async () => {
		const x = await setup();
		const board = x.source.source.config;
		board.columnsByProperty['note.priority'] = [
			{ id: 'high', value: 'High', label: 'High', collapsed: false, wipLimit: null },
		];
		x.controller.config.set('jiraKanban', JSON.stringify(board));
		x.controller.config.setGroupBy({ property: 'note.priority' });
		const cards = () => [...snapshotResults(x.controller.data, board, 'note.priority', []).cards.values()];
		const modal = new KanbanColumnsModal(x.h.app, x.controller.config, [], () => {}, x.h.plugin, cards);
		modal.onOpen();
		modal.contentEl.querySelector<HTMLButtonElement>('[data-action="load-targets"]')!.click();
		await vi.advanceTimersByTimeAsync(1);
		const high = [...modal.contentEl.querySelectorAll<HTMLButtonElement>('[data-action="bind-field-target"]')].find(
			(button) => button.textContent?.startsWith('High'),
		)!;
		expect(high).toBeDefined();
		high.click();
		await vi.advanceTimersByTimeAsync(1);
		expect(JSON.parse(String(x.controller.config.get('jiraKanban'))).fieldTargets).toEqual([
			{
				connectionId: 'a',
				property: 'note.priority',
				localValue: 'High',
				jiraField: 'priority',
				jiraValue: { id: '1' },
			},
		]);
		await x.h.app.vault.process(x.source.file, (content) => content.replace('BOARD-1', 'BOARD-9'));
		modal.contentEl.querySelector<HTMLSelectElement>('[name="binding-connection"]')!.value = 'b';
		modal.contentEl.querySelector<HTMLButtonElement>('[data-action="bind-note"]')!.click();
		await vi.advanceTimersByTimeAsync(1);
		expect(JSON.parse(String(x.controller.config.get('jiraKanban'))).connectionBindings[0].connectionId).toBe('a');
		expect(modal.contentEl.querySelector('[role="alert"]')?.textContent).toContain('Could not save');
		modal.onClose();
	});
});

describe('localized move choices', () => {
	it('explains required input and offers explicit action IDs without selecting one implicitly', () => {
		const h = moveHarness();
		disposers.push(h.dispose);
		const selected = vi.fn();
		const modal = new KanbanMoveModal(
			h.app,
			'BOARD-1',
			[{ id: 'done', label: 'Done' }],
			async () => [],
			selected,
			'https://jira.invalid/browse/BOARD-1',
			{ columnId: 'done', state: 'allowed', actionIds: ['finish', 'close'] },
		);
		modal.onOpen();
		modal.contentEl.querySelector<HTMLButtonElement>('button')!.click();
		expect(selected).not.toHaveBeenCalled();
		expect(modal.contentEl.querySelectorAll('[data-action="choose-transition"]')).toHaveLength(2);
		modal.contentEl.querySelector<HTMLButtonElement>('[data-transition-id="close"]')!.click();
		expect(selected).toHaveBeenCalledExactlyOnceWith('done', 'close');
		modal.onClose();
		for (const locale of ['en', 'ru']) {
			window.localStorage.setItem('language', locale);
			expect(moveReason('required-input: Resolution')).toContain('Resolution');
			expect(moveReason('jira-http-400: Workflow refused the move')).toContain('Workflow refused the move');
			expect(moveReason('auth.session-expired')).not.toContain('auth.');
		}
	});
});
