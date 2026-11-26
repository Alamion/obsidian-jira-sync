import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { createSuite, plugin, runtime, status, mutations } from './us3-common.mjs';

/** Actual persisted V2 origin/recovery boundary; the old visual surface is not V2 UI acceptance. */
export async function run(h, context) {
	const s = await createSuite(h, context, 'v2-origin', 'us3-source-fixtures'),
		item = s.cards[0];
	const initialStatus = (await s.remote(item)).fields.status;
	const initialOwnership = (await h.readSettings()).localStageProperties;
	try {
		await s.control({
			action: 'patch-issue',
			contextPath: item.account.contextPath,
			issueKey: item.key,
			fields: { status: status(1) },
		});
		const base = await s.makeBoard('raw origin');
		await s.open(base);
		await h.injectJiraFault({
			contextPath: item.account.contextPath,
			connectionId: item.account.connectionId,
			issueKey: item.key,
			kind: 'canonical-read-failure',
		});
		await s.move(item);
		await s.waitNotice(item);
		await s.checkStores(item, true, false);
		const offset = (await h.ledger()).length;
		const document = parse(await h.readVault(base)),
			legacy = JSON.parse(document.views[0].jiraKanban);
		const config = {
			schemaVersion: 2,
			viewId: 'actual-origin-probe',
			mode: 'local',
			columnsByProperty: Object.fromEntries(
				Object.entries(legacy.columnsByProperty).map(([property, columns]) => [
					property,
					columns.map((column) => ({
						id: column.id,
						representedValues: [column.value],
						label: column.label,
						collapsed: column.collapsed,
					})),
				]),
			),
			unlistedPolicy: 'column',
			presentation: {},
			columnPresentation: {},
			cardPlacement: {},
			filters: legacy.filters,
			jira: {
				fields: legacy.fields,
				connectionBindings: [],
				meBindings: [],
				fieldTargets: [],
				statusBindings: [],
				routing: [],
			},
		};
		const save = async () => {
			document.views[0].jiraKanban = JSON.stringify(config);
			await h.evaluate(
				`(async()=>{await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(base)}),${JSON.stringify(stringify(document))});return null;})()`,
			);
			await h.waitFor(
				`${runtime}.documents.get(${JSON.stringify(base)})?.value.views[0].jiraKanban === ${JSON.stringify(document.views[0].jiraKanban)}`,
			);
		};
		await s.close();
		await save();
		// Deliberately unreadable persisted policy must survive restart without permitting repair.
		await s.patchSettings({ localStageProperties: { schemaVersion: 999, opaqueRecovery: true } });
		await h.saveLayout();
		await h.restart();
		const captured = (await h.readSettings()).pendingKanbanSync.entries.find(
			(entry) => entry.filePath === item.path,
		);
		assert(captured);
		const unchanged = await h.readVault(item.path);
		for (const [policy, reason] of [
			[{ schemaVersion: 999, opaqueRecovery: true }, 'local-stage-registry-unavailable'],
			[
				{
					schemaVersion: 1,
					properties: {
						[`note.${captured.statusProperty}`]: [{ basePath: 'other.base', viewId: 'other-owner' }],
					},
				},
				'property-reserved-local',
			],
		]) {
			await s.patchSettings({ localStageProperties: policy });
			const blocked = await h.evaluate(`(async()=>await ${runtime}.store.refreshPending('explicit'))()`);
			assert(blocked.some((result) => result.kind === 'still-pending' && result.reason === reason));
			await h.assertVaultUnchanged(item.path, unchanged);
			const retained = (await h.readSettings()).pendingKanbanSync.entries.find(
				(entry) => entry.operationId === captured.operationId,
			);
			assert.deepEqual(retained, { ...captured, lastProblem: reason });
		}
		h.check(
			'opaque ownership across restart and captured status reservation preserve note/journal identity and block repair',
			true,
		);
		await s.patchSettings({ localStageProperties: initialOwnership });
		const validPending = (await h.readSettings()).pendingKanbanSync;
		try {
			const duplicate = {
				schemaVersion: 1,
				entries: [
					...validPending.entries,
					{
						...validPending.entries.find((entry) => entry.operationId === captured.operationId),
						issueKey: 'RECOVERY-999',
						filePath: 'no-such-recovery-note.md',
					},
				],
			};
			await s.patchSettings({ pendingKanbanSync: duplicate });
			assert.deepEqual(await h.evaluate(`(async()=>await ${runtime}.store.refreshPending('explicit'))()`), []);
			assert.deepEqual((await h.readSettings()).pendingKanbanSync, duplicate);
			await h.assertVaultUnchanged(item.path, unchanged);
		} finally {
			await s.patchSettings({ pendingKanbanSync: validPending });
		}
		h.check(
			'duplicate operation IDs for distinct scoped issues make the hydrated journal read-only without dropping either record',
			true,
		);
		const recovered = await h.evaluate(`(async()=>await ${runtime}.store.refreshPending('explicit'))()`);
		assert(recovered.some((result) => result.kind === 'reconciled'));
		await s.checkStores(item, false, false);
		assert.equal((await s.local(item)).status, 'Done');
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 0);
		h.check(
			'captured V1 pending survives restart into V2 local/unbound config and repairs exact note with GET-only recovery',
			true,
		);
		const ref = { connectionId: item.account.connectionId, issueKey: item.key, filePath: item.path },
			origin = { originBasePath: base, originViewName: document.views[0].name };
		assert.equal(
			await h.evaluate(`Boolean(${runtime}.resolveSource(${JSON.stringify(ref)},${JSON.stringify(origin)}))`),
			false,
		);
		h.check('the temporary captured recovery scope does not grant new V2 membership', true);
		config.mode = 'jira';
		config.jira.connectionBindings = [
			{
				path: item.path,
				fileCtime: await h.evaluate(`app.vault.getFileByPath(${JSON.stringify(item.path)}).stat.ctime`),
				issueKey: item.key,
				connectionId: item.account.connectionId,
			},
		];
		await save();
		assert.equal(
			await h.evaluate(`Boolean(${runtime}.resolveSource(${JSON.stringify(ref)},${JSON.stringify(origin)}))`),
			true,
		);
		const localValue = (await s.local(item)).status;
		config.columnsByProperty['note.status'] = [
			{
				id: 'current-preflight',
				label: 'Current',
				representedValues: [localValue, 'Alternative local'],
				collapsed: false,
			},
			{
				id: 'combined-preflight',
				label: 'Combined',
				representedValues: ['To Do', 'In Progress'],
				collapsed: false,
			},
		];
		config.jira.statusBindings = [
			{ connectionId: item.account.connectionId, localValue: 'To Do', statusId: '1' },
			{ connectionId: item.account.connectionId, localValue: 'In Progress', statusId: '2' },
		];
		await save();
		const noOpOffset = (await h.ledger()).length;
		assert.deepEqual(
			await h.evaluate(
				`(async()=>await ${runtime}.service.preflight(${JSON.stringify(ref)},['current-preflight']))()`,
			),
			[{ columnId: 'current-preflight', state: 'allowed', actionIds: [] }],
		);
		assert.equal((await h.ledger()).length, noOpOffset);
		const choices = await h.evaluate(
			`(async()=>await ${runtime}.service.preflight(${JSON.stringify(ref)},['combined-preflight']))()`,
		);
		assert.equal(choices[0].state, 'blocked');
		assert.equal(choices[0].reason, 'action-choice-required');
		assert.deepEqual(choices[0].candidates.map((candidate) => candidate.statusId).sort(), ['1', '2']);
		config.jira.routing = [
			{
				columnId: 'combined-preflight',
				connectionId: item.account.connectionId,
				statusId: '2',
				transitionId: 'to-2',
			},
		];
		await save();
		const resolved = await h.evaluate(
			`(async()=>await ${runtime}.service.preflight(${JSON.stringify(ref)},['combined-preflight']))()`,
		);
		assert.equal(resolved[0].state, 'allowed');
		assert.deepEqual(resolved[0].actionIds, ['to-2']);
		h.check(
			'V2 aggregated status preflight returns canonical choices and rule-narrowed GET-only offers; same-column membership makes zero remote requests',
			true,
		);
		const execute = async (operationId, targetColumnId, extra = {}) =>
			h.evaluate(
				`(async()=>await ${runtime}.service.move(${JSON.stringify({
					operationId,
					source: ref,
					groupingProperty: 'note.status',
					sourceValue: (await s.local(item)).status,
					targetColumnId,
					dataGeneration: 0,
					...extra,
				})}))()`,
			);
		const beforeNoop = (await h.ledger()).length,
			noteBefore = await h.readVault(item.path);
		assert.equal((await execute('native-v2-noop', 'current-preflight')).kind, 'no-op');
		assert.equal((await h.ledger()).length, beforeNoop);
		await h.assertVaultUnchanged(item.path, noteBefore);
		assert.equal(
			(
				await execute('native-v2-selected', 'combined-preflight', {
					chosenTransitionId: 'to-2',
					chosenDestinationStatusId: '2',
				})
			).kind,
			'success',
		);
		assert.equal((await s.local(item)).status, 'In Progress');
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 1);
		assert.equal((await s.local(item)).keep, item.fields.keep);
		assert.equal(
			(await h.readVault(item.path)).split('\n---\n').slice(1).join('\n---\n'),
			noteBefore.split('\n---\n').slice(1).join('\n---\n'),
		);
		h.check(
			'native V2 service sends one selected canonical transition, consumes readback and preserves body/unrelated properties; same-column no-op has zero network',
			true,
		);
		config.jira.statusBindings.push(
			{ connectionId: item.account.connectionId, localValue: 'Review', statusId: '3' },
			{ connectionId: item.account.connectionId, localValue: 'Done', statusId: '4' },
		);
		config.columnsByProperty['note.status'][0] = {
			id: 'return-target',
			label: 'Return',
			representedValues: ['Review', 'Done'],
			collapsed: false,
		};
		config.jira.routing.push({
			columnId: 'return-target',
			connectionId: item.account.connectionId,
			statusId: '4',
			transitionId: 'to-4',
		});
		await save();
		await h.injectJiraFault({
			contextPath: item.account.contextPath,
			connectionId: item.account.connectionId,
			issueKey: item.key,
			kind: 'canonical-read-failure',
		});
		const failedReadback = await execute('native-v2-readback-fault', 'return-target');
		assert.equal(failedReadback.kind, 'pending-sync', JSON.stringify(failedReadback));
		await s.checkStores(item, true, false);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 2);
		config.mode = 'local';
		await save();
		const repaired = await h.evaluate(`(async()=>await ${runtime}.store.refreshPending('explicit'))()`);
		assert(repaired.some((result) => result.kind === 'reconciled'));
		await s.checkStores(item, false, false);
		assert.equal((await s.local(item)).status, 'Done');
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 2);
		config.mode = 'jira';
		await save();
		h.check(
			'V2 canonical-read failure remains journalled and repairs by captured GET-only scope after a mode change, with no replay or placement save',
			true,
		);
		const copy = structuredClone(document);
		copy.views[0].name = 'Renamed copy';
		const copied = JSON.parse(copy.views[0].jiraKanban);
		copied.presentation.columnWidth = 640;
		copy.views[0].jiraKanban = JSON.stringify(copied);
		const copyPath = 'v2-origin copied.base';
		await h.evaluate(
			`(async()=>{await app.vault.create(${JSON.stringify(copyPath)},${JSON.stringify(stringify(copy))});return null;})()`,
		);
		await h.waitFor(`${runtime}.documents.has(${JSON.stringify(copyPath)})`);
		assert.equal(
			await h.evaluate(`Boolean(${runtime}.resolveSource(${JSON.stringify(ref)},${JSON.stringify(origin)}))`),
			false,
		);
		h.check('copied view ID stays ambiguous despite changed native view name and presentation', true);
		copied.viewId = 'distinct-origin-probe';
		copy.views[0].jiraKanban = JSON.stringify(copied);
		await h.evaluate(
			`(async()=>{await app.vault.modify(app.vault.getFileByPath(${JSON.stringify(copyPath)}),${JSON.stringify(stringify(copy))});return null;})()`,
		);
		await h.waitFor(
			`${runtime}.documents.get(${JSON.stringify(copyPath)})?.value.views[0].jiraKanban===${JSON.stringify(copy.views[0].jiraKanban)}`,
		);
		assert.equal(await h.evaluate(`Boolean(${runtime}.resolveSource(${JSON.stringify(ref)}))`), false);
		assert.equal(
			await h.evaluate(`Boolean(${runtime}.resolveSource(${JSON.stringify(ref)},${JSON.stringify(origin)}))`),
			true,
		);
		const ambiguousOffset = (await h.ledger()).length;
		assert.equal((await execute('ambiguous-v2-origin', 'return-target')).kind, 'blocked');
		assert.equal((await h.ledger()).length, ambiguousOffset);
		h.check(
			'distinct eligible V2 views cannot lend arbitrary routing to an unpinned service move; explicit originating scope remains readable',
			true,
		);
		await h.evaluate(
			`(async()=>{await app.vault.delete(app.vault.getFileByPath(${JSON.stringify(copyPath)}));return null;})()`,
		);
		config.jira.connectionBindings[0].fileCtime++;
		await save();
		assert.equal(
			await h.evaluate(`Boolean(${runtime}.resolveSource(${JSON.stringify(ref)},${JSON.stringify(origin)}))`),
			false,
		);
		h.check('replacement creation stamp cannot inherit the old binding or fall back to note links', true);
		assert.equal(mutations((await h.ledger()).slice(offset)).length, 2);
		assert.deepEqual(JSON.parse(parse(await h.readVault(base)).views[0].jiraKanban).cardPlacement, {});
		h.check(
			'V2 origin/recovery checks submit only the two explicit fake-Jira service requests; no replay, status PUT or placement write',
			true,
		);
	} finally {
		await s.patchSettings({ localStageProperties: initialOwnership });
		await s.control({
			action: 'patch-issue',
			contextPath: item.account.contextPath,
			issueKey: item.key,
			fields: { status: initialStatus },
		});
	}
}
