import JiraPlugin from '../main';
import { JiraIssue } from '../interfaces';
import { ensureIssuesFolder } from '../tools/filesUtils';
import { sanitizeFileName } from '../tools/sanitizers';
import { regularSyncFile, updateJiraToLocal, notifyRegularSyncCompletion } from '../tools/mapObsidianJiraFields';
import { Notice, TFile, TFolder } from 'obsidian';
import { defaultTemplate } from '../default/defaultTemplate';
import type { RegularSyncEvidence } from '../interfaces/kanban';
import { getPropertyOwnership } from '../kanban/moves/propertyOwnership';
import type { RequestContext } from '../interfaces/kanban';
import { assertIssueNoteScope, currentIssueContext, noteIssueResolution, isLocalCard } from '../tools/cacheUtils';
import { resolveContextConnection } from '../tools/kanbanConnection';
import { assertJiraIssueResponse } from '../tools/jiraIssueIdentity';
import { parseDocument } from 'yaml';
import { withIssueImport, assertImportLease, type IssueImportLease } from './issueImportCoordinator';
import { projectJiraNote, prepareRelatedNote, projectBoardNote } from '../tools/mapObsidianJiraFields';
import { kanbanMappings } from '../tools/mappingContract';
import { localCardContent, localCardPath } from '../kanban/creation/localCard';
import { ensureVaultFolder, isVaultConfigPath } from '../tools/filesUtils';
import { canonicalStatus, parseKanbanFrontmatter } from './kanbanMove';
import type { PullCommitReceipt } from '../tools/mapObsidianJiraFields';
import { publishPullReceipt, pullContractInput } from '../sync/pullEvidence';
import { isCompletePullResponse } from '../api/issues';
import { noteActionPath } from './kanbanNoteActions';
import { validateCreationSettingsV2 } from '../kanban/config/boardCodec';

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
	const completion: Array<() => Promise<void>> = [];
	await withIssueImport(plugin, context, issue.key, () =>
		writeOrdinaryIssueNote(plugin, issue, filePath, evidence, context, notify, completion),
	);
	// Completion observers acquire the same issue gate for diagnostic reconciliation.
	for (const complete of completion) await complete();
}

