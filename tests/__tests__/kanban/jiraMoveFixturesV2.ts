import { MoveService } from '../../../src/kanban/moveService';
import { PendingSyncStore } from '../../../src/kanban/pendingSyncStore';
import { emptyBoardConfigV2 } from '../../../src/kanban/config/boardCodec';
import { jiraOperationConfigV2 } from '../../../src/kanban/config/operationConfig';
import { moveHarness } from './moveFixtures';

export function jiraMoveHarnessV2() {
	const h = moveHarness(),
		note = h.add();
	const config = { ...emptyBoardConfigV2(), mode: 'jira' as const, viewId: 'preflight' };
	config.jira.connectionBindings = [
		{ path: note.file.path, fileCtime: note.file.stat.ctime, issueKey: note.ref.issueKey, connectionId: 'a' },
	];
	config.columnsByProperty['note.status'] = [
		{ id: 'current', representedValues: ['To Do', 'Open'], label: 'Current', collapsed: false },
		{ id: 'finished', representedValues: ['Review', 'Done'], label: 'Finished', collapsed: false },
	];
	config.jira.statusBindings = [
		{ connectionId: 'a', localValue: 'Review', statusId: '3' },
		{ connectionId: 'a', localValue: 'Done', statusId: '4' },
	];
	note.source.boardConfigV2 = config;
	note.source.config = jiraOperationConfigV2(config);
	h.remote.set(note.ref.issueKey, { status: { id: '1', name: 'To Do' }, issuetype: { id: 'bug', name: 'Bug' } });
	const original = h.http.getMockImplementation()!;
	let transitions: unknown[] = [
		{ id: 'finish', name: 'Finish', to: { id: '4', name: 'Done' }, hasScreen: false, fields: {} },
	];
	h.http.mockImplementation(async (p) => {
		const response = await original(p);
		return p.url.includes('/transitions') && p.method !== 'post'
			? { ...response, json: { transitions } }
			: response;
	});
	const store = new PendingSyncStore(h.plugin, h.environment),
		service = new MoveService(h.plugin, h.environment, store);
	return {
		...h,
		...note,
		config,
		store,
		service,
		transitions: (value: unknown[]) => {
			transitions = value;
		},
	};
}
