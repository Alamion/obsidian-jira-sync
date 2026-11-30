import { afterEach, describe, expect, it, vi } from 'vitest';
import { jiraMoveHarnessV2 } from './jiraMoveFixturesV2';
import {
	MoveCoordinatorV2,
	type NativeLocalMoveHost,
	type JiraMoveHostV2,
} from '../../../src/kanban/moves/moveCoordinator';
import { captureRequestContext, resolveContextConnection } from '../../../src/tools/kanbanConnection';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
vi.mock('../../../src/modals', () => ({ IssueSearchModal: class {} }));
afterEach(() => vi.restoreAllMocks());
function setup() {
	const h = jiraMoveHarnessV2();
	const origin = {
		basePath: 'board.base',
		baseCtime: 1,
		viewName: 'Board',
		raw: JSON.stringify(h.config),
		sourceRevision: 'native',
	};
	let expected = 'To Do',
		current = true;
	const host: NativeLocalMoveHost = {
		current: (file) =>
			current && file === h.file
				? {
						config: h.config,
						property: 'note.status',
						sourceToken: 'native',
						origin,
						expected: { kind: 'scalar', value: expected },
					}
				: null,
		verifyOrigin: vi.fn(async () => true),
	};
	const jira: JiraMoveHostV2 = {
		capture: (file) =>
			file === h.file
				? {
						ref: { ...h.ref },
						generation: h.source.dataGeneration,
						context: captureRequestContext(h.settings.connections, h.ref.connectionId),
					}
				: null,
		assertConnection: (context) => {
			resolveContextConnection(h.settings.connections, context);
		},
		run: async (_ref, task) => task(h.service),
	};
	const coordinator = new MoveCoordinatorV2(h.plugin, host, jira);
	return {
		...h,
		coordinator,
		host,
		jira,
		edit: () => {
			expected = 'External';
		},
		close: () => {
			current = false;
		},
	};
}
describe('exact native Jira coordinator', () => {
	it('sends captured scoped intent through the service without a global-account fallback', async () => {
		const h = setup(),
			intent = h.coordinator.capture(h.file)!;
		expect(intent.jira?.ref).toEqual(h.ref);
		expect((await h.coordinator.moveJira(intent, 'finished')).kind).toBe('success');
	});
	it('ignores a changed globally selected connection instead of redirecting the captured Jira identity', async () => {
		const h = setup(),
			intent = h.coordinator.capture(h.file)!;
		h.settings.currentConnectionIndex = 1;
		expect((await h.coordinator.moveJira(intent, 'finished')).kind).toBe('success');
		expect(intent.jira?.ref.connectionId).toBe('a');
	});
	it.each(['value', 'generation', 'mode', 'closed', 'origin', 'account', 'url', 'credentials'] as const)(
		'blocks %s drift without recapturing or sending',
		async (kind) => {
			const h = setup(),
				intent = h.coordinator.capture(h.file)!;
			if (kind === 'value') h.edit();
			if (kind === 'generation') h.source.dataGeneration++;
			if (kind === 'mode') Object.assign(h.config, { mode: 'local' });
			if (kind === 'closed') h.close();
			if (kind === 'origin') vi.mocked(h.host.verifyOrigin).mockResolvedValue(false);
			if (kind === 'account') h.settings.connections[0].username = 'different-account';
			if (kind === 'url') h.settings.connections[0].jiraUrl = 'https://other.invalid';
			if (kind === 'credentials') h.settings.connections[0].apiToken = 'rotated';
			expect((await h.coordinator.moveJira(intent, 'finished')).kind).toBe('blocked');
			expect(h.ledger).toEqual([]);
		},
	);
	it('never captures an ordinary/broken Jira-mode note as an authorized remote intent', () => {
		const h = setup();
		vi.spyOn(h.jira, 'capture').mockReturnValue(null);
		expect(h.coordinator.capture(h.file)).toBeNull();
	});
});
