import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { assertLoopbackUrl, FIXTURE_CONNECTIONS, SAME_URL_ACCOUNT } from '../fake-jira.mjs';

export const plugin = "app.plugins.plugins['jira-sync']";
export const runtime = `${plugin}.kanbanRuntime`;
export const board = '.workspace-leaf.mod-active .jira-kanban';
export const modal = '.modal-container .jira-kanban-move';
export const status = (id) => ({ id: String(id), name: ['To Do', 'In Progress', 'Review', 'Done'][id - 1] });
export const mutations = (rows) =>
	rows.filter(
		(row) =>
			(row.method === 'POST' && row.path.endsWith('/transitions')) ||
			(row.method === 'PUT' && /\/issue\//.test(row.path)),
	);

/** Fixture controls and app-boundary faults are confined to the disposable vault/profile. */
export async function createSuite(h, { jiraOrigin, manifest }, name, dataset) {
	assertLoopbackUrl(jiraOrigin);
	const control = async (body) => {
		const response = await fetch(`${jiraOrigin}/__control`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
			redirect: 'error',
		});
		assert.equal(response.status, 200);
	};
	await control({ action: 'acceptance-ledger', value: true });
	await h.waitFor(`${plugin}?.kanbanAvailability?.available === true`, 30000);
	const initial = await h.readSettings();
	const folder = `${name}-cards`;
	const cards = [];
	for (const [index, source] of manifest.datasets[dataset].paths.entries()) {
		const bytes = await h.readVault(source);
		const fields = parse(bytes.split('---')[1]);
		const account =
			fields.key === 'P3-21' && index === 21
				? SAME_URL_ACCOUNT
				: fields.self.includes('/jira-b/')
					? FIXTURE_CONNECTIONS[1]
					: FIXTURE_CONNECTIONS[0];
		cards.push({ key: fields.key, path: `${folder}/${index + 1}.md`, bytes, fields, account });
	}
	await h.evaluate(`(async () => {
		await app.vault.createFolder(${JSON.stringify(folder)});
		for (const item of ${JSON.stringify(cards)}) await app.vault.create(item.path, item.bytes);
		return null;
	})()`);
	const template = parse(await h.readVault('moves.base'));
	const bases = [];
	const card = (item, root = board) => `${root} .jira-kanban-card[data-path=${JSON.stringify(item.path)}]`;
	const column = (id, root = board) => `${root} .jira-kanban-column[data-column-id=${JSON.stringify(id)}]`;
	const zone = (id) => `${column(id)} .jira-kanban-column-body[data-drop-zone]`;
	const patchSettings = (changes) =>
		h.evaluate(
			`(async () => { await ${plugin}.saveSettings(() => (${JSON.stringify(changes)})); return null; })()`,
		);
	const makeBoard = async (suffix, property = 'status', { nested = false, bindings, columns, targets = [] } = {}) => {
		const config = structuredClone(template);
		config.filters = { and: [`file.inFolder(${JSON.stringify(folder)})`] };
		config.views[0].name = `${name} ${suffix}`;
		config.views[0].groupBy.property = property;
		config.views[0].order = ['key', 'summary', 'status', 'priority', 'assignee', 'keep'];
		const options = JSON.parse(config.views[0].jiraKanban);
		options.subtaskMode = nested ? 'nested' : 'flat';
		options.connectionBindings =
			bindings ??
			cards.map((item) => ({ path: item.path, issueKey: item.key, connectionId: item.account.connectionId }));
		if (columns)
			options.columnsByProperty[`note.${property}`] = columns.map(([id, value]) => ({
				id,
				value,
				label: String(value),
				collapsed: false,
				wipLimit: null,
			}));
		options.fieldTargets = targets;
		config.views[0].jiraKanban = JSON.stringify(options);
		const path = `${name} ${suffix}.base`;
		await h.evaluate(
			`(async () => { await app.vault.create(${JSON.stringify(path)}, ${JSON.stringify(stringify(config))}); return null; })()`,
		);
		await h.waitFor(`${runtime}.documents.has(${JSON.stringify(path)})`, 15000);
		bases.push(path);
		return path;
	};
	const open = async (path, split = false, expectCards = true) => {
		await h.waitFor(`${plugin}?.kanbanAvailability?.available === true`, 30000);
		await h.evaluate(
			`(async () => { ${split ? `await app.workspace.getLeaf('split').openFile(app.vault.getFileByPath(${JSON.stringify(path)}));` : `await app.workspace.openLinkText(${JSON.stringify(path)}, '', false);`} return null; })()`,
		);
		try {
			await h.waitFor(
				`app.workspace.getActiveFile()?.path === ${JSON.stringify(path)} && document.querySelector(${JSON.stringify(board)})${expectCards ? ` && document.querySelector(${JSON.stringify(card(cards[0]))})` : ''}`,
				30000,
			);
		} catch (error) {
			const state = await h
				.evaluate(
					`({
				activeFile: app.workspace.getActiveFile()?.path,
				focused: document.hasFocus(),
				visibility: document.visibilityState,
				boards: Array.from(document.querySelectorAll('.jira-kanban')).map(el => ({
					leaf: el.closest('.workspace-leaf')?.className,
					cards: Array.from(el.querySelectorAll('.jira-kanban-card')).slice(0, 4).map(card => card.dataset.path)
				}))
			})`,
				)
				.catch((diagnosticError) => ({ diagnosticError: diagnosticError.message }));
			throw new Error(`${error.message}; open state: ${JSON.stringify(state)}`);
		}
	};
	const close = async () => {
		await h.evaluate(
			`(async () => { await app.workspace.openLinkText(${JSON.stringify(cards[0].path)}, '', false); return null; })()`,
		);
		await h.waitFor(`app.workspace.getActiveFile()?.path === ${JSON.stringify(cards[0].path)}`);
		await h.saveLayout();
	};
	const local = async (item) => parse((await h.readVault(item.path)).split('---')[1]);
	const remote = async (item) =>
		h.readIssue(item.account.contextPath, item.key, { Authorization: `Bearer ${item.account.apiToken}` });
	const pendingExpression = (item) =>
		`${plugin}.settings.pendingKanbanSync.entries.find(e => e.issueKey === ${JSON.stringify(item.key)} && e.connectionId === ${JSON.stringify(item.account.connectionId)})`;
	const diagnosticExpression = (item) =>
		`${plugin}.settings.outdatedKanbanStatus.entries.find(e => e.filePath === ${JSON.stringify(item.path)} && e.connectionId === ${JSON.stringify(item.account.connectionId)})`;
	const waitColumn = async (item, id) =>
		h.waitFor(
			`document.querySelector(${JSON.stringify(card(item))})?.closest('[data-column-id]')?.dataset.columnId === ${JSON.stringify(id)}`,
			15000,
		);
	const ready = async (item) =>
		h.waitFor(
			`document.querySelector(${JSON.stringify(`${card(item)} [data-action="move-to"]`)})?.disabled === false`,
		);
	const showTargets = async (item) => {
		await ready(item);
		await h.click(`${card(item)} [data-action="move-to"]`);
		await h.waitFor(`document.querySelector(${JSON.stringify(modal)})`);
	};
	const selectTarget = async (id) => {
		const selector = `${modal} [data-column-id=${JSON.stringify(id)}] [data-action="select-target"]`;
		await h.waitFor(`document.querySelector(${JSON.stringify(selector)})?.disabled === false`, 15000);
		await h.click(selector);
	};
	const move = async (item, id = 'status-3', action) => {
		await showTargets(item);
		await selectTarget(id);
		if (action) await h.click(`${modal} [data-transition-id=${JSON.stringify(action)}]`);
		await h.waitFor(`!document.querySelector(${JSON.stringify(modal)})`);
	};
	const notice = (item) => `${board} .jira-kanban-issue-notice[data-key=${JSON.stringify(item.key)}]`;
	const waitNotice = async (item) =>
		h.waitFor(
			`document.querySelector(${JSON.stringify(notice(item))})?.textContent.trim().length > ${item.key.length + 2} && !${runtime}.isBusy({ connectionId: ${JSON.stringify(item.account.connectionId)}, issueKey: ${JSON.stringify(item.key)} })`,
			15000,
		);
	const checkStores = async (item, pending, outdated) => {
		await h.waitFor(
			`Boolean(${pendingExpression(item)}) === ${pending} && Boolean(${diagnosticExpression(item)}) === ${outdated}`,
			15000,
		);
		const saved = await h.readSettings();
		assert.equal(
			saved.pendingKanbanSync.entries.some(
				(e) => e.issueKey === item.key && e.connectionId === item.account.connectionId,
			),
			pending,
		);
		assert.equal(
			saved.outdatedKanbanStatus.entries.some(
				(e) => e.filePath === item.path && e.connectionId === item.account.connectionId,
			),
			outdated,
		);
	};
	const exactWrites = async (offset, expected, label) => {
		const writes = mutations((await h.ledger()).slice(offset));
		assert.deepEqual(
			writes.map(({ method, path, connectionId, payload }) => ({ method, path, connectionId, payload })),
			expected,
		);
		h.check(label, true, { writes });
		return writes;
	};
	const expectedWrite = (item, id = 'to-4', fields) => ({
		method: fields ? 'PUT' : 'POST',
		path: `${item.account.contextPath}/rest/api/${item.account.apiVersion}/issue/${item.key}${fields ? '' : '/transitions'}`,
		connectionId: item.account.connectionId,
		payload: fields ? { fields } : { transition: { id } },
	});
	const assertAgreement = async (item, value, id) => {
		if (id) await waitColumn(item, id);
		else
			await h.waitFor(
				`document.querySelector(${JSON.stringify(`${card(item)} .jira-kanban-value`)})?.textContent === ${JSON.stringify(value)}`,
				15000,
			);
		assert.equal((await local(item)).status, value);
		assert.equal((await remote(item)).fields.status.name, value);
		assert.equal((await local(item)).keep, 'intact');
		await checkStores(item, false, false);
	};
	const refresh = async (item) => {
		await h.click(`${notice(item)} [data-action="refresh-pending"]`);
		await h.waitFor(
			`!document.querySelector(${JSON.stringify(`${notice(item)} [data-action="refresh-pending"]`)}) || document.querySelector(${JSON.stringify(`${notice(item)} [data-action="refresh-pending"]`)})?.disabled === false`,
			15000,
		);
	};
	return {
		cards,
		folder,
		bases,
		initial,
		control,
		card,
		column,
		zone,
		makeBoard,
		open,
		close,
		local,
		remote,
		patchSettings,
		ready,
		showTargets,
		selectTarget,
		move,
		notice,
		waitNotice,
		waitColumn,
		pendingExpression,
		diagnosticExpression,
		checkStores,
		exactWrites,
		expectedWrite,
		assertAgreement,
		refresh,
	};
}

