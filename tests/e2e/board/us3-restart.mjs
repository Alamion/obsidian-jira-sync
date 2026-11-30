import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { delay } from '../cdp-client.mjs';
import { createSuite, board, installRecoveryClock } from './us3-common.mjs';

/** Saved Bases must restore their custom factory without reopening or switching the selected view. */
export async function run(h, context) {
	const s = await createSuite(h, context, 'us3-restart', 'us3-recovery');
	const base = await s.makeBoard('status');
	try {
		await s.open(base);
		await h.evaluate('app.workspace.requestSaveLayout()');
		const started = Date.now();
		while (!(await readFile(join(context.vaultPath, '.obsidian/workspace.json'), 'utf8')).includes(base)) {
			assert(Date.now() - started < 15000, 'Active Base was not saved to the workspace');
			await delay(150);
		}
		const assertRestored = async (label) => {
			await h.waitFor(
				`app.workspace.getActiveFile()?.path === ${JSON.stringify(base)} && document.querySelector(${JSON.stringify(s.card(s.cards[0]))})`,
				15000,
			);
			h.check(label, await h.evaluate(`!!document.querySelector(${JSON.stringify(board)})`));
		};
		const before = (await h.ledger()).length;
		await h.restart({
			beforeReload: () => assertRestored('physical restart restores the saved active Kanban without reopening'),
		});
		await assertRestored('capture preload reload preserves the saved active Kanban');
		await installRecoveryClock(h);
		await assertRestored('recovery clock reload preserves the saved active Kanban');
		await s.open(base);
		await s.exactWrites(before, [], 'restart and reload never replay Jira mutations');
	} finally {
		await s.control({ action: 'acceptance-ledger', value: false });
	}
}
