import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { parse, stringify } from 'yaml';
import {
	createSuite,
	installRecoveryClock,
	tickRecovery,
	failCleanup,
	plugin,
	runtime,
	board,
	status,
	mutations,
} from './us3-common.mjs';

/** T050: uncertainty survives process death; every repair uses the registered GET-only production path. */
export async function run(h, context) {
	await installRecoveryClock(h);
	const s = await createSuite(h, context, 'us3-pending', 'us3-recovery');
	const base = await s.makeBoard('status');
	const initialLedger = (await h.ledger()).length;
	const expectedWrites = [];
	const fault = (item, kind) =>
		h.injectJiraFault({
			contextPath: item.account.contextPath,
			connectionId: item.account.connectionId,
			issueKey: item.key,
			kind,
		});
	const checkPending = async (item, reason, original, outdated = false) => {
		await s.waitNotice(item);
		await s.checkStores(item, true, outdated);
		await h.waitFor(`(${s.pendingExpression(item)})?.reason === ${JSON.stringify(reason)}`);
		const saved = (await h.readSettings()).pendingKanbanSync.entries.find(
			(entry) => entry.issueKey === item.key && entry.connectionId === item.account.connectionId,
		);
		assert.equal(saved.reason, reason);
		assert.equal(saved.filePath, item.path);
		assert.equal(saved.connectionId, item.account.connectionId);
		if (reason !== 'dispatching') assert(saved.lastProblem?.length > 0);
		assert(saved.mappingSignature && saved.fileCtime >= 0 && saved.expectedAccount && saved.expectedBaseUrl);
		assert.equal(
			saved.fileCtime,
			await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(item.path)}).stat.ctime`),
		);
		assert(!/transition|targetColumn|apiToken|password|cookie/.test(JSON.stringify(saved)));
		h.check(
			`${item.key} durable ${reason} has textual badge/reason/notice and disables repeats`,
			await h.evaluate(`(() => {
			const card = document.querySelector(${JSON.stringify(s.card(item))});
			return !!card.querySelector('.jira-kanban-pending-badge')?.textContent.trim() && !!card.querySelector('.jira-kanban-pending-reason')?.textContent.trim() && card.querySelector('[data-action="move-to"]').disabled && (!card.querySelector('.jira-kanban-drag-handle') || card.querySelector('.jira-kanban-drag-handle').hidden) && !!document.querySelector(${JSON.stringify(s.notice(item))})?.textContent.trim();
		})()`),
		);
		if (original !== undefined) await h.assertVaultUnchanged(item.path, original);
		const offset = (await h.ledger()).length;
		await h.click(`${s.card(item)} [data-action="move-to"]`);
		await s.exactWrites(offset, [], `${item.key} disabled repeat cannot submit another move`);
	};
	const startPending = async (item, kind = 'committed-then-drop', outdated = false) => {
		const before = await h.readVault(item.path);
		await fault(item, kind);
		await s.move(item);
		expectedWrites.push(s.expectedWrite(item));
		await checkPending(
			item,
			kind === 'canonical-read-failure' ? 'local-sync-failed' : 'outcome-unknown',
			before,
			outdated,
		);
		return before;
	};
	const recover = async (item, scheduled, value = 'Done', id = 'status-3') => {
		const offset = (await h.ledger()).length;
		if (scheduled) await tickRecovery(h);
		else await s.refresh(item);
		await s.assertAgreement(item, value, id);
		h.check(
			`${item.key} first eligible ${scheduled ? 'scheduled' : 'explicit'} refresh clears marker/reason and note agrees`,
			await h.evaluate(
				`!document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-pending-badge`)}) && !document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-outdated-status`)})`,
			),
		);
		const requests = (await h.ledger()).slice(offset);
		assert(requests.some((row) => row.method === 'GET' && row.issueKey === item.key));
		await s.exactWrites(
			offset,
			[],
			`${item.key} recovery performs scoped GETs with zero replay/rollback/issue PUT`,
		);
	};
	try {
		await s.open(base);
		// Initially aligned rejection is independent of both SC-005 exceptions.
		{
			const item = s.cards[19],
				before = await h.readVault(item.path);
			await fault(item, 'reject-write');
			await s.move(item);
			expectedWrites.push(s.expectedWrite(item));
			await s.waitNotice(item);
			await s.checkStores(item, false, false);
			await h.assertVaultUnchanged(item.path, before);
			await s.waitColumn(item, 'status-0');
			assert.equal((await s.remote(item)).fields.status.name, 'To Do');
			h.check(
				'aligned explicit rejection preserves full agreement and creates no stale warning/pending',
				await h.evaluate(
					`!document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-move-state`)}) && /workflow|permission/i.test(document.querySelector(${JSON.stringify(s.notice(item))}).textContent)`,
				),
			);
		}
		for (const [index, kind, committed, scheduled] of [
			[0, 'committed-then-drop', true, false],
			[1, 'uncommitted-drop', false, true],
			[2, 'canonical-read-failure', true, false],
		]) {
			const item = s.cards[index];
			await startPending(item, kind);
			assert.equal((await s.remote(item)).fields.status.name, committed ? 'Done' : 'To Do');
			// Reconciliation must follow current Jira, including another actor's later change.
			await h.patchJiraFixture('/jira-a', item.key, { status: status(3) });
			await recover(item, scheduled, 'Review', 'status-2');
		}
		{
			const item = s.cards[3],
				before = await h.readVault(item.path);
			await h.failNextAppCall('app.fileManager', 'processFrontMatter');
			await s.move(item);
			expectedWrites.push(s.expectedWrite(item));
			await checkPending(item, 'local-sync-failed', before);
			assert.equal((await s.remote(item)).fields.status.name, 'Done');
			await recover(item, false);
		}
		{
			const item = s.cards[4],
				before = await h.readVault(item.path),
				offset = (await h.ledger()).length;
			await h.failNextAppCall(plugin, 'saveData');
			await s.move(item);
			await s.waitNotice(item);
			await s.checkStores(item, false, false);
			await h.assertVaultUnchanged(item.path, before);
			assert.equal((await s.remote(item)).fields.status.name, 'To Do');
			await s.exactWrites(offset, [], 'pre-send journal persistence failure blocks dispatch');
			h.check(
				'pre-send save failure shows an explanatory blocked notice',
				await h.evaluate(
					`document.querySelector(${JSON.stringify(s.notice(item))}).textContent.trim().length > ${item.key.length + 2}`,
				),
			);
			await tickRecovery(h);
			await s.exactWrites(offset, [], 'restoring persistence and ticking scheduler cannot send unsaved intent');
			await s.move(item);
			expectedWrites.push(s.expectedWrite(item));
			await s.assertAgreement(item, 'Done', 'status-3');
		}
		{
			const item = s.cards[5];
			await failCleanup(h, 'pendingKanbanSync', item);
			await s.move(item);
			expectedWrites.push(s.expectedWrite(item));
			await checkPending(item, 'local-sync-failed');
			await h.waitFor('window.__us3SaveFault.fired === true');
			assert.equal((await s.local(item)).status, 'Done');
			await recover(item, true);
		}
		// SC-005(a): keep Jira offline through a real full same-profile restart.
		{
			const item = s.cards[6],
				before = await startPending(item);
			await h.setJiraOffline('/jira-a', true);
			const offset = (await h.ledger()).length;
			await s.refresh(item);
			await checkPending(item, 'outcome-unknown', before);
			await tickRecovery(h);
			await checkPending(item, 'outcome-unknown', before);
			await h.restart();
			await installRecoveryClock(h);
			await s.open(base);
			await checkPending(item, 'outcome-unknown', before);
			await s.refresh(item);
			await tickRecovery(h);
			await checkPending(item, 'outcome-unknown', before);
			await s.exactWrites(
				offset,
				[],
				'offline explicit/scheduled refresh/reopen/full restart retain pending with zero replay',
			);
			await h.setJiraOffline('/jira-a', false);
			await h.patchJiraFixture('/jira-a', item.key, { status: status(2) });
			await recover(item, false, 'In Progress', 'status-1');
		}
		{
			const item = s.cards[7],
				before = await startPending(item);
			for (const scheduled of [false, true]) {
				await h.failNextAppCall('app.fileManager', 'processFrontMatter');
				if (scheduled) await tickRecovery(h);
				else await s.refresh(item);
				await checkPending(item, 'outcome-unknown', before);
			}
			await h.restart();
			await installRecoveryClock(h);
			await s.open(base);
			await checkPending(item, 'outcome-unknown', before);
			await h.failNextAppCall('app.fileManager', 'processFrontMatter');
			await s.refresh(item);
			await checkPending(item, 'outcome-unknown', before);
			await recover(item, true);
		}
		// A changed mapping and removed connection are unsafe; restoring identity permits one-pass recovery.
		{
			const item = s.cards[8],
				before = await startPending(item);
			await h.evaluate(
				`(() => { window.__us3StatusMapping = ${plugin}.settings.fieldMapping.fieldMappings.status; ${plugin}.settings.fieldMapping.fieldMappings.status = { toJira: () => null, fromJira: () => 'ambiguous' }; return null; })()`,
			);
			await s.refresh(item);
			await tickRecovery(h);
			await checkPending(item, 'outcome-unknown', before);
			await h.evaluate(
				`(() => { const maps = ${plugin}.settings.fieldMapping.fieldMappings; if (window.__us3StatusMapping) maps.status = window.__us3StatusMapping; else delete maps.status; delete window.__us3StatusMapping; return null; })()`,
			);
			await s.patchSettings({ connections: s.initial.connections.slice(1), currentConnectionIndex: 0 });
			await tickRecovery(h);
			await checkPending(item, 'outcome-unknown', before);
			await s.patchSettings({ connections: s.initial.connections, currentConnectionIndex: 0 });
			await s.close();
			await s.open(base);
			await recover(item, false);
		}
		await staleDiagnosticLifecycle(h, s, base, s.cards[9], expectedWrites);
		for (const [index, store] of [
			[12, 'outdatedKanbanStatus'],
			[13, 'pendingKanbanSync'],
		]) {
			const item = s.cards[index];
			await makeStale(h, s, item, expectedWrites);
			await startPending(item, 'committed-then-drop', true);
			await failCleanup(h, store, item);
			const offset = (await h.ledger()).length;
			await s.refresh(item);
			await h.waitFor('window.__us3SaveFault.fired === true');
			await s.checkStores(item, store === 'pendingKanbanSync', true);
			h.check(
				`${store} cleanup failure retains its own UI warning/lock`,
				await h.evaluate(
					`!!document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-outdated-status`)}) && Boolean(document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-pending-badge`)})) === ${store === 'pendingKanbanSync'}`,
				),
			);
			if (store === 'pendingKanbanSync') await recover(item, true);
			else {
				await normalSync(h, s, item);
				await s.open(base);
				await s.checkStores(item, false, false);
			}
			await s.exactWrites(
				offset,
				[],
				'later successful cleanup uses only GET recovery/normal sync, never mutation replay',
			);
		}
		// Rename follows the same TFile; a closed source view retains captured folder membership.
		{
			const item = s.cards[15];
			await startPending(item);
			const oldPath = item.path;
			item.path = `${s.folder}/renamed-pending.md`;
			await h.evaluate(
				`(async () => { await app.vault.rename(app.vault.getFileByPath(${JSON.stringify(oldPath)}), ${JSON.stringify(item.path)}); return null; })()`,
			);
			await h.waitFor(`(${s.pendingExpression(item)})?.filePath === ${JSON.stringify(item.path)}`);
			await s.close();
			const offset = (await h.ledger()).length;
			await tickRecovery(h);
			await s.open(base);
			await s.assertAgreement(item, 'Done', 'status-3');
			await s.exactWrites(
				offset,
				[],
				'owned rename and closed-view folder-source recovery patch only the captured file',
			);
		}
		// Two pending entries survive interleaved scoped operations and unrelated settings/auth saves.
		{
			const a = s.cards[17],
				b = s.cards[22];
			await startPending(a);
			await startPending(b);
			await s.patchSettings({
				connections: s.initial.connections.map((c) => ({ ...c, sessionCookie: 'unrelated-fixture-cookie' })),
				currentConnectionIndex: 1,
			});
			await s.checkStores(a, true, false);
			await s.checkStores(b, true, false);
			await tickRecovery(h);
			await s.assertAgreement(a, 'Done', 'status-3');
			await s.assertAgreement(b, 'Done', 'status-3');
			h.check('concurrent scoped entries and auth/settings saves cannot overwrite each other', true);
		}
		await nonstatusRecovery(h, s, base, s.cards[16], expectedWrites);
		await normalSyncEvidence(h, s, base, expectedWrites);
		// Kill the real isolated process while its original dispatch journal still owns the operation.
		{
			const item = s.cards[19],
				before = await h.readVault(item.path);
			await h.evaluate(`(() => {
				window.__us3WriteHeld = false;
				const manager = app.fileManager, original = manager.processFrontMatter;
				manager.processFrontMatter = async function(file, callback) {
					if (file.path === ${JSON.stringify(item.path)}) { window.__us3WriteHeld = true; await new Promise(() => {}); }
					return original.call(this, file, callback);
				};
				return null;
			})()`);
			await s.move(item);
			expectedWrites.push(s.expectedWrite(item));
			await h.waitFor('window.__us3WriteHeld === true', 15000);
			assert.equal((await s.remote(item)).fields.status.name, 'Done');
			await h.assertVaultUnchanged(item.path, before);
			assert.equal(
				(await h.readSettings()).pendingKanbanSync.entries.find((e) => e.issueKey === item.key).reason,
				'dispatching',
			);
			await h.setJiraOffline('/jira-a', true);
			const offset = (await h.ledger()).length;
			await h.restart();
			await installRecoveryClock(h);
			await s.open(base);
			await checkPending(item, 'dispatching', before);
			await tickRecovery(h);
			await checkPending(item, 'dispatching', before);
			await s.exactWrites(
				offset,
				[],
				'crash before local write restores durable dispatching marker without replay',
			);
			await h.setJiraOffline('/jira-a', false);
			await h.patchJiraFixture('/jira-a', item.key, { status: status(3) });
			await recover(item, false, 'Review', 'status-2');
		}
		// Confirmed disappearance clears only diagnostic; path reuse never writes a replacement.
		{
			const item = s.cards[14];
			await makeStale(h, s, item, expectedWrites);
			await startPending(item, 'committed-then-drop', true);
			const offset = (await h.ledger()).length;
			const replacement =
				'---\nkey: P3-15\nstatus: To Do\nkeep: replacement\n---\nReplacement must not be patched.\n';
			await h.evaluate(
				`(async () => { await app.vault.delete(app.vault.getFileByPath(${JSON.stringify(item.path)})); await app.vault.create(${JSON.stringify(item.path)}, ${JSON.stringify(replacement)}); return null; })()`,
			);
			await s.checkStores(item, true, false);
			await tickRecovery(h);
			await s.refresh(item);
			await h.assertVaultUnchanged(item.path, replacement);
			await s.checkStores(item, true, false);
			await h.restart();
			await installRecoveryClock(h);
			await s.open(base);
			await tickRecovery(h);
			await h.assertVaultUnchanged(item.path, replacement);
			await s.checkStores(item, true, false);
			await s.exactWrites(
				offset,
				[],
				'delete/path reuse retains pending identity guard across restart; no substitute-file write',
			);
		}
		// Cross-story acceptance stays mandatory after the independent US3 recovery cases.
		// Both independent durable stores must clear only after verified canonical repair.
		const nested = await s.makeBoard('nested recovery', 'status', { nested: true });
		for (const [index, scheduled] of [
			[10, false],
			[11, true],
		]) {
			const item = s.cards[index];
			await h.evaluate(
				`(async () => { await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(item.path)}), fm => { fm.parent_key = ${JSON.stringify(s.cards[0].key)}; }); return null; })()`,
			);
			await makeStale(h, s, item, expectedWrites, s.cards[0].key);
			await startPending(item, 'committed-then-drop', true);
			await s.open(nested, true);
			h.check(
				'nested pending child has its own non-color pending badge',
				await h.evaluate(
					`Boolean(document.querySelector(${JSON.stringify(`${board} .jira-kanban-children .jira-kanban-card[data-path=${JSON.stringify(item.path)}] .jira-kanban-pending-badge`)}))`,
				),
			);
			await h.setJiraOffline('/jira-a', true);
			await s.refresh(item);
			await tickRecovery(h);
			await checkPending(item, 'outcome-unknown', undefined, true);
			await h.setJiraOffline('/jira-a', false);
			await h.patchJiraFixture('/jira-a', item.key, { status: null });
			await s.refresh(item);
			await tickRecovery(h);
			await checkPending(item, 'outcome-unknown', undefined, true);
			await h.patchJiraFixture('/jira-a', item.key, { status: status(4) });
			await recover(item, scheduled, 'Done', null);
			h.check(
				'recovered child stays nested under its Review parent',
				await h.evaluate(
					`document.querySelector(${JSON.stringify(s.card(item))})?.closest('.jira-kanban-children')?.closest('.jira-kanban-card')?.dataset.path === ${JSON.stringify(s.cards[0].path)} && document.querySelector(${JSON.stringify(s.card(item))})?.closest('[data-column-id]')?.dataset.columnId === 'status-2'`,
				),
			);
			h.check(
				'verified pending repair clears both stores and every matching flat/nested UI',
				await h.evaluate(
					`!document.querySelector(${JSON.stringify(`.jira-kanban-card[data-path=${JSON.stringify(item.path)}] .jira-kanban-outdated-status`)}) && !document.querySelector(${JSON.stringify(`.jira-kanban-card[data-path=${JSON.stringify(item.path)}] .jira-kanban-pending-badge`)})`,
				),
			);
			await s.open(base);
		}
		// Filtered card: only the persistent issue notice remains, including close/reopen.
		{
			const item = s.cards[18];
			await startPending(item);
			const source = parse(await h.readVault(base));
			const changed = structuredClone(source);
			const filteredOptions = JSON.parse(changed.views[0].jiraKanban);
			filteredOptions.filters.text = 'no fixture can match this toolbar text';
			changed.views[0].jiraKanban = JSON.stringify(filteredOptions);
			await writeBase(h, base, changed);
			let filtered = true;
			try {
				await h.waitFor(`!document.querySelector(${JSON.stringify(s.card(item))})`);
			} catch {
				filtered = false;
			}
			h.check('configured toolbar text filter hides pending card', filtered);
			await s.close();
			await s.open(base, false, false);
			h.check(
				'filtered pending card retains issue-specific notice and durable journal on reopen',
				await h.evaluate(`!!document.querySelector(${JSON.stringify(s.notice(item))})`),
			);
			await tickRecovery(h);
			await s.checkStores(item, false, false);
			await writeBase(h, base, source);
			await s.close();
			await s.open(base);
			await s.assertAgreement(item, 'Done', 'status-3');
			h.check(
				'toolbar-hidden card recovers while its view is closed/reopened without changing source membership',
				true,
			);
		}
		await s.exactWrites(
			initialLedger,
			expectedWrites,
			'entire T050 ledger contains only explicit original moves, with zero recovery replay/rollback or extra issue mutation',
		);
	} finally {
		await h.setJiraOffline('/jira-a', false);
		await h.setJiraOffline('/jira-b', false);
		await s.patchSettings({
			connections: s.initial.connections,
			currentConnectionIndex: s.initial.currentConnectionIndex,
			fetchIssue: s.initial.fetchIssue,
			global: s.initial.global,
		});
		await s.control({ action: 'acceptance-ledger', value: false });
	}
}