async function writeOrdinaryIssueNote(
	plugin: JiraPlugin,
	issue: JiraIssue,
	filePath: string | undefined,
	evidence: RegularSyncEvidence | undefined,
	context: RequestContext,
	notify: boolean,
	completion: Array<() => Promise<void>>,
): Promise<void> {
	resolveContextConnection(plugin.settings.connections, context);
	assertJiraIssueResponse(issue, context);
	getPropertyOwnership(plugin).state();
	await ensureIssuesFolder(plugin);

	let targetFile: TFile | null;
	let targetPath: string = '';
	let receipt: PullCommitReceipt | undefined;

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
					capturedFile.path !== targetPath ||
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
			completion,
			{
				receipt: (value) => {
					receipt = value;
				},
			},
		);
		await plugin.app.workspace.openLinkText(targetFile.path, '');
		await plugin.setFilePathForIssueKey(issue.key, targetFile.path, context);
	} else {
		resolveContextConnection(plugin.settings.connections, context);
		const hasRelated = Object.values(kanbanMappings(plugin)).some(
			(row) => row.relatedState && row.relatedState.state !== 'legacy',
		);
		let newFile: TFile;
		if (hasRelated) {
			const template = await readOrdinaryTemplate(plugin);
			const folder = plugin.settings.global.issuesFolder;
			const filename = plugin.settings.fetchIssue.filenameTemplate;
			const current = () => {
				template.check();
				if (
					plugin.settings.global.issuesFolder !== folder ||
					plugin.settings.fetchIssue.filenameTemplate !== filename ||
					plugin.app.vault.getFileByPath(targetPath)
				)
					throw new Error('issue-note-unavailable');
			};
			const prepared = await prepareRelatedNote(plugin, template.content, issue, context, current);
			if (prepared) {
				await template.checkBytes();
				prepared.check();
				const signature = pullContractInput(plugin, 'key', 'status');
				newFile = await getPropertyOwnership(plugin).withSyncWrite(
					Object.keys(kanbanMappings(plugin)).map((field) => `note.${field}`),
					async () => {
						await template.checkBytes();
						prepared.check();
						return plugin.app.vault.create(targetPath, prepared.content);
					},
				);
				const readback = await plugin.app.vault.read(newFile);
				if (readback !== prepared.content || plugin.app.vault.getFileByPath(targetPath) !== newFile)
					throw new Error('import-note-changed');
				resolveContextConnection(plugin.settings.connections, context);
				receipt =
					readback === prepared.content &&
					isCompletePullResponse(plugin, prepared.main, context) &&
					signature === pullContractInput(plugin, 'key', 'status')
						? {
								kind: 'verified',
								file: newFile,
								path: newFile.path,
								fileCtime: newFile.stat.ctime,
								issueKey: issue.key,
								context,
								contractInput: signature,
								updated: prepared.main.fields.updated,
								committedContent: readback,
							}
						: { kind: 'unavailable', reason: 'commit-unverifiable' };
				const created = newFile;
				completion.push(() => notifyRegularSyncCompletion(plugin, created, evidence));
			} else {
				newFile = await createNewIssueFile(plugin, targetPath);
				await updateJiraToLocal(plugin, newFile, issue, evidence, undefined, context, 'ordinary', completion, {
					receipt: (value) => {
						receipt = value;
					},
				});
			}
		} else {
			newFile = await createNewIssueFile(plugin, targetPath);
			await updateJiraToLocal(plugin, newFile, issue, evidence, undefined, context, 'ordinary', completion, {
				receipt: (value) => {
					receipt = value;
				},
			});
		}
		await plugin.app.workspace.openLinkText(newFile.path, '');
		await plugin.setFilePathForIssueKey(issue.key, newFile.path, context);
	}
	try {
		await publishPullReceipt(plugin, receipt);
	} catch {
		/* Optional evidence never changes manual command success. */
	}
	if (notify) new Notice(`Issue ${issue.key} imported successfully`);
}

async function readOrdinaryTemplate(plugin: JiraPlugin) {
	const selected = plugin.settings.global.templatePath;
	const path = selected?.trim() ? (selected.endsWith('.md') ? selected : selected + '.md') : '';
	const file = path ? plugin.app.vault.getFileByPath(path) : null;
	const ctime = file?.stat.ctime;
	const bytes = file ? await plugin.app.vault.read(file) : '';
	if (path && !file) new Notice(`Template file not found: ${path}, using default template`);
	const check = () => {
		if (
			plugin.settings.global.templatePath !== selected ||
			(path && plugin.app.vault.getFileByPath(path) !== file) ||
			file?.stat.ctime !== ctime
		)
			throw new Error('creation-template-changed');
	};
	return {
		content: bytes || defaultTemplate,
		check,
		async checkBytes() {
			check();
			if (file && (await plugin.app.vault.read(file)) !== bytes) throw new Error('creation-template-changed');
			check();
		},
	};
}

async function createNewIssueFile(plugin: JiraPlugin, filePath: string): Promise<TFile> {
	const template = await readOrdinaryTemplate(plugin);

	getPropertyOwnership(plugin).state();
	await plugin.app.vault.create(filePath, template.content);

	const newFile = plugin.app.vault.getFileByPath(filePath);
	if (!newFile) {
		throw new Error('Could not create file');
	}
	return newFile;
}

