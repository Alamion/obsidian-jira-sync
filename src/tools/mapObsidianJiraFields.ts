import { JiraIssue } from '../interfaces';
import { Notice, TFile } from 'obsidian';
import JiraPlugin from '../main';
import { extractAllJiraSyncValuesFromContent, updateJiraSyncContent } from './sectionTools';
import { FieldMapping, obsidianJiraFieldMappings } from '../default/obsidianJiraFieldsMapping';
import type { RegularSyncEvidence, RequestContext } from '../interfaces/kanban';
import { isSupportedMoveField } from '../kanban/movePermissions';
import { getPropertyOwnership } from '../kanban/moves/propertyOwnership';
import { useTranslations } from '../localization/translator';
import { parseDocument, isMap, stringify } from 'yaml';
import { resolveContextConnection } from './kanbanConnection';
import { kanbanMappings, pullContractInput, assertPlainMappingRoles } from './mappingContract';
import { isCompletePullResponse } from '../api/issues';
import type { RelatedSnapshotV1, RelatedMappingConfigV1, RelatedFromJira } from '../interfaces/relatedIssueMapping';
import { createRelatedEvaluation, RelatedMappingFailure } from './relatedMappingContext';
import { prepareRelatedIssues } from '../sync/relatedIssueResolver';
import { copyMappingInput } from './mappingInput';
import { previewPolicy } from '../settings/mappings/preview/policy';
import { assertJiraIssueResponse } from './jiraIssueIdentity';

export { kanbanMappings, kanbanMappingSignature } from './mappingContract';
export type RegularSyncCompletion = (file: TFile, evidence?: RegularSyncEvidence) => Promise<void>;
export type PullCommitReceipt =
	| { kind: 'unavailable'; reason: 'mapping-incomplete' | 'intervening-edit' | 'commit-unverifiable' }
	| {
			kind: 'verified';
			file: TFile;
			path: string;
			fileCtime: number;
			issueKey: string;
			context: RequestContext;
			contractInput: string;
			updated: unknown;
			committedContent: string;
	  };
export class JiraFieldMappingError extends Error {
	constructor(
		readonly field: string,
		readonly cause: unknown,
	) {
		super('mapping-failed');
	}
}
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
export async function notifyRegularSyncCompletion(
	plugin: JiraPlugin,
	file: TFile,
	evidence?: RegularSyncEvidence,
): Promise<void> {
	for (const observer of syncObservers.get(plugin) ?? []) await observer(file, evidence);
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
	if (mapping?.relatedState && mapping.relatedState.state !== 'legacy') throw new Error('field-read-only');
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
	if (mapping?.relatedState && mapping.relatedState.state !== 'legacy') throw new Error('mapping-unavailable');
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
				const result = mapping.toJira(value, apiVersion, data_source);

				// Skip fields that shouldn't be sent to Jira
				if (result === null) continue;

				const targetKey = mapping.jiraFieldName ?? key;
				jiraFields[targetKey] = result;
			} catch {
				notifyMappingFailure();
			}
		}
		// Handle custom fields
		else {
			// jiraFields[key] = value;
		}
	}

	return jiraFields;
}

export function projectJiraNote(
	plugin: JiraPlugin,
	content: string,
	issue: JiraIssue,
	apiVersion?: '2' | '3',
	snapshots?: Record<string, RelatedSnapshotV1>,
): { content: string; frontmatter: Record<string, unknown> } {
	const match = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(content);
	if (!match) throw new Error('frontmatter-unavailable');
	const document = parseDocument(match[2]);
	if (document.errors.length || !isMap(document.contents)) throw new Error('frontmatter-unavailable');
	const previous = document.toJS() as Record<string, unknown>;
	const projected = structuredClone(previous);
	applyOwnedJiraData(plugin, projected, issue, kanbanMappings(plugin), apiVersion, true, undefined, snapshots);
	const body = projectSyncedSections(
		plugin,
		content.slice(match[0].length),
		issue,
		apiVersion,
		true,
		undefined,
		snapshots,
	);
	let changed = false;
	for (const key of Object.keys(previous))
		if (!(key in projected)) {
			document.delete(key);
			changed = true;
		}
	for (const [key, value] of Object.entries(projected))
		if (JSON.stringify(previous[key]) !== JSON.stringify(value)) {
			document.set(key, value);
			changed = true;
		}
	if (!changed) return { content: content.slice(0, match[0].length) + body, frontmatter: projected };
	const newline = match[1].endsWith('\r\n') ? '\r\n' : '\n';
	const header = document
		.toString({ lineWidth: 0 })
		.replace(/\r?\n/g, newline)
		.replace(/(?:\r?\n)$/, '');
	return { content: match[1] + header + match[3] + body, frontmatter: projected };
}

