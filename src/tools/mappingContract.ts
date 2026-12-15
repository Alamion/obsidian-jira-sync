import type JiraPlugin from '../main';
import type { RequestContext } from '../interfaces/kanban';
import { obsidianJiraFieldMappings, type FieldMapping } from '../default/obsidianJiraFieldsMapping';
import { getPropertyOwnership } from '../kanban/moves/propertyOwnership';
import { mappingFunctionIdentity } from './convertFunctionString';
import { relatedPolicy } from './relatedMappingConfig';

/** Do not add a tuple element for legacy rows: persisted legacy hashes are exact contracts. */
function relatedSignature(mapping?: FieldMapping): unknown[] {
	const state = mapping?.relatedState;
	if (!state || state.state === 'legacy') return [];
	return [relatedPolicy.revision, state.state === 'ready' ? state.canonicalSignature : state.raw];
}

export function kanbanMappings(plugin: JiraPlugin): Record<string, FieldMapping> {
	return { ...obsidianJiraFieldMappings, ...plugin.settings.fieldMapping.fieldMappings };
}

/** Related-derived role values cannot authorize identity/status/move mutations. */
export function assertPlainMappingRoles(plugin: JiraPlugin, properties: readonly string[]): void {
	const mappings = kanbanMappings(plugin);
	for (const role of properties) {
		const property = role.startsWith('note.') ? role.slice(5) : role;
		const state = mappings[property]?.relatedState;
		if (state && state.state !== 'legacy') throw new Error('field-read-only');
	}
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
				...relatedSignature(mapping),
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
				...relatedSignature(mapping),
			]),
	]);
}
