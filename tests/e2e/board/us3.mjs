import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { createSuite, plugin, board, modal, status, mutations } from './us3-common.mjs';

/** T049: production UI → scoped HTTP → exact note → authoritative board, with physical CDP gestures. */
export async function run(h, context) {
	const s = await createSuite(h, context, 'us3', 'us3-service');
	const base = await s.makeBoard('status');
	const firstLedger = (await h.ledger()).length;
	const bytes = new Map(await Promise.all(s.cards.map(async (item) => [item.path, await h.readVault(item.path)])));
	const [
		mouse,
		touch,
		blocked,
		required,
		multiple,
		loading,
		noop,
		stale,
		rejected,
		outdated,
		priority,
		assignee,
		readonly,
		added,
		nonstatus,
		server,
		concurrentA,
		concurrentB,
	] = s.cards;
	try {
		await s.open(base);
		for (const [item, touchInput, target, value] of [
			[mouse, false, 'status-1', 'In Progress'],
			[touch, true, 'status-3', 'Done'],
		]) {
			await s.ready(item);
			const offset = (await h.ledger()).length;
			await h.evaluate('window.__us3SawChecking = false');
			const expression = `(() => { window.__us3SawChecking ||= !!document.querySelector(${JSON.stringify(`${board} .is-checking`)}); return document.querySelector(${JSON.stringify(s.column(target))})?.classList.contains('is-allowed'); })()`;
			const { dropStartedAt } = await h[touchInput ? 'touchDrag' : 'mouseDrag'](
				`${s.card(item)} .jira-kanban-drag-handle`,
				s.zone(target),
				{ permissionExpression: expression },
			);
			await s.waitColumn(item, target);
			await s.checkStores(item, false, false);
			await h.evaluate(
				'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))))',
			);
			const elapsedMs = Date.now() - dropStartedAt;
			const requests = (await h.ledger()).slice(offset);
			h.check(
				`${touchInput ? 'touch' : 'mouse'} handle shows checking then allowed targets`,
				await h.evaluate('window.__us3SawChecking'),
			);
			h.check(
				`${touchInput ? 'touch' : 'mouse'} valid drop persists and paints within strict 3 seconds`,
				elapsedMs < 3000,
				{ elapsedMs, requests: requests.map(({ method, path, startedAt }) => ({ method, path, startedAt })) },
			);
			assert.equal(context.manifest.jiraOrigin, context.jiraOrigin);
			// The harness reports the configured latency; require the acceptance profile itself too.
			const health = await fetch(`${context.jiraOrigin}/__health`, { redirect: 'error' });
			assert.equal((await health.json()).latencyMs, 300);
			await s.assertAgreement(item, value, target);
			assert.deepEqual(await s.local(item), { ...item.fields, status: value });
			assert.equal((await h.readVault(item.path)).split('---')[2], bytes.get(item.path).split('---')[2]);
			await s.exactWrites(
				offset,
				[s.expectedWrite(item, target === 'status-1' ? 'to-2' : 'to-4')],
				'allowed gesture sends exactly one transition-only payload',
			);
			assert(requests.filter((row) => row.method === 'GET' && row.path.endsWith('/transitions')).length >= 2);
			h.check(
				'gesture preflight and drop both fetch current workflow; canonical GET follows POST',
				requests.findLastIndex((row) => row.method === 'GET' && row.path.endsWith(`/${item.key}`)) >
					requests.findIndex((row) => row.method === 'POST'),
			);
		}
		for (const [item, expectedReason] of [
			[blocked, /transition|workflow|available/i],
			[required, /Resolution|Comment/i],
		]) {
			const offset = (await h.ledger()).length;
			await s.showTargets(item);
			const row = `${modal} [data-column-id="status-3"]`;
			await h.waitFor(`document.querySelector(${JSON.stringify(row)})?.dataset.permission === 'blocked'`, 15000);
			h.check(
				`${item.key} unavailable target is disabled with a textual reason`,
				await h.evaluate(
					`document.querySelector(${JSON.stringify(`${row} button`)}).disabled && ${expectedReason}.test(document.querySelector(${JSON.stringify(`${row} .jira-kanban-target-reason`)}).textContent)`,
				),
			);
			await h.click('.modal > :is(.modal-close-button,.modal-header-button)');
			await h.waitFor(`!document.querySelector('.modal-container')`);
			await h.mouseDrag(`${s.card(item)} .jira-kanban-drag-handle`, s.zone('status-3'), {
				permissionExpression: `document.querySelector(${JSON.stringify(s.column('status-3'))})?.classList.contains('is-blocked')`,
			});
			await s.waitColumn(item, 'status-0');
			await h.assertVaultUnchanged(item.path, bytes.get(item.path));
			assert.equal((await s.remote(item)).fields.status.name, 'To Do');
			await s.exactWrites(offset, [], `${item.key} forbidden gesture changes neither note nor Jira`);
		}
		{
			const offset = (await h.ledger()).length;
			await s.showTargets(loading);
			const selector = `${modal} [data-column-id="status-3"]`;
			await h.waitFor(`document.querySelector(${JSON.stringify(selector)})?.dataset.permission === 'checking'`);
			h.check(
				'loading targets show a textual checking reason and disable submission',
				await h.evaluate(
					`Array.from(document.querySelectorAll(${JSON.stringify(`${modal} [data-action="select-target"]`)})).every(el => el.disabled) && document.querySelector(${JSON.stringify(`${selector} .jira-kanban-target-reason`)}).textContent.trim().length > 0`,
				),
			);
			await h.click(`${selector} button`);
			await h.click('.modal > :is(.modal-close-button,.modal-header-button)');
			await h.waitFor(`!document.querySelector('.modal-container')`);
			await s.exactWrites(offset, [], 'click while checking cannot dispatch');
			await h.assertVaultUnchanged(loading.path, bytes.get(loading.path));
			await s.ready(loading);
			await h.mouseDrag(`${s.card(loading)} .jira-kanban-drag-handle`, s.zone('status-2'), {
				holdMs: 0,
				steps: 1,
				permissionExpression: `document.querySelector(${JSON.stringify(s.column('status-2'))})?.classList.contains('is-checking')`,
			});
			await s.ready(loading);
			await h.assertVaultUnchanged(loading.path, bytes.get(loading.path));
			await s.exactWrites(offset, [], 'physical drop during checking cannot dispatch or change note');
		}
		{
			const offset = (await h.ledger()).length;
			await s.move(noop, 'status-0');
			await s.waitNotice(noop);
			await h.assertVaultUnchanged(noop.path, bytes.get(noop.path));
			await s.exactWrites(offset, [], 'same actual column is a byte-preserving no-op');
		}
		{
			const offset = (await h.ledger()).length;
			await s.showTargets(multiple);
			await s.selectTarget('status-3');
			await h.waitFor(
				`document.querySelectorAll(${JSON.stringify(`${modal} [data-action="choose-transition"]`)}).length === 2`,
			);
			assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
			await h.click(`${modal} [data-transition-id="done-two"]`);
			await s.assertAgreement(multiple, 'Done', 'status-3');
			await s.exactWrites(
				offset,
				[s.expectedWrite(multiple, 'done-two')],
				'multiple actions require explicit action choice and send only that ID',
			);
		}
		{
			const offset = (await h.ledger()).length;
			await s.showTargets(stale);
			await h.waitFor(
				`document.querySelector(${JSON.stringify(`${modal} [data-column-id="status-3"]`)})?.dataset.permission === 'allowed'`,
				15000,
			);
			await s.control({ action: 'patch-workflow', contextPath: '/jira-a', issueKey: stale.key, transitions: [] });
			await s.selectTarget('status-3');
			await s.waitNotice(stale);
			await s.waitColumn(stale, 'status-0');
			await h.assertVaultUnchanged(stale.path, bytes.get(stale.path));
			await s.exactWrites(offset, [], 'drop revalidation blocks a workflow changed since preflight');
		}
		for (const [item, isStale] of [
			[rejected, false],
			[outdated, true],
		]) {
			if (isStale) await h.patchJiraFixture('/jira-a', item.key, { status: status(2) });
			await h.injectJiraFault({ contextPath: '/jira-a', issueKey: item.key, kind: 'reject-write' });
			const offset = (await h.ledger()).length;
			await s.move(item);
			await s.waitNotice(item);
			await s.checkStores(item, false, isStale);
			await s.waitColumn(item, 'status-0');
			await h.assertVaultUnchanged(item.path, bytes.get(item.path));
			assert.equal((await s.remote(item)).fields.status.name, isStale ? 'In Progress' : 'To Do');
			h.check(
				`${item.key} rejection preserves bytes/local column and displays Jira reason`,
				await h.evaluate(
					`/workflow|permission/i.test(document.querySelector(${JSON.stringify(s.notice(item))}).textContent)`,
				),
			);
			h.check(
				`${item.key} independent non-color stale warning matches initial alignment`,
				await h.evaluate(
					`Boolean(document.querySelector(${JSON.stringify(`${s.card(item)} .jira-kanban-outdated-status`)})) === ${isStale}`,
				),
			);
			await s.exactWrites(
				offset,
				[s.expectedWrite(item)],
				`${item.key} rejection has zero replay/rollback or pending enrollment`,
			);
		}
		// Render the same stale file in both flat and nested views before successful repair.
		await h.evaluate(
			`(async () => { await app.fileManager.processFrontMatter(app.vault.getFileByPath(${JSON.stringify(outdated.path)}), fm => { fm.parent_key = ${JSON.stringify(mouse.key)}; }); return null; })()`,
		);
		const nested = await s.makeBoard('nested', 'status', { nested: true });
		await s.open(nested, true);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(`${s.card(outdated)} .jira-kanban-outdated-status`)})`,
		);
		const repairedOffset = (await h.ledger()).length;
		await s.move(outdated);
		await s.assertAgreement(outdated, 'Done', null);
		h.check(
			'nested child status repair keeps child under its In Progress parent',
			await h.evaluate(
				`document.querySelector(${JSON.stringify(s.card(outdated))})?.closest('.jira-kanban-children')?.closest('.jira-kanban-card')?.dataset.path === ${JSON.stringify(mouse.path)} && document.querySelector(${JSON.stringify(s.card(outdated))})?.closest('[data-column-id]')?.dataset.columnId === 'status-1'`,
			),
		);
		h.check(
			'verified canonical status repair clears warning in every matching view, including nested card',
			await h.evaluate(
				`!document.querySelector(${JSON.stringify(`.jira-kanban-card[data-path=${JSON.stringify(outdated.path)}] .jira-kanban-outdated-status`)})`,
			),
		);
		await s.exactWrites(
			repairedOffset,
			[s.expectedWrite(outdated)],
			'stale diagnostic repair submits only the explicit successful status move',
		);
		await s.open(base);
		const priorityTargets = s.cards.map((item) => ({
			connectionId: item.account.connectionId,
			property: 'note.priority',
			localValue: 'High',
			jiraField: 'priority',
			jiraValue: { id: '1' },
		}));
		// Dedupe per-connection targets: bindings must be unambiguous.
		const priorityBase = await s.makeBoard('priority', 'priority', {
			columns: [
				['medium', 'Medium'],
				['high', 'High'],
			],
			targets: [...new Map(priorityTargets.map((target) => [target.connectionId, target])).values()],
		});
		await s.open(priorityBase);
		for (const [item, isStale] of [
			[priority, false],
			[nonstatus, true],
		]) {
			if (isStale) await h.patchJiraFixture('/jira-a', item.key, { status: status(2) });
			const offset = (await h.ledger()).length;
			const before = await s.local(item);
			await s.move(item, 'high');
			await s.waitColumn(item, 'high');
			await s.waitNotice(item);
			const after = await s.local(item);
			assert.deepEqual(after, { ...before, priority: 'High' });
			assert.equal((await s.remote(item)).fields.priority.name, 'High');
			await s.checkStores(item, false, isStale);
			await s.exactWrites(
				offset,
				[s.expectedWrite(item, null, { priority: { id: '1' } })],
				'non-status move patches exactly priority; unrepaired stale status retains diagnostic',
			);
		}
		const assigneeBase = await s.makeBoard('assignee', 'assignee', {
			columns: [
				['old', 'Unassigned'],
				['cloud', 'account-a'],
				['server', 'fixture-b'],
			],
			targets: [
				{
					connectionId: 'fixture-a',
					property: 'note.assignee',
					localValue: 'account-a',
					jiraField: 'assignee',
					jiraValue: { accountId: 'account-a' },
				},
				{
					connectionId: 'fixture-b',
					property: 'note.assignee',
					localValue: 'fixture-b',
					jiraField: 'assignee',
					jiraValue: { name: 'fixture-b' },
				},
			],
		});
		// Source must differ from target even when the canonical mapping returns the same server username.
		await h.evaluate(
			`(async () => { for (const path of ${JSON.stringify([assignee.path, server.path])}) await app.fileManager.processFrontMatter(app.vault.getFileByPath(path), fm => { fm.assignee = 'Unassigned'; }); return null; })()`,
		);
		await s.open(assigneeBase);
		for (const [item, target, payload] of [
			[assignee, 'cloud', { accountId: 'account-a' }],
			[server, 'server', { name: 'fixture-b' }],
		]) {
			const offset = (await h.ledger()).length;
			await s.move(item, target);
			await s.waitNotice(item);
			assert.equal((await s.local(item)).assignee, payload.accountId ?? payload.name);
			await s.exactWrites(
				offset,
				[s.expectedWrite(item, null, { assignee: payload })],
				'assignee update uses scoped Cloud accountId or Server name',
			);
		}
		const readonlyBase = await s.makeBoard('read only', 'keep', {
			columns: [
				['keep', 'intact'],
				['other', 'Other'],
			],
		});
		await s.open(readonlyBase);
		const readonlyOffset = (await h.ledger()).length;
		h.check(
			'unmapped field offers no drag handle and explains read-only state',
			await h.evaluate(
				`!document.querySelector(${JSON.stringify(`${s.card(readonly)} .jira-kanban-drag-handle`)}) && document.querySelector(${JSON.stringify(`${s.card(readonly)} [data-action="move-to"]`)}).disabled && document.querySelector(${JSON.stringify(`${s.card(readonly)} .jira-kanban-readonly`)}).textContent.trim().length > 0`,
			),
		);
		await h.mouseDrag(`${s.card(readonly)} .jira-kanban-summary`, s.zone('other'), { holdMs: 0, steps: 2 });
		await h.assertVaultUnchanged(readonly.path, bytes.get(readonly.path));
		await s.exactWrites(readonlyOffset, [], 'read-only body gesture cannot start a move or issue mutation');
		await s.open(base);
		// Two equal keys on distinct servers run concurrently while global selection changes.
		const concurrentOffset = (await h.ledger()).length;
		await s.move(concurrentA, 'status-1');
		await h.waitFor(
			`${plugin}.settings.pendingKanbanSync.entries.some(e => e.issueKey === ${JSON.stringify(concurrentA.key)})`,
		);
		await s.patchSettings({ currentConnectionIndex: 1 });
		await s.move(concurrentB, 'status-3');
		await Promise.all([
			s.assertAgreement(concurrentA, 'In Progress', 'status-1'),
			s.assertAgreement(concurrentB, 'Done', 'status-3'),
		]);
		await s.exactWrites(
			concurrentOffset,
			[s.expectedWrite(concurrentA, 'to-2'), s.expectedWrite(concurrentB)],
			'concurrent equal keys retain scoped connection, auth and exact-file destinations',
		);
		await s.patchSettings({
			connections: [...s.initial.connections]
				.reverse()
				.map((connection) => ({ ...connection, name: `Renamed ${connection.name}` })),
			currentConnectionIndex: 0,
		});
		const renameOffset = (await h.ledger()).length;
		await s.move(mouse, 'status-3');
		await s.assertAgreement(mouse, 'Done', 'status-3');
		await s.exactWrites(
			renameOffset,
			[s.expectedWrite(mouse)],
			'connection rename/reorder retains ID-based routing',
		);
		await addConnectionAcceptance(h, s, added, base);
		const restartOffset = (await h.ledger()).length;
		await h.restart();
		await s.open(base);
		await s.checkStores(outdated, false, false);
		h.check(
			'successful move diagnostic cleanup remains durable after full restart',
			await h.evaluate(
				`!document.querySelector(${JSON.stringify(`${s.card(outdated)} .jira-kanban-outdated-status`)})`,
			),
		);
		await s.exactWrites(restartOffset, [], 'restart never replays or rolls back a completed move');
		const unrelated = s.cards.filter(
			(item) =>
				![
					mouse,
					touch,
					multiple,
					outdated,
					priority,
					assignee,
					added,
					nonstatus,
					server,
					concurrentA,
					concurrentB,
				].includes(item),
		);
		for (const item of unrelated) await h.assertVaultUnchanged(item.path, bytes.get(item.path));
		h.check('all untouched notes retain original bytes', true);
		h.check(
			'entire suite has no status/parent PUT or unrelated issue field mutation',
			mutations((await h.ledger()).slice(firstLedger)).every(
				(row) =>
					row.fields.join() === 'status' ||
					row.fields.join() === 'priority' ||
					row.fields.join() === 'assignee',
			),
		);
	} finally {
		await s.patchSettings({
			connections: s.initial.connections,
			currentConnectionIndex: s.initial.currentConnectionIndex,
		});
		await s.control({ action: 'acceptance-ledger', value: false });
	}
}

async function addConnectionAcceptance(h, s, item, base) {
	const add = async () => {
		await h.evaluate(`(() => { app.setting.open(); app.setting.openTabById('jira-sync'); return null; })()`);
		await h.waitFor(`document.querySelector('.connection-fields-container')`);
		await h.evaluate(
			`(() => { const button = Array.from(document.querySelectorAll('.vertical-tab-content button')).find(el => el.textContent.trim() === '+'); if (!button) throw new Error('Missing Add connection'); button.dataset.us3Add = 'true'; const section = button.closest('.jira-collapsible-section'); section.dataset.us3Connection = 'true'; return null; })()`,
		);
		if (await h.evaluate(`document.querySelector('[data-us3-connection]').classList.contains('collapsed')`))
			await h.click('[data-us3-connection] .jira-collapsible-header');
		const count = (await h.readSettings()).connections.length;
		await h.click('[data-us3-add]');
		await h.waitFor(`${plugin}.settings.connections.length === ${count + 1}`);
		const created = (await h.readSettings()).connections.at(-1);
		assert.equal(typeof created.connectionId, 'string');
		assert(created.connectionId.length > 0);
		// Populate the real settings controls; no reload or factory replacement intervenes.
		await h.evaluate(`(() => {
			const inputs = document.querySelectorAll('.connection-fields-container input');
			for (const [index, value] of [[0, 'Immediate fixture'], [1, ${JSON.stringify(`${new URL(item.fields.self).origin}/jira-a`)}], [2, ${JSON.stringify(item.account.apiToken)}]]) { inputs[index].value = value; inputs[index].dispatchEvent(new Event('input', { bubbles: true })); }
			const api = document.querySelector('.connection-fields-container select'); api.value = '3'; api.dispatchEvent(new Event('change', { bubbles: true }));
			return null;
		})()`);
		await h.evaluate(`(async () => { await ${plugin}.saveSettings(); app.setting.close(); return null; })()`);
		return created.connectionId;
	};
	const id = await add();
	await s.open(base);
	await h.click(`${board} [data-action="columns"]`);
	await h.waitFor(`document.querySelector('.jira-kanban-columns select[name="binding-file"]')`);
	await h.evaluate(
		`(() => { window.__us3BindingForm = document.querySelector('.jira-kanban-columns select[name="binding-file"]'); window.__us3BindingForm.value = ${JSON.stringify(item.path)}; document.querySelector('.jira-kanban-columns select[name="binding-connection"]').value = ${JSON.stringify(id)}; return null; })()`,
	);
	await h.click('.jira-kanban-columns [data-action="bind-note"]');
	await h.waitFor(
		`!window.__us3BindingForm.isConnected && document.querySelector('.jira-kanban-columns') && !document.querySelector('.jira-kanban-columns .jira-kanban-warning').textContent`,
	);
	await h.click('.modal > :is(.modal-close-button,.modal-header-button)');
	await h.waitFor(`!document.querySelector('.modal-container')`);
	const offset = (await h.ledger()).length;
	try {
		await s.move(item);
	} catch (error) {
		const evidence = await h.evaluate(`(() => {
			const runtime = ${plugin}.kanbanRuntime;
			const binding = config => config.connectionBindings.find(row => row.path === ${JSON.stringify(item.path)});
			return { documents: [...runtime.documents].filter(([path]) => path === ${JSON.stringify(base)}).map(([path, doc]) => ({ path, bindings: doc.value.views.map(view => binding(JSON.parse(view.jiraKanban))) })),
				views: [...runtime.views].filter(view => view.name === ${JSON.stringify(base.replace(/\.base$/, ''))}).map(view => ({ name: view.name, binding: binding(view.config()), origin: runtime.origin(view) })) };
		})()`);
		throw new Error(error.message + '\nOrigin evidence: ' + JSON.stringify(evidence));
	}
	await s.waitColumn(item, 'status-3');
	assert.equal((await s.local(item)).status, 'Done');
	const options = JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban);
	assert.equal(options.connectionBindings.find((binding) => binding.path === item.path).connectionId, id);
	await s.exactWrites(
		offset,
		[s.expectedWrite(item)],
		'Add connection → immediate UI binding → real HTTP move without reload',
	);
	await h.restart();
	assert((await h.readSettings()).connections.some((connection) => connection.connectionId === id));
	await s.open(base);
	h.check('new connection ID and successful immediate binding survive save/full reload', true);
	// The settings UI has no delete/reorder control; removal is isolated fixture configuration.
	await s.patchSettings({
		connections: (await h.readSettings()).connections.filter((connection) => connection.connectionId !== id),
		currentConnectionIndex: 0,
	});
	const newId = await add();
	assert.notEqual(newId, id);
	await s.close();
	await s.open(base);
	const before = (await h.ledger()).length;
	h.check(
		'delete/re-add generates a fresh ID; old binding stays disabled',
		await h.evaluate(
			`document.querySelector(${JSON.stringify(`${s.card(item)} [data-action="move-to"]`)}).disabled`,
		),
	);
	await s.exactWrites(before, [], 'old ID binding cannot route to a re-added record by array position');
}
