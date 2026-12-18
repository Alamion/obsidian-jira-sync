import type JiraPlugin from '../main';
import { TFile, TFolder } from 'obsidian';
import type { RequestContext } from '../interfaces/kanban';
import { captureRequestContext, resolveContextConnection, resolveKanbanConnection } from './kanbanConnection';
import { readOutdatedKanbanEntries, readPendingKanbanEntries } from '../kanban/pendingSyncStore';
import { parseJiraIssueUrl } from './jiraIssueIdentity';
import { readCreationJournal } from '../kanban/creation/creationJournal';

export function currentIssueContext(plugin: JiraPlugin): RequestContext {
	const connection = plugin.getCurrentConnection();
	if (!connection?.connectionId) throw new Error('connection-unavailable');
	return captureRequestContext(plugin.settings.connections, connection.connectionId);
}

export function scopedIssueCacheKey(context: RequestContext, issueKey: string): string {
	return JSON.stringify([
		context.connectionId,
		context.expectedBaseUrl,
		context.expectedAccount,
		context.apiVersion,
		issueKey,
	]);
}

export function issueCachePath(entry: unknown): string | undefined {
	if (typeof entry === 'string') return entry;
	if (
		entry &&
		typeof entry === 'object' &&
		'path' in entry &&
		typeof entry.path === 'string' &&
		'ctime' in entry &&
		typeof entry.ctime === 'number' &&
		Number.isFinite(entry.ctime)
	)
		return entry.path;
	return undefined;
}

function hasScopedFileStamp(plugin: JiraPlugin, file: TFile, key: string, context: RequestContext): boolean {
	const scopes = fileStampScopes(plugin, file);
	return scopes.length === 1 && scopes[0] === scopedIssueCacheKey(context, key);
}

function fileStampScopes(plugin: JiraPlugin, file: TFile): string[] {
	return Object.entries(plugin.settings.issueKeyToFilePathCache).flatMap(([scope, entry]) => {
		if (!entry || typeof entry !== 'object' || entry.path !== file.path || entry.ctime !== file.stat.ctime)
			return [];
		return [scope];
	});
}

function hasCapturedRecoveryIdentity(plugin: JiraPlugin, file: TFile, key: string, context: RequestContext): boolean {
	for (const [read, raw] of [
		[readPendingKanbanEntries, plugin.settings.pendingKanbanSync],
		[readOutdatedKanbanEntries, plugin.settings.outdatedKanbanStatus],
	] as const) {
		try {
			if (
				read(raw).some(
					(entry) =>
						entry.connectionId === context.connectionId &&
						entry.expectedBaseUrl === context.expectedBaseUrl &&
						entry.expectedAccount === context.expectedAccount &&
						entry.issueKey === key &&
						entry.filePath === file.path &&
						entry.fileCtime === file.stat.ctime,
				)
			)
				return true;
		} catch {
			/* Opaque or invalid journals supply no identity evidence. */
		}
	}
	return false;
}

export function issueKeyInCacheScope(key: string, context: RequestContext): string | null {
	try {
		const parts: unknown = JSON.parse(key);
		if (
			Array.isArray(parts) &&
			parts.length === 5 &&
			typeof parts[4] === 'string' &&
			scopedIssueCacheKey(context, parts[4]) === key
		)
			return parts[4];
	} catch {
		/* Legacy key-only entries are hints, never a scoped identity. */
	}
	return null;
}

export function isLocalCard(plugin: JiraPlugin, file: TFile) {
	const stamp = plugin.settings.localCardOrigins?.[file.path];
	if (plugin.settings.pendingKanbanCreation) {
		try {
			if (
				readCreationJournal(plugin.settings.pendingKanbanCreation).some(
					(entry) =>
						entry.notePath === file.path &&
						(entry.noteCtime === undefined || entry.noteCtime === file.stat.ctime),
				)
			)
				return true;
		} catch {
			return true;
		}
	}
	return stamp === null || (stamp !== undefined && stamp === file.stat.ctime);
}

export function noteIssueResolution(plugin: JiraPlugin, file: TFile, frontmatter: Record<string, unknown>) {
	if (isLocalCard(plugin, file)) return { kind: 'blocked' as const, reason: 'note-scope-unproven' };
	const key = typeof frontmatter.key === 'string' ? frontmatter.key : '';
	const note = { filePath: file.path, issueKey: key, urls: noteProvenanceUrls(frontmatter) };
	const scopes = fileStampScopes(plugin, file);
	if (!scopes.length) return resolveKanbanConnection(note, plugin.settings.connections, []);
	const stamped = plugin.settings.connections.filter((connection) => {
		try {
			return hasScopedFileStamp(
				plugin,
				file,
				key,
				captureRequestContext(plugin.settings.connections, connection.connectionId),
			);
		} catch {
			return false;
		}
	});
	if (stamped.length > 1) return { kind: 'blocked' as const, reason: 'ambiguous-connection' };
	return stamped.length === 1
		? resolveKanbanConnection(note, stamped, [])
		: { kind: 'blocked' as const, reason: 'connection-changed' };
}

