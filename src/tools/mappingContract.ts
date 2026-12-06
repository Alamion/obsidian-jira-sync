import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { obsidianJiraFieldMappings, type FieldMapping } from '../default/obsidianJiraFieldsMapping';
import { getPropertyOwnership } from '../kanban/moves/propertyOwnership';
import { mappingFunctionIdentity } from './convertFunctionString';

export function kanbanMappings(plugin: JiraPlugin): Record<string, FieldMapping> {
	return { ...obsidianJiraFieldMappings, ...plugin.settings.fieldMapping.fieldMappings };
}

/** A non-executable fingerprint guards both field roles and conversion functions. */
export function kanbanMappingSignature(
	plugin: JiraPlugin,
	properties: readonly string[],
	apiVersion: '2' | '3',
	keyProperty = 'key',
): string {
	const mappings = kanbanMappings(plugin);
	const text = JSON.stringify([
		apiVersion,
		keyProperty,
		[...new Set(properties)].sort().map((property) => {
			const mapping = mappings[property];
			return [
				property,
				mapping?.jiraFieldName ?? property,
				mappingFunctionIdentity(mapping?.toJira),
				mappingFunctionIdentity(mapping?.fromJira),
			];
		}),
	]);
	let hash = 2166136261;
	for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
	return `v1-${(hash >>> 0).toString(16)}`;
}

export function pullSyncPolicy(plugin: JiraPlugin): string {
	return JSON.stringify([
		plugin.settings.fetchIssue.expand,
		Object.keys(getPropertyOwnership(plugin).state().properties).sort(),
	]);
}
export function pullMappingSignature(plugin: JiraPlugin, context: RequestContext, keyProperty: string): string {
	return JSON.stringify([
		kanbanMappingSignature(plugin, Object.keys(kanbanMappings(plugin)), context.apiVersion, keyProperty),
		pullSyncPolicy(plugin),
	]);
}
export function pullContractInput(plugin: JiraPlugin, keyProperty: string, statusProperty: string): string {
	return JSON.stringify([
		'full-refresh-v2',
		keyProperty,
		statusProperty,
		pullSyncPolicy(plugin),
		Object.entries(kanbanMappings(plugin))
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, mapping]) => [
				key,
				mapping.jiraFieldName,
				mappingFunctionIdentity(mapping.fromJira),
				mappingFunctionIdentity(mapping.toJira),
			]),
	]);
}