/** Board-only projection. A converter sees earlier successes, but cannot mutate another target. */
export async function projectBoardNote(
	plugin: JiraPlugin,
	content: string,
	issue: JiraIssue,
	context: RequestContext,
	options: {
		keyProperty: string;
		statusProperty: string;
		summaryProperty?: string;
		parentProperty?: string;
		partial?: boolean;
		retry?: boolean;
		current(): void;
	},
) {
	const { keyProperty, statusProperty, summaryProperty = 'summary', parentProperty = 'parent_key' } = options;
	const roles = [
		'key',
		keyProperty,
		statusProperty,
		summaryProperty,
		parentProperty,
		'self',
		'link',
		'openLink',
		'openlink',
	];
	assertPlainMappingRoles(plugin, roles);
	const signature = pullContractInput(plugin, keyProperty, statusProperty);
	const check = () => {
		options.current();
		resolveContextConnection(plugin.settings.connections, context);
		if (signature !== pullContractInput(plugin, keyProperty, statusProperty)) throw new Error('mapping-changed');
	};
	check();
	assertJiraIssueResponse(issue, context, issue.key);
	const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
	if (!match) throw new Error('frontmatter-unavailable');
	const doc = parseDocument(match[1]);
	if (doc.errors.length || !isMap(doc.contents)) throw new Error('frontmatter-unavailable');
	const body = content.slice(match[0].length);
	const sections = extractAllJiraSyncValuesFromContent(body, true);
	const updates: Record<string, string> = Object.create(null);
	const custom = plugin.settings.fieldMapping.fieldMappings;
	const mappings = kanbanMappings(plugin);
	const ownership = getPropertyOwnership(plugin);
	ownership.assertJiraWrite(roles.map((key) => 'note.' + key));
	const reserved = ownership.state().properties;
	if (!options.retry) for (const property of Object.keys(reserved)) doc.delete(property.slice(5));
	const data = doc.toJS() as Record<string, unknown>;
	const required = new Set(['key', keyProperty, statusProperty, summaryProperty, parentProperty, 'self', 'link']);
	const targets = new Set([...Object.keys(data), ...Object.keys(sections), ...required, ...Object.keys(custom)]);
	const configs: Record<string, RelatedMappingConfigV1> = Object.create(null);
	for (const key of targets) {
		if (reserved['note.' + key]) continue;
		const state = mappings[key]?.relatedState;
		if (state?.state === 'ready') configs[key] = state.config;
	}
	const related = Object.keys(configs).length
		? await prepareRelatedIssues(plugin, issue, configs, context, { current: check })
		: undefined;
	check();
	issue = related?.main ?? issue;
	const link = context.expectedBaseUrl + '/browse/' + issue.key;
	const self = issue.self || `${context.expectedBaseUrl}/rest/api/${context.apiVersion}/issue/${issue.key}`;
	const errors: string[] = [];
	const has = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
	for (const key of targets) {
		if (reserved['note.' + key]) continue;
		const marker = has(sections, key);
		const parent = key === parentProperty || key === 'parent' || key === 'parent_key';
		const isKey = key === keyProperty || key === 'key';
		const open = key === 'openLink' || key === 'openlink';
		try {
			let value: unknown;
			if (
				!has(custom, key) &&
				(isKey ||
					key === 'link' ||
					open ||
					parent ||
					key === summaryProperty ||
					key === statusProperty ||
					key === 'self')
			) {
				if (isKey) value = issue.key;
				else if (key === 'self') value = self;
				else if (key === 'link') value = link;
				else if (open) value = `[${issue.key}](${link})`;
				else if (parent) value = issue.fields.parent?.key ?? '';
				else if (key === statusProperty) value = issue.fields.status?.name;
				else value = issue.fields.summary;
			} else {
				if (!has(mappings, key) && !has(issue.fields, key)) continue;
				const input = structuredClone(data);
				if (marker && !has(input, key)) input[key] = sections[key];
				const applied = updateFieldFromJira(
					key,
					input,
					structuredClone(issue),
					mappings,
					context.apiVersion,
					true,
					undefined,
					related?.snapshots[key],
				);
				value = applied ? input[key] : undefined;
			}
			if (parent && !issue.fields.parent) value = '';
			if (
				(isKey && value !== issue.key) ||
				(key === 'self' && value !== self) ||
				(key === 'link' && value !== link) ||
				(open && value !== `[${issue.key}](${link})` && value !== link) ||
				(key === statusProperty && (value == null || value === ''))
			)
				throw new Error('mapping-unavailable');
			if (value == null) continue;
			if (marker) updates[key] = String(value);
			if (has(data, key) || !marker || required.has(key)) {
				doc.set(key, value);
				Object.defineProperty(data, key, { value, enumerable: true, writable: true, configurable: true });
			}
		} catch (error) {
			if (!options.partial) throw error;
			errors.push(key);
		}
	}
	check();
	const rendered = updateJiraSyncContent(body, updates, true);
	return {
		content: `---\n${doc.toString({ lineWidth: 0 })}---\n${rendered}`,
		frontmatter: data,
		errors,
		check,
		main: issue,
	};
}

