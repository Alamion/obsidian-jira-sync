import { JiraIssue } from '../interfaces';
import { Notice, TFile } from 'obsidian';
import JiraPlugin from '../main';
import { extractAllJiraSyncValuesFromContent, updateJiraSyncContent } from './sectionTools';
import { FieldMapping, obsidianJiraFieldMappings } from '../default/obsidianJiraFieldsMapping';
import { debugLog } from './debugLogging';
import type { RegularSyncEvidence, RequestContext } from '../interfaces/kanban';
import { isSupportedMoveField } from '../kanban/movePermissions';

export type RegularSyncCompletion = (file: TFile, evidence?: RegularSyncEvidence) => Promise<void>;
const syncObservers = new WeakMap<JiraPlugin, Set<RegularSyncCompletion>>();
const syncFiles = new WeakMap<RegularSyncEvidence, TFile>();
const syncContexts = new WeakMap<RegularSyncEvidence, RequestContext>();

export function captureRegularSyncFile(
	evidence: RegularSyncEvidence,
	file: TFile,
	context: RequestContext,
): RegularSyncEvidence {
	syncFiles.set(evidence, file);
	syncContexts.set(evidence, context);
	return evidence;
}

export function regularSyncFile(evidence: RegularSyncEvidence): TFile | undefined {
	return syncFiles.get(evidence);
}

export function regularSyncContext(evidence: RegularSyncEvidence): RequestContext | undefined {
	return syncContexts.get(evidence);
}

export function registerRegularSyncCompletion(plugin: JiraPlugin, observer: RegularSyncCompletion): () => void {
	const observers = syncObservers.get(plugin) ?? new Set<RegularSyncCompletion>();
	observers.add(observer);
	syncObservers.set(plugin, observers);
	return () => observers.delete(observer);
}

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
				mapping?.toJira.toString(),
				mapping?.fromJira.toString(),
			];
		}),
	]);
	let hash = 2166136261;
	for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
	return `v1-${(hash >>> 0).toString(16)}`;
}

export function mapSingleLocalToJira(
	property: string,
	field: string,
	value: unknown,
	mappings: Record<string, FieldMapping>,
	apiVersion: '2' | '3',
	allowClear = false,
): Record<string, unknown> {
	const mapping = mappings[property];
	if (!mapping || (mapping.jiraFieldName ?? property) !== field || !isSupportedMoveField(field))
		throw new Error('field-read-only');
	if (value === null) {
		if (!allowClear) throw new Error('field-not-clearable');
		return { [field]: null };
	}
	if (!isLocalScalar(value)) throw new Error('invalid-local-value');
	let converted: unknown;
	try {
		converted = mapping.toJira(value, apiVersion);
	} catch {
		throw new Error('mapping-failed');
	}
	if (converted === null || converted === undefined) throw new Error('mapping-failed');
	return { [field]: converted };
}

export function isLocalScalar(value: unknown): value is string | number | boolean {
	return (
		typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
	);
}

export function mapSingleJiraToLocal(
	property: string,
	field: string,
	issue: JiraIssue,
	mappings: Record<string, FieldMapping>,
	apiVersion: '2' | '3',
	frontmatter: Record<string, unknown>,
): string | number | boolean | null {
	const mapping = mappings[property];
	if (!mapping || (mapping.jiraFieldName ?? property) !== field || !(field in issue.fields))
		throw new Error('mapping-unavailable');
	if (issue.fields[field] === null) return null;
	let value: unknown;
	try {
		value = mapping.fromJira(structuredClone(issue), apiVersion, structuredClone(frontmatter));
	} catch {
		throw new Error('mapping-failed');
	}
	if (!isLocalScalar(value)) throw new Error('mapping-failed');
	return value;
}

export function localToJiraFields(
	data_source: Record<string, any>,
	customFieldMappings: Record<string, FieldMapping>,
	apiVersion?: '2' | '3',
): Record<string, any> {
	const jiraFields: Record<string, any> = {};

	// Process frontmatter fields
	for (const [key, value] of Object.entries(data_source)) {
		// Skip internal fields
		if (key.startsWith('_') || value === null || value === undefined) {
			continue;
		}

		// Handle known fields with mappings
		if (key in customFieldMappings) {
			const mapping = customFieldMappings[key];

			try {
				const result = mapping.toJira(value, apiVersion);

				// Skip fields that shouldn't be sent to Jira
				if (result === null) continue;

				const targetKey = mapping.jiraFieldName ?? key;
				jiraFields[targetKey] = result;
			} catch (e) {
				console.error(`Error mapping for ${key}: ${e}`);
				new Notice(`Error mapping for ${key}: ${e}`);
			}
		}
		// Handle custom fields
		else {
			// jiraFields[key] = value;
		}
	}

	return jiraFields;
}