/** Automatic writes require durable ownership or canonical REST provenance, never sole-account inference. */
export function automaticNoteIssueResolution(plugin: JiraPlugin, file: TFile, frontmatter: Record<string, unknown>) {
	if (file.path === plugin.settings.global.templatePath)
		return { kind: 'blocked' as const, reason: 'note-scope-unproven' };
	if (!fileStampScopes(plugin, file).length && parseJiraIssueUrl(frontmatter.self)?.kind !== 'rest')
		return { kind: 'blocked' as const, reason: 'note-scope-unproven' };
	return noteIssueResolution(plugin, file, frontmatter);
}

function noteProvenanceUrls(frontmatter: Record<string, unknown>): unknown[] {
	// Canonical REST identity is independent of user-formatted display links.
	return frontmatter.self !== undefined && frontmatter.self !== null && frontmatter.self !== ''
		? [frontmatter.self]
		: [frontmatter.link, frontmatter.openLink];
}

export function assertIssueNoteScope(
	plugin: JiraPlugin,
	file: TFile,
	issueKey: string,
	context: RequestContext,
	frontmatter: Record<string, unknown>,
	explicit = false,
): void {
	resolveContextConnection(plugin.settings.connections, context);
	if (frontmatter.key !== issueKey) throw new Error('issue-note-key-mismatch');
	if (isLocalCard(plugin, file)) throw new Error('issue-note-scope-mismatch');
	const stamped = fileStampScopes(plugin, file);
	if (stamped.length && !hasScopedFileStamp(plugin, file, issueKey, context))
		throw new Error('issue-note-scope-mismatch');
	const urls = noteProvenanceUrls(frontmatter);
	const connections =
		hasScopedFileStamp(plugin, file, issueKey, context) ||
		(explicit &&
			(hasCapturedRecoveryIdentity(plugin, file, issueKey, context) ||
				urls.some((value) => value !== undefined && value !== null && value !== '')))
			? [resolveContextConnection(plugin.settings.connections, context)]
			: plugin.settings.connections;
	const resolution = resolveKanbanConnection(
		{
			filePath: file.path,
			issueKey,
			urls,
		},
		connections,
		[],
	);
	if (resolution.kind !== 'resolved' || resolution.issueRef.connectionId !== context.connectionId)
		throw new Error('issue-note-scope-mismatch');
}

/**
 * Build cache by scanning all markdown files in the issues folder
 * This is useful for initial cache population or cache rebuilding
 */
export async function buildCacheFromFilesystem(plugin: JiraPlugin): Promise<void> {
	const issuesFolder = plugin.app.vault.getAbstractFileByPath(plugin.settings.global.issuesFolder);

	if (!issuesFolder || !(issuesFolder instanceof TFolder)) {
		return;
	}

	const candidates = new Map<string, { key: string; context: RequestContext; paths: string[] }>();
	const scan = (folder: TFolder): void => {
		for (const child of folder.children) {
			if (child instanceof TFolder) scan(child);
			else if (child instanceof TFile && child.extension === 'md') {
				const fm = plugin.app.metadataCache.getFileCache(child)?.frontmatter;
				if (!fm) continue;
				const resolved = noteIssueResolution(plugin, child, fm);
				if (resolved.kind !== 'resolved') continue;
				const key = resolved.issueRef.issueKey,
					context = resolved.context;
				const id = scopedIssueCacheKey(context, key);
				const candidate = candidates.get(id) ?? { key, context, paths: [] };
				candidate.paths.push(child.path);
				candidates.set(id, candidate);
			}
		}
	};
	scan(issuesFolder);
	await plugin.clearCache();
	for (const candidate of candidates.values())
		if (candidate.paths.length === 1)
			await plugin.setFilePathForIssueKey(candidate.key, candidate.paths[0], candidate.context);
}

/**
 * Validate cache entries by checking if files still exist
 * Remove entries for files that no longer exist
 */
export async function validateCache(plugin: JiraPlugin): Promise<void> {
	const entriesToRemove: string[] = [];

	for (const [issueKey, filePath] of plugin.getAllIssueKeysMap().entries()) {
		const file = plugin.app.vault.getFileByPath(filePath);
		if (!file) {
			entriesToRemove.push(issueKey);
		}
	}

	// Remove invalid entries
	for (const issueKey of entriesToRemove) {
		await plugin.removeIssueKeyFromCache(issueKey);
	}
}
