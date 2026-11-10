import { parse } from 'yaml';
import type { TFile } from 'obsidian';
import type JiraPlugin from '../main';
import type { BoardConfigV1, IssueRef, RequestContext, Scalar } from '../interfaces/kanban';
import { isRecord } from '../kanban/movePermissions';
import { captureRequestContext, resolveContextConnection, resolveKanbanConnection } from '../tools/kanbanConnection';
import { kanbanMappings, kanbanMappingSignature } from '../tools/mapObsidianJiraFields';

export interface KanbanSource {
	file: TFile;
	config: BoardConfigV1;
	groupingProperty: string;
	dataGeneration: number;
	originBasePath: string;
	originViewName: string;
	scopedIssueCount: number;
}
export interface KanbanOrigin {
	originBasePath: string;
	originViewName: string;
}
export interface KanbanEnvironment {
	/** Return current source membership/config; retain origin validation when a view closes. */
	resolveSource(ref: IssueRef, origin?: KanbanOrigin): KanbanSource | null;
}
export interface KanbanNoteCapture extends KanbanOrigin {
	file: TFile;
	context: RequestContext;
	issueKey: string;
	fileCtime: number;
	keyProperty: string;
	localProperty: string;
	jiraField: string;
	statusProperty: string;
	mappingSignature: string;
	statusMappingSignature: string;
}

export function noteProperty(property: string): string {
	if (
		!property.startsWith('note.') ||
		!property.slice(5) ||
		['__proto__', 'prototype', 'constructor'].includes(property.slice(5))
	)
		throw new Error('field-read-only');
	return property.slice(5);
}

export function canonicalStatus(value: unknown): { id: string; name: string } | null {
	return isRecord(value) &&
		typeof value.id === 'string' &&
		!!value.id &&
		typeof value.name === 'string' &&
		!!value.name
		? { id: value.id, name: value.name }
		: null;
}

/** Read persisted bytes, because metadata can lag a successful host write. */
export async function readKanbanFrontmatter(plugin: JiraPlugin, file: TFile): Promise<Record<string, unknown>> {
	const text = await plugin.app.vault.read(file);
	const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
	if (!match) throw new Error('frontmatter-unavailable');
	let parsed: unknown;
	try {
		parsed = parse(match[1]);
	} catch {
		throw new Error('frontmatter-unavailable');
	}
	if (!isRecord(parsed)) throw new Error('frontmatter-unavailable');
	return parsed;
}

export function validateKanbanIdentity(
	plugin: JiraPlugin,
	environment: KanbanEnvironment,
	capture: KanbanNoteCapture,
	frontmatter: Record<string, unknown>,
): KanbanSource {
	const { file, context } = capture;
	if (plugin.app.vault.getFileByPath(file.path) !== file || file.stat.ctime !== capture.fileCtime)
		throw new Error('note-missing-or-reused');
	resolveContextConnection(plugin.settings.connections, context);
	const source = environment.resolveSource(
		{ connectionId: context.connectionId, issueKey: capture.issueKey, filePath: file.path },
		capture,
	);
	if (
		!source ||
		source.file !== file ||
		source.scopedIssueCount !== 1 ||
		source.originBasePath !== capture.originBasePath ||
		source.originViewName !== capture.originViewName
	)
		throw new Error('source-membership-changed');
	if (
		noteProperty(source.config.fields.key) !== capture.keyProperty ||
		noteProperty(source.config.fields.status) !== capture.statusProperty ||
		frontmatter[capture.keyProperty] !== capture.issueKey
	)
		throw new Error('note-key-or-roles-changed');
	if (
		kanbanMappingSignature(
			plugin,
			[capture.localProperty, capture.statusProperty],
			context.apiVersion,
			capture.keyProperty,
		) !== capture.mappingSignature
	)
		throw new Error('mapping-changed');
	const result = resolveKanbanConnection(
		{
			filePath: file.path,
			issueKey: capture.issueKey,
			urls: [frontmatter.self, frontmatter.link, frontmatter.openLink],
		},
		plugin.settings.connections,
		source.config.connectionBindings,
	);
	if (
		result.kind !== 'resolved' ||
		result.issueRef.connectionId !== context.connectionId ||
		result.context.expectedAccount !== context.expectedAccount ||
		result.context.expectedBaseUrl !== context.expectedBaseUrl
	)
		throw new Error('note-connection-changed');
	return source;
}

