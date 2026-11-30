import { App, BasesEntry, BasesQueryResult, Value, StringValue } from '../../__mocks__/obsidian';
import { defaultBoardConfig, getPropertyOrder } from '../../../src/kanban/boardConfig';
import { snapshotResults } from '../../../src/kanban/boardModel';

export function fixture(values: Record<string, Value> = {}, order = Object.keys(values)) {
	const app = Object.assign(new App(), { renderContext: { hoverPopover: null } });
	const file = app.vault.seedFile('issues/card.md');
	const config = defaultBoardConfig();
	const entry = new BasesEntry(file, { key: new StringValue('A-1'), ...values });
	const properties = getPropertyOrder({ getOrder: () => order }, config);
	const snapshot = snapshotResults(new BasesQueryResult([entry]), config, 'note.status', properties);
	const card = snapshot.cards.get(file.path)!;
	const context = {
		app,
		values: new Map(properties.map((id) => [id, entry.getValue(id)])),
		jiraBaseUrl: 'https://jira.example/context/',
	};
	return { app, card, context, snapshot };
}