export function activeRelatedConfigs(plugin: JiraPlugin, content: string): Record<string, RelatedMappingConfigV1> {
	const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
	const frontmatter = match ? parseDocument(match[1]).toJS() : {};
	const active = new Set([
		...Object.keys(frontmatter ?? {}),
		...Object.keys(extractAllJiraSyncValuesFromContent(content)),
	]);
	const protectedProperties = getPropertyOwnership(plugin).state().properties;
	const configs: Record<string, RelatedMappingConfigV1> = Object.create(null);
	for (const [field, mapping] of Object.entries(kanbanMappings(plugin))) {
		if (!active.has(field) || protectedProperties[`note.${field}`]) continue;
		if (mapping.relatedState?.state === 'unavailable') throw new RelatedMappingFailure('invalid-config');
		if (mapping.relatedState?.state === 'ready') configs[field] = mapping.relatedState.config;
	}
	return configs;
}

/** Project once outside the write callback. All captured guards remain authoritative at commit. */
export async function prepareRelatedNote(
	plugin: JiraPlugin,
	content: string,
	issue: JiraIssue,
	context: RequestContext,
	current: () => void = () => {},
	observe?: (error: unknown) => void,
) {
	const signature = pullContractInput(plugin, 'key', 'status');
	const check = () => {
		resolveContextConnection(plugin.settings.connections, context);
		if (pullContractInput(plugin, 'key', 'status') !== signature) throw new RelatedMappingFailure('stale-context');
		current();
	};
	const configs = activeRelatedConfigs(plugin, content);
	if (!Object.keys(configs).length) return undefined;
	assertPlainMappingRoles(plugin, ['key', 'status']);
	const prepared = await prepareRelatedIssues(plugin, issue, configs, context, { current: check, observe });
	check();
	const projected = projectJiraNote(plugin, content, prepared.main, context.apiVersion, prepared.snapshots);
	check();
	return { originalContent: content, ...projected, check, main: prepared.main };
}

