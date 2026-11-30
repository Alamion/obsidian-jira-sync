import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { createSuite, installRecoveryClock, tickRecovery, runtime, board } from './us3-common.mjs';

/** T071: closed-source recovery and conservative retention use the real registered scheduler. */
export async function run(h, context) {
	// A previous story can leave split Bases open. This suite proves recovery with every source closed.
	await h.evaluate(
		`(() => { for (const leaf of app.workspace.getLeavesOfType('bases')) leaf.detach(); return null; })()`,
	);
	await h.saveLayout();
	await installRecoveryClock(h);
	const s = await createSuite(h, context, 'us3-source', 'us3-source-fixtures');
	const initialLedger = (await h.ledger()).length;
	const expectedWrites = [];
	const folder = `file.inFolder(${JSON.stringify(s.folder)})`;
	const configure = async (path, update) => {
		const config = parse(await h.readVault(path));
		update(config);
		await h.evaluate(
			`(async () => { await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(path)}), ${JSON.stringify(stringify(config))}); return null; })()`,
		);
		await h.waitFor(
			`JSON.stringify(${runtime}.documents.get(${JSON.stringify(path)})?.value) === ${JSON.stringify(JSON.stringify(config))}`,
			15000,
		);
	};
	const expectPending = async (item, bytes, label) => {
		await s.checkStores(item, true, false);
		const entry = (await h.readSettings()).pendingKanbanSync.entries.find(
			(row) => row.issueKey === item.key && row.connectionId === item.account.connectionId,
		);
		assert.equal(entry.reason, 'local-sync-failed');
		assert(entry.lastProblem?.length > 0, 'Retained pending entry must explain the blocked recovery');
		assert.equal(entry.filePath, item.path);
		await h.assertVaultUnchanged(item.path, bytes);
		h.check(label, true, { reason: entry.reason, lastProblem: entry.lastProblem });
	};
	const startPending = async (item) => {
		const bytes = await h.readVault(item.path);
		await h.injectJiraFault({
			contextPath: item.account.contextPath,
			connectionId: item.account.connectionId,
			issueKey: item.key,
			kind: 'canonical-read-failure',
		});
		await s.move(item);
		expectedWrites.push(s.expectedWrite(item));
		await s.waitNotice(item);
		await expectPending(item, bytes, `${item.key} failed canonical GET retains exact note and durable pending`);
		assert.equal((await s.remote(item)).fields.status.name, 'Done');
		return bytes;
	};
	const close = async () => {
		await s.close();
		await h.waitFor(`${runtime}.views.size === 0 && !document.querySelector('.jira-kanban')`, 15000);
	};
	const restartClosed = async () => {
		await h.restart();
		await installRecoveryClock(h);
		await h.waitFor(`${runtime}.views.size === 0 && !document.querySelector('.jira-kanban')`, 15000);
	};
	const recover = async (item, offset, label) => {
		await tickRecovery(h);
		await s.checkStores(item, false, false);
		assert.equal((await s.local(item)).status, 'Done');
		assert.equal((await s.remote(item)).fields.status.name, 'Done');
		const requests = (await h.ledger()).slice(offset).filter((row) => row.issueKey === item.key);
		assert(
			requests.some((row) => row.method === 'GET'),
			'Recovery must fetch current canonical Jira state',
		);
		await s.exactWrites(offset, [], label);
	};
	try {
		const supported = await s.makeBoard('supported closed source');
		await configure(supported, (config) => {
			config.filters = {
				and: ['file.ext == "md"', { or: [folder, 'file.inFolder("no-such-source-folder")'] }],
			};
		});
		await s.open(supported);
		await h.waitFor(
			`document.querySelectorAll(${JSON.stringify(`${board} .jira-kanban-card`)}).length === ${s.cards.length}`,
		);
		h.check('native query accepts folder/extension source with and/or and includes every fixture note', true);
		await startPending(s.cards[0]);
		await close();
		await restartClosed();
		const supportedOffset = (await h.ledger()).length;
		await recover(
			s.cards[0],
			supportedOffset,
			'closed supported source recovers after restart with GET-only scheduled refresh',
		);
		await s.open(supported);
		await s.assertAgreement(s.cards[0], 'Done', 'status-3');
		await h.waitFor(
			`!document.querySelector(${JSON.stringify(`${s.card(s.cards[0])} .jira-kanban-pending-badge`)})`,
		);
		h.check('supported-source recovery durably clears its pending badge before the board is reopened', true);

		for (const [index, suffix, update] of [
			[
				1,
				'unsupported native filter',
				(config) => {
					config.filters = { and: [folder, 'keep == "intact"'] };
				},
			],
			[
				2,
				'source limit',
				(config) => {
					config.views[0].limit = 100;
				},
			],
		]) {
			const item = s.cards[index];
			const path = await s.makeBoard(suffix);
			await configure(path, update);
			await s.open(path);
			await h.waitFor(`document.querySelector(${JSON.stringify(s.card(item))})`);
			h.check(`${suffix} is accepted by the current native query and includes the captured note`, true);
			const bytes = await startPending(item);
			await close();
			let offset = (await h.ledger()).length;
			await tickRecovery(h);
			await expectPending(
				item,
				bytes,
				`${suffix} retains pending/reason and note bytes while its source view is closed`,
			);
			await s.exactWrites(offset, [], `${suffix} closed-source refresh cannot replay the mutation`);
			await restartClosed();
			offset = (await h.ledger()).length;
			await tickRecovery(h);
			await expectPending(item, bytes, `${suffix} retains pending/reason and note bytes after full restart`);
			await s.exactWrites(offset, [], `${suffix} restart and scheduled refresh never mutate Jira`);
			await s.open(path);
			await h.waitFor(`document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-pending-badge`)})`);
			offset = (await h.ledger()).length;
			await recover(
				item,
				offset,
				`${suffix} reopened current native query permits one GET-only scheduled recovery`,
			);
			await s.assertAgreement(item, 'Done', 'status-3');
		}

		const excluded = s.cards[3];
		const membership = await s.makeBoard('changed native membership');
		await configure(membership, (config) => {
			config.filters = { and: [folder, 'keep == "intact"'] };
		});
		await s.open(membership);
		await startPending(excluded);
		await close();
		await h.evaluate(
			`(async () => { await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(excluded.path)}), fm => { fm.keep = 'excluded'; }); return null; })()`,
		);
		const excludedBytes = await h.readVault(excluded.path);
		await restartClosed();
		let offset = (await h.ledger()).length;
		await tickRecovery(h);
		await expectPending(
			excluded,
			excludedBytes,
			'closed source never authorizes a write from the captured membership snapshot',
		);
		await s.open(membership);
		await h.waitFor(`!document.querySelector(${JSON.stringify(s.card(excluded))})`);
		h.check('reopened current native query actually excludes the changed note', true);
		await tickRecovery(h);
		await expectPending(
			excluded,
			excludedBytes,
			'excluded current source member retains pending and never receives the canonical patch',
		);
		await s.exactWrites(
			offset,
			[],
			'source exclusion and restart cannot replay or reverse the original Jira mutation',
		);
		await h.evaluate(
			`(async () => { await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(excluded.path)}), fm => { fm.keep = 'intact'; }); return null; })()`,
		);
		await h.waitFor(`document.querySelector(${JSON.stringify(s.card(excluded))})`);
		offset = (await h.ledger()).length;
		await recover(excluded, offset, 'only restored current query membership permits exact-note GET-only recovery');
		await s.assertAgreement(excluded, 'Done', 'status-3');
		await s.exactWrites(
			initialLedger,
			expectedWrites,
			'all source eligibility checks contain only the four explicit original transitions',
		);
	} finally {
		await s.control({ action: 'acceptance-ledger', value: false });
	}
}
