import { describe, expect, it, vi } from 'vitest';
import { bindNoteJira } from '../../../src/kanban/creation/noteJiraBinding';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { moveHarness } from './moveFixtures';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));

describe('shared exact-note Jira binding', () => {
	it('saves the exact file/key/connection through the existing board draft host', async () => {
		const h = moveHarness(),
			{ file } = h.add();
		const config = emptyBoardConfigV2();
		const save = vi.fn(async () => ({ kind: 'confirmed' as const, raw: '' }));
		expect(await bindNoteJira({ app: h.app, config, current: () => true, save }, file, 'BOARD-1', 'a')).toBe(true);
		expect(save.mock.calls[0][0].jira.connectionBindings[0]).toEqual({
			path: file.path,
			fileCtime: file.stat.ctime,
			issueKey: 'BOARD-1',
			connectionId: 'a',
		});
	});
	it('refuses stale origin, mismatched key and unconfirmed save', async () => {
		const h = moveHarness(),
			{ file } = h.add();
		const context = {
			app: h.app,
			config: emptyBoardConfigV2(),
			current: () => false,
			save: vi.fn(async () => ({ kind: 'unconfirmed' as const, raw: '' })),
		};
		expect(await bindNoteJira(context, file, 'BOARD-1', 'a')).toBe(false);
		context.current = () => true;
		expect(await bindNoteJira(context, file, 'OTHER-1', 'a')).toBe(false);
		expect(context.save).not.toHaveBeenCalled();
		expect(await bindNoteJira(context, file, 'BOARD-1', 'a')).toBe(false);
	});
});