export async function updateJiraToLocal(
	plugin: JiraPlugin,
	file: TFile,
	issue: JiraIssue,
	evidence?: RegularSyncEvidence,
	guard?: (content: string, projected?: Readonly<Record<string, unknown>>) => void,
	context?: RequestContext,
	projectionMode: 'strict' | 'ordinary' = 'strict',
	deferredCompletion?: Array<() => Promise<void>>,
	options: {
		silent?: boolean;
		skipUnchanged?: boolean;
		requireUnchanged?: boolean;
		notifyCompletion?: boolean;
		observe?(error: unknown): void;
		receipt?(value: PullCommitReceipt): void;
	} = {},
): Promise<string | undefined> {
	const apiVersion = context?.apiVersion ?? evidence?.apiVersion ?? plugin.getCurrentConnection()?.apiVersion;
	let committedContent: string | undefined;
	let receiptReason: 'mapping-incomplete' | 'intervening-edit' | 'commit-unverifiable' | undefined;
	const receiptPath = file.path,
		receiptCtime = file.stat.ctime;
	const receiptContract = options.receipt && context ? pullContractInput(plugin, 'key', 'status') : undefined;
	if (options.receipt && (!context || !isCompletePullResponse(plugin, issue, context)))
		receiptReason = 'commit-unverifiable';
	const incomplete = (): void => {
		receiptReason = 'mapping-incomplete';
	};
	const ownership = getPropertyOwnership(plugin);
	ownership.state();
	const properties = [...new Set([...Object.keys(issue.fields), ...Object.keys(kanbanMappings(plugin))])].map(
		(key) => `note.${key}`,
	);
	await ownership.withSyncWrite(properties, async () => {
		if (context) resolveContextConnection(plugin.settings.connections, context);
		if (!options.silent && ownership.syncMappingConflicts().length)
			new Notice(useTranslations('kanban').t('move-reasons.property-mapping-conflict'));
		const original = await plugin.app.vault.read(file);
		const capturedContract = pullContractInput(plugin, 'key', 'status');
		const checkRelated = () => {
			if (
				file.path !== receiptPath ||
				file.stat.ctime !== receiptCtime ||
				plugin.app.vault.getFileByPath(receiptPath) !== file ||
				pullContractInput(plugin, 'key', 'status') !== capturedContract
			)
				throw new RelatedMappingFailure('stale-context');
			guard?.(original);
		};
		const related = Object.keys(activeRelatedConfigs(plugin, original)).length > 0;
		if (related) {
			if (!context) throw new RelatedMappingFailure('stale-context');
			const prepared = await prepareRelatedNote(plugin, original, issue, context, checkRelated, options.observe);
			if (!prepared) throw new RelatedMappingFailure('stale-context');
			issue = prepared.main;
			if (options.receipt && isCompletePullResponse(plugin, issue, context)) receiptReason = undefined;
			prepared.check();
			guard?.(original, prepared.frontmatter);
			if (options.requireUnchanged && prepared.content !== original) throw new Error('initial-pull-required');
			if (options.skipUnchanged && prepared.content === original) {
				committedContent = original;
				return;
			}
			committedContent = await plugin.app.vault.process(file, (content) => {
				prepared.check();
				if (content !== original) throw new Error('intervening-edit');
				guard?.(content, prepared.frontmatter);
				return prepared.content;
			});
			return;
		}
		if (guard && projectionMode === 'strict') {
			if (options.skipUnchanged) {
				const content = await plugin.app.vault.read(file);
				guard(content);
				const projected = projectJiraNote(plugin, content, issue, apiVersion);
				guard(content, projected.frontmatter);
				if (projected.content === content) {
					committedContent = content;
					return;
				}
				if (options.requireUnchanged) throw new Error('initial-pull-required');
			}
			committedContent = await plugin.app.vault.process(file, (content) => {
				guard(content);
				const projected = projectJiraNote(plugin, content, issue, apiVersion);
				guard(content, projected.frontmatter);
				return projected.content;
			});
			return;
		}
		// First, update the frontmatter using processFrontMatter
		const before = options.receipt ? await plugin.app.vault.read(file) : undefined;
		const beforeMatch = before === undefined ? null : /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(before);
		let expectedIntermediate: string | undefined;
		if (guard) guard(await plugin.app.vault.read(file));
		await plugin.app.fileManager.processFrontMatter(file, (frontmatter) => {
			if (options.receipt) {
				try {
					if (
						!beforeMatch ||
						JSON.stringify(parseDocument(beforeMatch[1]).toJS()) !== JSON.stringify(frontmatter)
					)
						receiptReason = 'intervening-edit';
				} catch {
					receiptReason = 'commit-unverifiable';
				}
			}
			if (context) resolveContextConnection(plugin.settings.connections, context);
			if (guard) guard(`---\n${stringify(frontmatter)}---\n`);
			// Update frontmatter with Jira data
			applyOwnedJiraData(
				plugin,
				frontmatter,
				issue,
				{
					...obsidianJiraFieldMappings,
					...plugin.settings.fieldMapping.fieldMappings,
				},
				apiVersion,
				false,
				incomplete,
			);
			if (beforeMatch)
				expectedIntermediate = `---\n${stringify(frontmatter)}---\n${before!.slice(beforeMatch[0].length)}`;
			if (guard) guard(`---\n${stringify(frontmatter)}---\n`);
		});
		const intermediate = options.receipt ? await plugin.app.vault.read(file) : undefined;
		if (options.receipt && (intermediate === undefined || intermediate !== expectedIntermediate))
			receiptReason ??= 'intervening-edit';

		// Then, process the file content to update sync sections
		await plugin.app.vault.process(file, (fileContent) => {
			if (options.receipt && fileContent !== intermediate) receiptReason ??= 'intervening-edit';
			if (context) resolveContextConnection(plugin.settings.connections, context);
			guard?.(fileContent);
			const projected = projectSyncedSections(plugin, fileContent, issue, apiVersion, false, incomplete);
			committedContent = projected;
			return projected;
		});
	});
	if (options.receipt) {
		const readback = await plugin.app.vault.read(file);
		if (
			committedContent === undefined ||
			readback !== committedContent ||
			file.path !== receiptPath ||
			file.stat.ctime !== receiptCtime ||
			plugin.app.vault.getFileByPath(receiptPath) !== file ||
			!context ||
			pullContractInput(plugin, 'key', 'status') !== receiptContract
		)
			receiptReason ??= 'commit-unverifiable';
		if (receiptReason || !context || receiptContract === undefined || committedContent === undefined)
			options.receipt({ kind: 'unavailable', reason: receiptReason ?? 'commit-unverifiable' });
		else
			options.receipt({
				kind: 'verified',
				file,
				path: receiptPath,
				fileCtime: receiptCtime,
				issueKey: issue.key,
				context,
				contractInput: receiptContract,
				updated: issue.fields.updated,
				committedContent,
			});
	}
	const complete = async (): Promise<void> => {
		if (options.notifyCompletion === false) return;
		await notifyRegularSyncCompletion(plugin, file, evidence);
	};
	if (deferredCompletion) deferredCompletion.push(complete);
	else await complete();
	return committedContent;
}
function projectSyncedSections(
	plugin: JiraPlugin,
	content: string,
	issue: JiraIssue,
	apiVersion?: '2' | '3',
	strict = false,
	onMappingError?: () => void,
	snapshots?: Record<string, RelatedSnapshotV1>,
): string {
	const protectedProperties = new Set(
		Object.keys(getPropertyOwnership(plugin).state().properties).map((property) => property.slice(5)),
	);
	const sections = extractAllJiraSyncValuesFromContent(content);
	applyOwnedJiraData(plugin, sections, issue, kanbanMappings(plugin), apiVersion, strict, onMappingError, snapshots);
	const updates: Record<string, string> = {};
	for (const [key, value] of Object.entries(sections)) if (!protectedProperties.has(key)) updates[key] = value;
	return updateJiraSyncContent(content, updates);
}