export async function findFileByIssueKey(
	plugin: JiraPlugin,
	issueKey: string,
	context: RequestContext,
	templatePath?: string,
): Promise<TFile | null> {
	const candidates = new Map<string, TFile>();
	const inspect = async (file: TFile): Promise<void> => {
		if (
			file.path === templatePath ||
			file.path === plugin.settings.global.templatePath ||
			isLocalCard(plugin, file)
		)
			return;
		let fm: Record<string, unknown>;
		try {
			fm = parseKanbanFrontmatter(await plugin.app.vault.read(file), true);
		} catch {
			if (plugin.app.metadataCache.getFileCache(file)?.frontmatter?.key === issueKey)
				throw new Error('issue-note-scope-ambiguous');
			return;
		}
		if (fm?.key !== issueKey) return;
		const resolution = noteIssueResolution(plugin, file, fm);
		if (resolution.kind !== 'resolved') throw new Error('issue-note-scope-ambiguous');
		if (resolution.issueRef.connectionId === context.connectionId) candidates.set(file.path, file);
	};
	const cached = plugin.getFilePathForIssueKey(issueKey, context);
	const cachedFile = cached ? plugin.app.vault.getFileByPath(cached) : null;
	if (cachedFile) await inspect(cachedFile);
	for (const file of plugin.app.vault.getMarkdownFiles()) if (file !== cachedFile) await inspect(file);
	if (candidates.size > 1) throw new Error('issue-note-scope-ambiguous');
	return candidates.values().next().value ?? null;
}