async function writeBase(h, path, config) {
	await h.evaluate(
		`(async () => { await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(path)}), ${JSON.stringify(stringify(config))}); return null; })()`,
	);
}
async function makeStale(h, s, item, expectedWrites, expectedParent) {
	await s.open(s.bases[0]);
	// Local fixture edits must reach the authoritative query before a physical button gesture.
	await s.waitColumn(item, 'status-0');
	if (expectedParent)
		await h.waitFor(
			`document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-parent`)})?.textContent.includes(${JSON.stringify(expectedParent)})`,
		);
	await s.control({
		action: 'patch-issue',
		contextPath: item.account.contextPath,
		connectionId: item.account.connectionId,
		issueKey: item.key,
		fields: { status: status(2) },
	});
	await h.injectJiraFault({
		contextPath: item.account.contextPath,
		connectionId: item.account.connectionId,
		issueKey: item.key,
		kind: 'reject-write',
	});
	const bytes = await h.readVault(item.path);
	await s.move(item);
	expectedWrites.push(s.expectedWrite(item));
	await s.waitNotice(item);
	await s.checkStores(item, false, true);
	await h.assertVaultUnchanged(item.path, bytes);
	await s.waitColumn(item, 'status-0');
	h.check(
		`${item.key} rejected stale move retains bytes/To Do, Jira reason and separate non-color warning`,
		await h.evaluate(
			`!!document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-outdated-status`)})?.textContent.trim() && /workflow|permission/i.test(document.querySelector(${JSON.stringify(s.notice(item))}).textContent)`,
		),
	);
	return bytes;
}

