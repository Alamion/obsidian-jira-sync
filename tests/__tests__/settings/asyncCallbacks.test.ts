import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App, Notice } from 'obsidian';
import { JQLSearchModal } from '../../../src/modals/JQLSearchModal';
import { registerUpdateWorkLogManuallyCommand } from '../../../src/commands/addWorkLogManually';
import { useTranslations } from '../../../src/localization/translator';

const callbacks = vi.hoisted(() => ({
	submit: undefined as undefined | ((spent: string, start: string, comment: string) => void),
	addWorkLog: vi.fn(async () => {
		throw new Error('synthetic-request-failure');
	}),
}));
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), Notice: vi.fn() }));
vi.mock('../../../src/api', () => ({ validateSettings: () => true, addWorkLog: callbacks.addWorkLog }));
vi.mock('../../../src/modals', () => ({
	IssueWorkLogModal: class {
		constructor(_app: unknown, submit: typeof callbacks.submit) {
			callbacks.submit = submit;
		}
		open(): void {}
	},
}));

beforeEach(() => {
	vi.clearAllMocks();
	callbacks.submit = undefined;
});

describe('void callback rejection boundaries', () => {
	it.each(['savePreset', 'deletePreset', 'saveLastQuery'] as const)(
		'reports rejected %s settings writes',
		async (method) => {
			const connection = { jqlPresets: [] as { name: string; query: string }[], lastJqlQuery: '' };
			const saveSettings = vi.fn(async () => {
				throw new Error('synthetic-save-failure');
			});
			const modal = new JQLSearchModal(
				new App(),
				{
					getCurrentConnection: () => connection,
					saveSettings,
				} as never,
				() => {},
			);
			const owner = modal as unknown as {
				savePreset(name: string, query: string): void;
				deletePreset(name: string): void;
				saveLastQuery(query: string): void;
			};
			if (method === 'savePreset') owner.savePreset('test', 'project = TEST');
			else owner[method]('test');
			await vi.waitFor(() =>
				expect(Notice).toHaveBeenCalledWith(useTranslations('settings.common').t('save_failed')),
			);
			expect(saveSettings).toHaveBeenCalledOnce();
		},
	);

	it('handles a manual worklog rejection at the actual modal submit callback without returning a promise', async () => {
		const plugin = {
			addCommand: vi.fn(),
			app: {
				workspace: { getActiveFile: () => ({ path: 'issue.md' }) },
				metadataCache: { getFileCache: () => ({ frontmatter: { key: 'TEST-1' } }) },
			},
		};
		registerUpdateWorkLogManuallyCommand(plugin as never);
		expect(plugin.addCommand.mock.calls[0][0].checkCallback(false)).toBe(true);
		await vi.waitFor(() => expect(callbacks.submit).toBeTypeOf('function'));
		expect(callbacks.submit!('1h', '2026-12-10', '')).toBeUndefined();
		await vi.waitFor(() =>
			expect(Notice).toHaveBeenCalledWith(useTranslations('settings.common').t('operation_failed')),
		);
		expect(callbacks.addWorkLog).toHaveBeenCalledOnce();
	});
});
