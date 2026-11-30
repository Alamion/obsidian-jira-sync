import JiraPlugin from '../main';
import { JiraIssue } from '../interfaces';
import { ensureIssuesFolder } from '../tools/filesUtils';
import { sanitizeFileName } from '../tools/sanitizers';
import { regularSyncFile, updateJiraToLocal } from '../tools/mapObsidianJiraFields';
import { Notice, TFile, TFolder } from 'obsidian';
import { defaultTemplate } from '../default/defaultTemplate';
import { debugLog } from '../tools/debugLogging';
import type { RegularSyncEvidence } from '../interfaces/kanban';
import { getPropertyOwnership } from '../kanban/moves/propertyOwnership';
import type { RequestContext } from '../interfaces/kanban';
import { assertIssueNoteScope, currentIssueContext, noteIssueResolution } from '../tools/cacheUtils';
import { resolveContextConnection, resolveKanbanConnection } from '../tools/kanbanConnection';
import { parseDocument } from 'yaml';

export function generateFilenameFromTemplate(
	template: string,
	issue: { key: string; fields?: { summary?: string } },
): string {
	let filename = template;
	const summary = issue.fields?.summary || '';
	const sanitizedSummary = sanitizeFileName(summary);
	filename = filename.replace(/\{summary\}/g, sanitizedSummary);
	const key = issue.key || '';
	filename = filename.replace(/\{key\}/g, key);
	filename = sanitizeFileName(filename);
	if (!filename || filename.trim() === '') {
		if (key) {
			filename = key;
		} else if (sanitizedSummary) {
			filename = sanitizedSummary;
		} else {
			filename = 'jira-issue';
		}
	}
	return filename.trim();
}

export async function renameExistingIssueFiles(plugin: JiraPlugin): Promise<{ renamed: number; errors: string[] }> {
	const context = currentIssueContext(plugin);
	const cacheMap = plugin.getAllIssueKeysMap(context);
	const template = plugin.settings.fetchIssue.filenameTemplate || '{summary} ({key})';
	const issuesFolder = plugin.settings.global.issuesFolder;
	let renamed = 0;
	const errors: string[] = [];

	for (const [issueKey, currentPath] of cacheMap.entries()) {
		try {
			const file = plugin.app.vault.getFileByPath(currentPath);
			if (!file) {
				errors.push(`${issueKey}: file not found at ${currentPath}`);
				continue;
			}

			let summary = '';
			const metadata = plugin.app.metadataCache.getFileCache(file);
			const cachedSummary = metadata?.frontmatter?.summary;
			assertIssueNoteScope(plugin, file, issueKey, context, metadata?.frontmatter ?? {});
			if (cachedSummary && typeof cachedSummary === 'string') {
				summary = cachedSummary;
			}

			const newFilename = generateFilenameFromTemplate(template, { key: issueKey, fields: { summary } });
			const newPath = `${issuesFolder}/${newFilename}.md`;

			if (newPath === currentPath) continue;

			const existingFile = plugin.app.vault.getFileByPath(newPath);
			if (existingFile) {
				errors.push(`${issueKey}: target path already exists: ${newPath}`);
				continue;
			}

			await plugin.app.vault.rename(file, newPath);
			await plugin.setFilePathForIssueKey(issueKey, newPath, context);
			renamed++;
		} catch (error) {
			errors.push(`${issueKey}: ${(error as Error).message}`);
		}
	}

	return { renamed, errors };
}