/** Execute the real command and observe completion at its existing Notice boundary. */
async function normalSync(
	h,
	s,
	item,
	{ fields = ['summary', 'status'], changeSelection, customKey = false, afterSend } = {},
) {
	await s.patchSettings({
		currentConnectionIndex: (await h.readSettings()).connections.findIndex(
			(c) => c.connectionId === item.account.connectionId,
		),
		fetchIssue: { ...s.initial.fetchIssue, fields, expand: [] },
	});
	await h.evaluate(
		`(async () => { await app.workspace.openLinkText(${JSON.stringify(item.path)}, '', false); return null; })()`,
	);
	await h.waitFor(`app.workspace.getActiveFile()?.path === ${JSON.stringify(item.path)}`);
	await h.evaluate(`document.querySelectorAll('.notice').forEach(el => el.dataset.us3OldNotice = 'true')`);
	const offset = (await h.ledger()).length;
	if (customKey) {
		await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira-key')`);
		await h.waitFor(`document.querySelector('.modal-container input')`);
		await h.evaluate(
			`(() => { const input = document.querySelector('.modal-container input'); input.value = ${JSON.stringify(item.key)}; input.dispatchEvent(new Event('input', { bubbles: true })); return null; })()`,
		);
		await h.click('.modal-container button.mod-cta');
	} else assert.equal(await h.evaluate(`app.commands.executeCommandById('jira-sync:get-issue-jira')`), true);
	const deadline = Date.now() + 15000;
	while (!(await h.ledger()).slice(offset).some((row) => row.method === 'GET' && row.issueKey === item.key)) {
		if (Date.now() > deadline) throw new Error('Normal-sync command never fetched its issue');
		await delay(30);
	}
	if (changeSelection !== undefined) {
		const changedAt = await h.evaluate(
			`(async () => { ${plugin}.settings.currentConnectionIndex = ${JSON.stringify(changeSelection)}; const changedAt = Date.now(); await ${plugin}.saveSettings(); return changedAt; })()`,
		);
		const fetch = (await h.ledger()).slice(offset).find((row) => row.method === 'GET' && row.issueKey === item.key);
		h.check(
			'global selection changes while the normal-sync GET is still in the 300 ms fake latency window',
			changedAt < fetch.startedAt + 300,
			{ changedAt, fetchStartedAt: fetch.startedAt },
		);
	}
	if (afterSend) await afterSend();
	await h.waitFor(
		`Array.from(document.querySelectorAll('.notice:not([data-us3-old-notice])')).some(el => /imported successfully|Error creating issue note|Error when doing/.test(el.textContent))`,
		15000,
	);
	const rows = (await h.ledger()).slice(offset);
	assert.equal(mutations(rows).length, 0);
	return rows;
}