export async function updateJiraToLocal(
	plugin: JiraPlugin,
	file: TFile,
	issue: JiraIssue,
	evidence?: RegularSyncEvidence,
): Promise<void> {
	const apiVersion = evidence?.apiVersion ?? plugin.getCurrentConnection()?.apiVersion;
	// First, update the frontmatter using processFrontMatter
	await plugin.app.fileManager.processFrontMatter(file, (frontmatter) => {
		// Update frontmatter with Jira data
		applyJiraDataToLocal(
			frontmatter,
			issue,
			{
				...obsidianJiraFieldMappings,
				...plugin.settings.fieldMapping.fieldMappings,
			},
			apiVersion,
		);
	});

	// Then, process the file content to update sync sections
	await plugin.app.vault.process(file, (fileContent) => {
		// Extract existing sync sections
		const syncSections = extractAllJiraSyncValuesFromContent(fileContent);

		// Update sync sections with Jira data
		applyJiraDataToLocal(
			syncSections,
			issue,
			{
				...obsidianJiraFieldMappings,
				...plugin.settings.fieldMapping.fieldMappings,
			},
			apiVersion,
		);

		// Update content sections from Jira fields
		let updatedContent = fileContent;
		let updatesDict: Record<string, string> = {};
		for (const [fieldName, fieldValue] of Object.entries(syncSections)) {
			updatesDict[fieldName] = fieldValue;
		}

		debugLog(`Updating sync sections: ${JSON.stringify(updatesDict)}`);
		updatedContent = updateJiraSyncContent(updatedContent, updatesDict);

		return updatedContent;
	});
	for (const observer of syncObservers.get(plugin) ?? []) await observer(file, evidence);
}

export function applyJiraDataToLocal(
	localData: Record<string, any>,
	issue: JiraIssue,
	fieldMappings: Record<string, FieldMapping>,
	apiVersion?: '2' | '3',
): void {
	// Process existing fields in local data
	for (const key of Object.keys(localData)) {
		updateFieldFromJira(key, localData, issue, fieldMappings, apiVersion);
	}

	// Ensure required fields are always processed
	// const requiredFields = ['key', 'summary'];
	// for (const field of requiredFields) {
	// 	if (!(field in localData)) {
	// 		updateFieldFromJira(field, localData, issue, fieldMappings);
	// 	}
	// }
}

function updateFieldFromJira(
	key: string,
	targetObject: Record<string, any>,
	issue: JiraIssue,
	fieldMappings: Record<string, FieldMapping>,
	apiVersion?: '2' | '3',
): void {
	try {
		let value = issue.fields[key];

		// Apply custom mapping if available
		if (key in fieldMappings) {
			value = fieldMappings[key].fromJira(issue, apiVersion, targetObject);
		}

		// Only update if value exists
		if (value !== null && value !== undefined) {
			targetObject[key] = value;
		}
	} catch (e) {
		// Log available mappings for debugging
		logMappingDebugInfo(key, e as Error, fieldMappings);
	}
}

/**
 * Log debug information for mapping errors
 */
function logMappingDebugInfo(key: string, error: Error, fieldMappings: Record<string, FieldMapping>): void {
	console.error(`Error mapping for ${key}: ${error}`);
	new Notice(`Error mapping for ${key}: ${error}`);

	// Create debug info about available mappings
	const mappingInfo: Record<string, { toJira: string; fromJira: string }> = {};

	for (const mappingKey of Object.keys(fieldMappings)) {
		mappingInfo[mappingKey] = {
			toJira: fieldMappings[mappingKey].toJira.toString().trim(),
			fromJira: fieldMappings[mappingKey].fromJira.toString().trim(),
		};
	}

	console.debug(`Available mappings:`, mappingInfo);
}