export async function captureKanbanNote(
	plugin: JiraPlugin,
	environment: KanbanEnvironment,
	ref: IssueRef,
	property: string,
	origin?: KanbanOrigin,
): Promise<KanbanNoteCapture> {
	const source = environment.resolveSource(ref, origin);
	if (!source || source.file.path !== ref.filePath) throw new Error('not-a-board-member');
	const context = captureRequestContext(plugin.settings.connections, ref.connectionId);
	const localProperty = noteProperty(property),
		statusProperty = noteProperty(source.config.fields.status),
		keyProperty = noteProperty(source.config.fields.key);
	const mapping = kanbanMappings(plugin)[localProperty];
	if (!mapping) throw new Error('field-read-only');
	if ((localProperty === statusProperty) !== ((mapping.jiraFieldName ?? localProperty) === 'status'))
		throw new Error('field-read-only');
	const capture: KanbanNoteCapture = {
		file: source.file,
		context,
		issueKey: ref.issueKey,
		fileCtime: source.file.stat.ctime,
		keyProperty,
		localProperty,
		statusProperty,
		jiraField: mapping.jiraFieldName ?? localProperty,
		originBasePath: source.originBasePath,
		originViewName: source.originViewName,
		mappingSignature: kanbanMappingSignature(
			plugin,
			[localProperty, statusProperty],
			context.apiVersion,
			keyProperty,
		),
		statusMappingSignature: kanbanMappingSignature(plugin, [statusProperty], context.apiVersion, keyProperty),
	};
	const frontmatter = await readKanbanFrontmatter(plugin, source.file);
	validateKanbanIdentity(plugin, environment, capture, frontmatter);
	if (!(localProperty in frontmatter)) {
		const content = await plugin.app.vault.read(source.file);
		if (
			['line', 'section', 'inline-start'].some((kind) =>
				content.includes('`jira-sync-' + kind + '-' + localProperty + '`'),
			)
		)
			throw new Error('field-read-only');
	}
	return capture;
}

/** Recheck inside the atomic host callback; never select a file by key or touch body markers. */
export async function writeKanbanProperties(
	plugin: JiraPlugin,
	environment: KanbanEnvironment,
	capture: KanbanNoteCapture,
	values: Record<string, Scalar | null>,
): Promise<void> {
	const entries = Object.entries(values);
	if (
		!entries.length ||
		entries.some(
			([property, value]) =>
				![capture.localProperty, capture.statusProperty].includes(property) ||
				!(
					value === null ||
					typeof value === 'string' ||
					typeof value === 'boolean' ||
					(typeof value === 'number' && Number.isFinite(value))
				),
		)
	)
		throw new Error('invalid-write-properties');
	validateKanbanIdentity(plugin, environment, capture, await readKanbanFrontmatter(plugin, capture.file));
	await plugin.app.fileManager.processFrontMatter(capture.file, (frontmatter) => {
		validateKanbanIdentity(plugin, environment, capture, frontmatter);
		for (const [property, value] of entries) {
			if (value === null) delete frontmatter[property];
			else frontmatter[property] = value;
		}
	});
	await verifyKanbanProperties(plugin, environment, capture, values);
}

export async function verifyKanbanProperties(
	plugin: JiraPlugin,
	environment: KanbanEnvironment,
	capture: KanbanNoteCapture,
	values: Record<string, Scalar | null>,
): Promise<void> {
	const frontmatter = await readKanbanFrontmatter(plugin, capture.file);
	validateKanbanIdentity(plugin, environment, capture, frontmatter);
	if (
		Object.entries(values).some(([property, value]) =>
			value === null
				? frontmatter[property] !== undefined && frontmatter[property] !== null
				: frontmatter[property] !== value,
		)
	)
		throw new Error('persisted-value-mismatch');
}