/** Capture the actual registered recovery interval before plugin initialization, never call the service directly. */
export async function installRecoveryClock(h) {
	const source = `(() => {
		if (window.__us3Clock) return;
		const original = window.setInterval;
		const callbacks = [];
		window.__us3Clock = { callbacks, ticks: 0 };
		window.setInterval = function(callback, ms, ...args) {
			if (ms === 60000 && String(callback).includes('refreshPending')) {
				callbacks.push(() => callback(...args));
				return original.call(this, () => {}, 2147483647);
			}
			return original.call(this, callback, ms, ...args);
		};
	})()`;
	await h.client.send('Page.addScriptToEvaluateOnNewDocument', { source });
	await h.reload(`${plugin}?.kanbanAvailability?.available === true && window.__us3Clock?.callbacks.length === 1`);
	await h.evaluate(`(() => {
		const store = ${runtime}.store, original = store.refreshPending;
		window.__us3Clock.done = 0;
		store.refreshPending = async function(trigger) {
			try { return await original.call(this, trigger); }
			finally { if (trigger === 'scheduled') window.__us3Clock.done++; }
		};
		return null;
	})()`);
	h.check('test clock captured exactly the production pending-only 60-second interval', true);
}
export async function tickRecovery(h) {
	await h.evaluate(
		`(() => { if (window.__us3Clock.callbacks.length !== 1) throw new Error('Missing production scheduler'); window.__us3Clock.callbacks[0](); window.__us3Clock.ticks++; return null; })()`,
	);
	await h.waitFor('window.__us3Clock.done === window.__us3Clock.ticks', 15000);
}

/** Fail a specific persistence boundary once; unconditional failures use the existing harness helper. */
export async function failCleanup(h, store, item) {
	await h.evaluate(`(() => {
		const p = ${plugin}, original = p.saveData;
		window.__us3SaveFault = { fired: false };
		p.saveData = async function(data) {
			const before = this.settings[${JSON.stringify(store)}].entries;
			const after = data[${JSON.stringify(store)}].entries;
			if (before.some(e => e.issueKey === ${JSON.stringify(item.key)}) && !after.some(e => e.issueKey === ${JSON.stringify(item.key)})) {
				p.saveData = original; window.__us3SaveFault.fired = true; throw new Error('Injected cleanup failure');
			}
			return original.call(this, data);
		};
		return null;
	})()`);
}