export async function materializeImportedIssue(
	plugin: JiraPlugin,
	issue: JiraIssue,
	context: RequestContext,
	lease: IssueImportLease,
	options: {
		name: string;
		folder: string;
		templatePath: string;
		sourceRevision?: string;
		folderTarget?: TFolder;
		keyProperty?: string;
		statusProperty?: string;
		summaryProperty?: string;
		parentProperty?: string;
		current(): Promise<void>;
		checkDispatch?(): void;
		observe?(error: unknown): void;
		created?(file: TFile, content: string): void;
		receipt?(value: PullCommitReceipt): void;
	},
): Promise<TFile> {
	assertImportLease(plugin, context, issue.key, lease);
	await options.current();
	const checkFolder = (): void => {
		if (isVaultConfigPath(plugin.app.vault, options.folder)) throw new Error('creation-source-changed');
		if (!options.folderTarget) return;
		validateCreationSettingsV2({ folder: options.folder });
		const actual =
			options.folder === '' ? plugin.app.vault.getRoot() : plugin.app.vault.getAbstractFileByPath(options.folder);
		if (
			options.sourceRevision !== undefined ||
			!(options.folderTarget instanceof TFolder) ||
			actual !== options.folderTarget
		)
			throw new Error('creation-source-changed');
	};
	checkFolder();
	let template = options.folderTarget ? defaultTemplate : '',
		templateFile: TFile | null = null,
		templateCtime: number | undefined;
	if (options.templatePath) {
		templateFile = plugin.app.vault.getFileByPath(options.templatePath);
		if (!templateFile || templateFile.extension !== 'md') throw new Error('creation-template-missing');
		templateCtime = templateFile.stat.ctime;
		template = await plugin.app.vault.read(templateFile);
		if (plugin.app.vault.getFileByPath(options.templatePath) !== templateFile)
			throw new Error('creation-source-changed');
	}
	const keyProperty = options.keyProperty ?? 'key',
		statusProperty = options.statusProperty ?? 'status';
	const clean = localCardContent(
		template,
		issue.fields.summary || issue.key,
		['note.' + keyProperty, 'note.' + statusProperty],
		undefined,
		undefined,
		{},
		options.folderTarget ? 'folder' : 'projection',
	);
	const match = /^---\n([\s\S]*?)\n---\n/.exec(clean)!;
	const document = parseDocument(match[1]);
	document.set('key', issue.key);
	document.set(keyProperty, issue.key);
	document.set(statusProperty, null);
	document.set(
		'self',
		`${context.expectedBaseUrl}/rest/api/${context.apiVersion}/issue/${encodeURIComponent(issue.key)}`,
	);
	const ownership = getPropertyOwnership(plugin);
	const receiptContract = pullContractInput(plugin, keyProperty, statusProperty);
	ownership.assertJiraWrite(['note.key', 'note.' + keyProperty, 'note.' + statusProperty]);
	for (const property of Object.keys(ownership.state().properties)) document.delete(property.slice(5));
	const content = `---\n${document.toString()}---\n${clean.slice(match[0].length)}`;
	const prepared = !options.folderTarget
		? await projectBoardNote(plugin, clean, issue, context, {
				keyProperty,
				statusProperty,
				summaryProperty: options.summaryProperty,
				parentProperty: options.parentProperty,
				current: () => {
					checkFolder();
					options.checkDispatch?.();
					assertImportLease(plugin, context, issue.key, lease);
				},
			})
		: await prepareRelatedNote(
				plugin,
				content,
				issue,
				context,
				() => {
					checkFolder();
					options.checkDispatch?.();
					assertImportLease(plugin, context, issue.key, lease);
				},
				options.observe,
			);
	if (prepared) issue = prepared.main;
	if (!options.folderTarget && !canonicalStatus(issue.fields.status)) throw new Error('canonical-status-unavailable');
	const projected = prepared ?? projectJiraNote(plugin, content, issue, context.apiVersion);
	if (
		projected.frontmatter.key !== issue.key ||
		projected.frontmatter[keyProperty] !== issue.key ||
		projected.frontmatter[statusProperty] == null
	)
		throw new Error('mapping-unavailable');
	const name =
		options.name.trim() ||
		generateFilenameFromTemplate(plugin.settings.fetchIssue.filenameTemplate || '{summary} ({key})', issue);
	const path = options.folderTarget
		? noteActionPath((options.folder ? options.folder + '/' : '') + 'card.md', name)
		: localCardPath(options.sourceRevision ?? '', options.folder, name);
	checkFolder();
	if (!options.folderTarget) await ensureVaultFolder(plugin.app.vault, options.folder);
	await options.current();
	assertImportLease(plugin, context, issue.key, lease);
	if (await findFileByIssueKey(plugin, issue.key, context, options.templatePath))
		throw new Error('issue-note-already-exists');
	if (plugin.app.vault.getAbstractFileByPath(path)) throw new Error('creation-path-exists');
	const properties = Object.keys(projected.frontmatter).map((key) => 'note.' + key);
	return getPropertyOwnership(plugin).withSyncWrite(properties, async () => {
		await options.current();
		if (
			templateFile &&
			(plugin.app.vault.getFileByPath(options.templatePath) !== templateFile ||
				templateFile.stat.ctime !== templateCtime ||
				(await plugin.app.vault.read(templateFile)) !== template)
		)
			throw new Error('creation-source-changed');
		await options.current();
		assertImportLease(plugin, context, issue.key, lease);
		checkFolder();
		prepared?.check();
		if (plugin.app.vault.getAbstractFileByPath(path)) throw new Error('creation-path-exists');
		const file = await plugin.app.vault.create(path, projected.content);
		const createdCtime = file.stat.ctime;
		options.created?.(file, projected.content);
		const readback = await plugin.app.vault.read(file);
		if (plugin.app.vault.getFileByPath(path) !== file || file.path !== path || file.stat.ctime !== createdCtime)
			throw new Error('note-missing-or-reused');
		if (readback !== projected.content) throw new Error('import-note-changed');
		if (options.receipt) {
			if (
				readback === projected.content &&
				keyProperty === 'key' &&
				statusProperty === 'status' &&
				isCompletePullResponse(plugin, issue, context) &&
				pullContractInput(plugin, keyProperty, statusProperty) === receiptContract
			)
				options.receipt({
					kind: 'verified',
					file,
					path,
					fileCtime: file.stat.ctime,
					issueKey: issue.key,
					context,
					contractInput: receiptContract,
					updated: issue.fields.updated,
					committedContent: projected.content,
				});
			else options.receipt({ kind: 'unavailable', reason: 'commit-unverifiable' });
		}
		return file;
	});
}