export async function createOrUpdateIssueNote(
	plugin: JiraPlugin,
	issue: JiraIssue,
	filePath?: string,
	evidence?: RegularSyncEvidence,
	context: RequestContext = currentIssueContext(plugin),
	notify = true,
): Promise<void> {
	resolveContextConnection(plugin.settings.connections, context);
	if (issue.self) {
		const responseScope = resolveKanbanConnection(
			{ filePath: filePath || issue.key, issueKey: issue.key, urls: [issue.self] },
			[resolveContextConnection(plugin.settings.connections, context)],
			[],
		);
		if (responseScope.kind !== 'resolved') throw new Error('issue-response-scope-mismatch');
	}
	getPropertyOwnership(plugin).state();
	await ensureIssuesFolder(plugin);

	let targetFile: TFile | null;
	let targetPath: string = '';

	if (filePath) {
		targetPath = filePath;
		targetFile = plugin.app.vault.getFileByPath(filePath);
		if (!targetFile) throw new Error('issue-note-unavailable');
		if (evidence && (regularSyncFile(evidence) !== targetFile || evidence.fileCtime !== targetFile.stat.ctime))
			throw new Error('issue-note-unavailable');
		assertIssueNoteScope(
			plugin,
			targetFile,
			issue.key,
			context,
			plugin.app.metadataCache.getFileCache(targetFile)?.frontmatter ?? {},
			true,
		);
	} else {
		targetFile = await findFileByIssueKey(plugin, issue.key, context);
		if (targetFile) targetPath = targetFile.path;

		if (!targetFile) {
			const template = plugin.settings.fetchIssue.filenameTemplate || '{summary} ({key})';
			const filename = generateFilenameFromTemplate(template, issue);
			targetPath = `${plugin.settings.global.issuesFolder}/${filename}.md`;
			debugLog(`Issue ${issue.key} not found in cache or filesystem, creating new file: ${targetPath}`);
		}
	}

	if (targetFile) {
		const capturedFile = targetFile,
			ctime = targetFile.stat.ctime;
		await updateJiraToLocal(
			plugin,
			targetFile,
			issue,
			evidence,
			(content) => {
				if (
					plugin.app.vault.getFileByPath(capturedFile.path) !== capturedFile ||
					capturedFile.stat.ctime !== ctime
				)
					throw new Error('issue-note-unavailable');
				const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
				if (!match) throw new Error('frontmatter-unavailable');
				const document = parseDocument(match[1]);
				if (document.errors.length) throw new Error('frontmatter-unavailable');
				assertIssueNoteScope(plugin, capturedFile, issue.key, context, document.toJS(), !!filePath);
			},
			context,
			'ordinary',
		);
		await plugin.app.workspace.openLinkText(targetFile.path, '');
		await plugin.setFilePathForIssueKey(issue.key, targetFile.path, context);
	} else {
		resolveContextConnection(plugin.settings.connections, context);
		const newFile = await createNewIssueFile(plugin, targetPath);
		await updateJiraToLocal(plugin, newFile, issue, evidence, undefined, context);
		await plugin.app.workspace.openLinkText(newFile.path, '');
		await plugin.setFilePathForIssueKey(issue.key, newFile.path, context);
	}
	if (notify) new Notice(`Issue ${issue.key} imported successfully`);
}

async function createNewIssueFile(plugin: JiraPlugin, filePath: string): Promise<TFile> {
	let initialContent = '';

	let templatePath = plugin.settings.global.templatePath;
	if (templatePath && !templatePath.endsWith('.md')) {
		templatePath += '.md';
	}
	if (templatePath && templatePath.trim() !== '') {
		const templateFile = plugin.app.vault.getFileByPath(templatePath);
		if (templateFile) {
			initialContent = await plugin.app.vault.read(templateFile);
		} else {
			new Notice(`Template file not found: ${templatePath}, using default template`);
		}
	}
	if (initialContent === '') initialContent = defaultTemplate;

	getPropertyOwnership(plugin).state();
	await plugin.app.vault.create(filePath, initialContent);

	const newFile = plugin.app.vault.getFileByPath(filePath);
	if (!newFile) {
		throw new Error('Could not create file');
	}
	return newFile;
}

async function findFileByIssueKey(
	plugin: JiraPlugin,
	issueKey: string,
	context: RequestContext,
): Promise<TFile | null> {
	const candidates = new Map<string, TFile>();
	const inspect = (file: TFile): void => {
		const fm = plugin.app.metadataCache.getFileCache(file)?.frontmatter;
		if (fm?.key !== issueKey) return;
		const resolution = noteIssueResolution(plugin, file, fm);
		if (resolution.kind !== 'resolved') throw new Error('issue-note-scope-ambiguous');
		if (resolution.issueRef.connectionId === context.connectionId) candidates.set(file.path, file);
	};
	const cached = plugin.getFilePathForIssueKey(issueKey, context);
	const cachedFile = cached ? plugin.app.vault.getFileByPath(cached) : null;
	if (cachedFile) inspect(cachedFile);
	const issuesFolder = plugin.app.vault.getAbstractFileByPath(plugin.settings.global.issuesFolder);
	if (issuesFolder instanceof TFolder) {
		const scan = (folder: TFolder): void => {
			for (const child of folder.children) {
				if (child instanceof TFile && child.extension === 'md') inspect(child);
				else if (child instanceof TFolder) scan(child);
			}
		};
		scan(issuesFolder);
	}
	if (candidates.size > 1) throw new Error('issue-note-scope-ambiguous');
	return candidates.values().next().value ?? null;
}