async function staleDiagnosticLifecycle(h, s, base, item, expectedWrites) {
	const bytes = await makeStale(h, s, item, expectedWrites);
	const diagnostic = await h.evaluate(s.diagnosticExpression(item));
	const offset = (await h.ledger()).length;
	await tickRecovery(h);
	assert.equal((await h.ledger()).slice(offset).filter((row) => row.issueKey === item.key).length, 0);
	await h.assertVaultUnchanged(item.path, bytes);
	await s.close();
	await s.open(base);
	await s.checkStores(item, false, true);
	await h.restart();
	await installRecoveryClock(h);
	await s.open(base);
	await s.checkStores(item, false, true);
	assert.deepEqual(await h.evaluate(s.diagnosticExpression(item)), diagnostic);
	h.check(
		'SC-005(b) warning survives rerender/reopen/full restart, never joins pending scheduler',
		await h.evaluate(
			`!!document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-outdated-status`)})?.textContent.trim()`,
		),
	);
	// Metadata and arbitrary edits are deliberately insufficient proof of a repaired sync.
	await h.evaluate(
		`(async () => { await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(item.path)}), fm => { fm.keep = 'edited'; }); return null; })()`,
	);
	await s.showTargets(item);
	await h.waitFor(`document.querySelector('.jira-kanban-move [data-permission="allowed"]')`, 15000);
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyDown',
		key: 'Escape',
		code: 'Escape',
		windowsVirtualKeyCode: 27,
	});
	await h.client.send('Input.dispatchKeyEvent', {
		type: 'keyUp',
		key: 'Escape',
		code: 'Escape',
		windowsVirtualKeyCode: 27,
	});
	await h.waitFor(`!document.querySelector('.modal-container')`);
	await s.checkStores(item, false, true);
	await h.setJiraOffline('/jira-a', true);
	await normalSync(h, s, item);
	await h.setJiraOffline('/jira-a', false);
	await s.open(base);
	await s.checkStores(item, false, true);
	h.check('failed real normal sync, metadata reads and ordinary edits retain stale diagnostic', true);
	const rows = await normalSync(h, s, item, { changeSelection: 1 });
	assert.equal(rows.filter((row) => row.method === 'GET' && row.issueKey === item.key).length, 1);
	assert(
		rows.filter((row) => row.issueKey === item.key).every((row) => row.connectionId === item.account.connectionId),
	);
	await s.open(base);
	await s.checkStores(item, false, false);
	assert.equal((await s.local(item)).status, 'In Progress');
	await h.restart();
	await installRecoveryClock(h);
	await s.open(base);
	await s.checkStores(item, false, false);
	h.check(
		'fetch-captured identity and canonical returned status repair exact note through real writer/observer; cleanup survives restart',
		true,
		{ rows },
	);
}

async function nonstatusRecovery(h, s, base, item, expectedWrites) {
	const priority = await s.makeBoard('priority', 'priority', {
		columns: [
			['medium', 'Medium'],
			['high', 'High'],
		],
		targets: [
			{
				connectionId: item.account.connectionId,
				property: 'note.priority',
				localValue: 'High',
				jiraField: 'priority',
				jiraValue: { id: '1' },
			},
		],
	});
	await s.open(priority);
	await h.injectJiraFault({ contextPath: '/jira-a', issueKey: item.key, kind: 'committed-then-drop' });
	await s.move(item, 'high');
	expectedWrites.push(s.expectedWrite(item, null, { priority: { id: '1' } }));
	// Journal enrollment precedes dispatch. Recovery becomes eligible only after that attempt settles.
	await s.waitNotice(item);
	await h.waitFor(`(${s.pendingExpression(item)})?.reason === 'outcome-unknown'`);
	await s.checkStores(item, true, false);
	await h.patchJiraFixture('/jira-a', item.key, { status: status(3), priority: { id: '3', name: 'Low' } });
	const before = await s.local(item),
		offset = (await h.ledger()).length;
	await s.refresh(item);
	await s.checkStores(item, false, false);
	assert.deepEqual(await s.local(item), { ...before, status: 'Review', priority: 'Low' });
	await s.exactWrites(
		offset,
		[],
		'non-status GET recovery patches only canonical affected field and status, preserving unrelated properties',
	);
	await s.open(base);
}

async function normalSyncEvidence(h, s, base, expectedWrites) {
	const [a, b] = [s.cards[20], s.cards[21]];
	const other = JSON.parse(await h.readVault('same-url-settings.json')).connections[1];
	await s.patchSettings({ connections: [...s.initial.connections, other], currentConnectionIndex: 0 });
	await s.close();
	await s.open(base);
	await makeStale(h, s, a, expectedWrites);
	await makeStale(h, s, b, expectedWrites);
	const bBytes = await h.readVault(b.path),
		bDiagnostic = await h.evaluate(s.diagnosticExpression(b));
	const rows = await normalSync(h, s, a, { changeSelection: 2 });
	assert(rows.filter((row) => row.issueKey === a.key).every((row) => row.connectionId === a.account.connectionId));
	await s.open(base);
	await s.checkStores(a, false, false);
	await s.checkStores(b, false, true);
	await h.assertVaultUnchanged(b.path, bBytes);
	assert.deepEqual(await h.evaluate(s.diagnosticExpression(b)), bDiagnostic);
	h.check(
		'two same-URL accounts/shared key: mid-flight selection change clears only captured account/exact file',
		true,
		{ rows },
	);
	const omitted = await normalSync(h, s, b, { fields: ['summary'] });
	await s.open(base);
	await s.checkStores(b, false, true);
	assert.equal(omitted.filter((row) => row.method === 'GET' && row.issueKey === b.key).length, 1);
	assert(omitted.filter((row) => row.issueKey === b.key).every((row) => !row.requestedFields.includes('status')));
	h.check('configured fields omitting status retain diagnostic; no extra status fetch fabricates evidence', true);
	// Two possible status properties prevent unique evidence capture even when the writer completes.
	await h.evaluate(
		`(() => { ${plugin}.settings.fieldMapping.fieldMappings.status_alias = { jiraFieldName: 'status', toJira: () => null, fromJira: issue => issue.fields.status?.name }; return null; })()`,
	);
	await normalSync(h, s, b);
	await h.evaluate(`delete ${plugin}.settings.fieldMapping.fieldMappings.status_alias`);
	await s.open(base);
	await s.checkStores(b, false, true);
	h.check('ambiguous mapping evidence cannot clear a completed normal writer warning', true);
	await normalSync(h, s, b, { customKey: true });
	await s.open(base);
	await s.checkStores(b, false, true);
	h.check('custom-key normal sync without a captured exact file cannot borrow key-cache identity as evidence', true);
	// After independent evidence failures, one genuine exact-file sync supplies usable proof.
	await normalSync(h, s, b);
	await s.open(base);
	await s.checkStores(b, false, false);
	assert.equal((await s.local(b)).status, 'In Progress');
	h.check('later exact-file/account canonical regular sync durably clears retained diagnostic', true);
	// Keep the mapping signature identical before/after failure: the normal writer catches the thrown conversion.
	await h.evaluate(`(async () => {
		window.__us3Mapping = ${plugin}.settings.fieldMapping.fieldMappings.status;
		window.__us3FailMapping = false;
		${plugin}.settings.fieldMapping.fieldMappings.status = { toJira: () => null, fromJira: issue => { if (window.__us3FailMapping) throw new Error('Injected caught mapping failure'); return issue.fields.status?.name ?? ''; } };
		await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(b.path)}), fm => { fm.status = 'To Do'; });
		return null;
	})()`);
	await makeStale(h, s, b, expectedWrites);
	await h.evaluate('window.__us3FailMapping = true');
	await normalSync(h, s, b);
	await s.open(base);
	await s.checkStores(b, false, true);
	assert.equal((await s.local(b)).status, 'To Do');
	h.check('unchanged captured mapping catches a normal-writer error; persisted disagreement retains warning', true);
	await h.evaluate('window.__us3FailMapping = false');
	await normalSync(h, s, b);
	await s.open(base);
	await s.checkStores(b, false, false);
	await h.evaluate(
		`(() => { const maps = ${plugin}.settings.fieldMapping.fieldMappings; if (window.__us3Mapping) maps.status = window.__us3Mapping; else delete maps.status; delete window.__us3Mapping; delete window.__us3FailMapping; return null; })()`,
	);
	// Substitute a real, different TFile at the writer's resolution boundary after fetch captured A.
	await h.evaluate(
		`(async () => { await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(a.path)}), fm => { fm.status = 'To Do'; }); return null; })()`,
	);
	await makeStale(h, s, a, expectedWrites);
	const aBytes = await h.readVault(a.path);
	await normalSync(h, s, a, {
		afterSend: async () => {
			await h.evaluate(`(() => {
			const vault = app.vault, original = vault.getFileByPath;
			const substitute = original.call(vault, ${JSON.stringify(b.path)});
			window.__us3Substituted = false;
			vault.getFileByPath = function(path) { if (path === ${JSON.stringify(a.path)}) { vault.getFileByPath = original; window.__us3Substituted = true; return substitute; } return original.call(this, path); };
			return null;
		})()`);
		},
	});
	assert(await h.evaluate('window.__us3Substituted'));
	await h.assertVaultUnchanged(a.path, aBytes);
	await s.open(base);
	await s.checkStores(a, false, true);
	h.check('a substituted writer file cannot consume another exact file/account diagnostic', true);
	await normalSync(h, s, a);
	await s.open(base);
	await s.checkStores(a, false, false);
}
