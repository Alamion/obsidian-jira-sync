import type JiraPlugin from '../../main';
import { captureRequestContext } from '../../tools/kanbanConnection';
import { isRecord } from '../boardConfig';

function read(raw: unknown): { schemaVersion: 1; lastConnectionId?: string } {
	if (raw === undefined) return { schemaVersion: 1 };
	if (
		!isRecord(raw) ||
		raw.schemaVersion !== 1 ||
		Object.keys(raw).some((key) => !['schemaVersion', 'lastConnectionId'].includes(key)) ||
		(raw.lastConnectionId !== undefined &&
			(typeof raw.lastConnectionId !== 'string' || !raw.lastConnectionId.trim()))
	)
		throw new Error('import-preferences-unavailable');
	return raw as { schemaVersion: 1; lastConnectionId?: string };
}
export function importConnections(plugin: JiraPlugin): Array<{ id: string; name: string }> {
	return plugin.settings.connections.flatMap((connection) => {
		try {
			captureRequestContext(plugin.settings.connections, connection.connectionId);
			return [{ id: connection.connectionId, name: connection.name }];
		} catch {
			return [];
		}
	});
}
export function preferredImportConnection(plugin: JiraPlugin): string {
	const options = importConnections(plugin);
	let remembered: string | undefined;
	try {
		remembered = read(plugin.settings.kanbanImportPreferences).lastConnectionId;
	} catch {
		/* Submit fails closed. */
	}
	return options.find((option) => option.id === remembered)?.id ?? options[0]?.id ?? '';
}
export async function rememberImportConnection(plugin: JiraPlugin, id: string): Promise<void> {
	captureRequestContext(plugin.settings.connections, id);
	await plugin.saveSettings((settings) => {
		read(settings.kanbanImportPreferences);
		captureRequestContext(settings.connections, id);
		return { kanbanImportPreferences: { schemaVersion: 1, lastConnectionId: id } };
	});
}