/** Evaluate legacy converters on detached data, then exclude every reserved property from assignment. */
function applyOwnedJiraData(
	plugin: JiraPlugin,
	target: Record<string, unknown>,
	issue: JiraIssue,
	mappings: Record<string, FieldMapping>,
	apiVersion?: '2' | '3',
	strict = false,
	onMappingError?: () => void,
	snapshots?: Record<string, RelatedSnapshotV1>,
): void {
	const protectedProperties = new Set(
		Object.keys(getPropertyOwnership(plugin).state().properties).map((property) => property.slice(5)),
	);
	const projected = structuredClone(target);
	applyJiraDataToLocal(
		projected,
		issue,
		mappings,
		apiVersion,
		protectedProperties,
		strict,
		onMappingError,
		snapshots,
	);
	for (const key of Object.keys(target))
		if (!protectedProperties.has(key) && !Object.prototype.hasOwnProperty.call(projected, key)) delete target[key];
	for (const [key, value] of Object.entries(projected)) if (!protectedProperties.has(key)) target[key] = value;
}

export function applyJiraDataToLocal(
	localData: Record<string, any>,
	issue: JiraIssue,
	fieldMappings: Record<string, FieldMapping>,
	apiVersion?: '2' | '3',
	protectedProperties: ReadonlySet<string> = new Set(),
	strict = false,
	onMappingError?: () => void,
	snapshots?: Record<string, RelatedSnapshotV1>,
): void {
	// Process existing fields in local data
	for (const key of Object.keys(localData)) {
		if (protectedProperties.has(key)) continue;
		updateFieldFromJira(key, localData, issue, fieldMappings, apiVersion, strict, onMappingError, snapshots?.[key]);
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
	strict = false,
	onMappingError?: () => void,
	snapshot?: RelatedSnapshotV1,
): boolean {
	try {
		let value = issue.fields[key];

		// Apply custom mapping if available
		if (key in fieldMappings) {
			const mapping = fieldMappings[key];
			if (mapping.relatedState && mapping.relatedState.state !== 'legacy') {
				if (mapping.relatedState.state === 'unavailable') throw new RelatedMappingFailure('invalid-config');
				if (!snapshot) throw new RelatedMappingFailure('source-unavailable');
				const evaluation = createRelatedEvaluation(snapshot);
				let input: { issue: JiraIssue; data: Record<string, unknown> };
				try {
					input = copyMappingInput(
						{ issue, data: targetObject, related: snapshot },
						previewPolicy,
					) as typeof input;
				} catch {
					throw new RelatedMappingFailure('input-limit');
				}
				value = (mapping.fromJira as RelatedFromJira)(input.issue, apiVersion, input.data, evaluation.context);
				evaluation.assertComplete();
			} else value = mapping.fromJira(issue, apiVersion, targetObject);
		}

		// Only update if value exists
		if (value !== null && value !== undefined) {
			targetObject[key] = value;
			return true;
		}
	} catch (e) {
		onMappingError?.();
		if (strict) throw new JiraFieldMappingError(key, e);
		notifyMappingFailure();
	}
	return false;
}

function notifyMappingFailure(): void {
	console.error('Jira field conversion failed');
	new Notice(useTranslations('kanban').t('move-reasons.mapping-failed'));
}
