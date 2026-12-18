import type { TFile } from 'obsidian';
import type JiraPlugin from '../../main';
import type { RequestContext } from '../../interfaces/kanban';
import { captureRequestContext, resolveContextConnection } from '../../tools/kanbanConnection';
import { fetchIssue } from '../../api/issues';
import { findFileByIssueKey, materializeImportedIssue } from '../../file_operations/getIssue';
import { withIssueImport } from '../../file_operations/issueImportCoordinator';
import { JiraFieldMappingError, kanbanMappingSignature, kanbanMappings } from '../../tools/mapObsidianJiraFields';
import { rememberImportConnection } from './importPreferences';
import { creationSourceProblem, localCardPath } from './localCard';
import type { PullCommitReceipt } from '../../tools/mapObsidianJiraFields';
import { publishPullReceipt } from '../../sync/pullEvidence';
import { assertJiraIssueResponse } from '../../tools/jiraIssueIdentity';
import { assertPlainMappingRoles } from '../../tools/mappingContract';

export interface BoardIssueImportOptions {
	connectionId: string;
	key: string;
	name: string;
	folder: string;
	templatePath: string;
	sourceRevision: string;
	keyProperty?: string;
	statusProperty?: string;
	summaryProperty?: string;
	parentProperty?: string;
	current(): boolean;
	verifyOrigin?(): Promise<boolean>;
	visible?(file: TFile): Promise<boolean>;
	bind(file: TFile, key: string, context: RequestContext): Promise<boolean>;
}
export type BoardIssueImportResult =
	| { kind: 'confirmed' | 'existing'; file: TFile; visible?: boolean }
	| { kind: 'blocked'; reason: string; mappingField?: string }
	| { kind: 'note-created-unbound'; file: TFile; reason: string; mappingField?: string };

export async function importBoardIssue(
	plugin: JiraPlugin,
	input: BoardIssueImportOptions,
): Promise<BoardIssueImportResult> {
	const options = { ...input },
		key = options.key.trim().toUpperCase();
	let created: TFile | undefined;
	let artifact: { path: string; ctime: number; content: string } | undefined;
	try {
		if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw new Error('invalid-issue-identity');
		const problem = creationSourceProblem(options.sourceRevision, options.folder);
		if (problem) throw new Error(problem);
		if (options.name.trim()) localCardPath(options.sourceRevision, options.folder, options.name);
		const context = captureRequestContext(plugin.settings.connections, options.connectionId);
		const signature = () =>
			JSON.stringify([
				kanbanMappingSignature(plugin, Object.keys(kanbanMappings(plugin)), context.apiVersion),
				plugin.settings.fetchIssue,
				plugin.settings.localStageProperties,
			]);
		const initial = signature();
		const assertIntent = (): void => {
			assertPlainMappingRoles(plugin, ['key', options.keyProperty ?? 'key', options.statusProperty ?? 'status']);
			resolveContextConnection(plugin.settings.connections, context);
			if (!options.current()) throw new Error('creation-source-changed');
			if (signature() !== initial) throw new Error('mapping-changed');
		};
		const current = async (): Promise<void> => {
			assertIntent();
			if (options.verifyOrigin && !(await options.verifyOrigin())) throw new Error('creation-source-changed');
			assertIntent();
		};
		await current();
		await rememberImportConnection(plugin, context.connectionId);
		const result = await withIssueImport<BoardIssueImportResult>(plugin, context, key, async (lease) => {
			await current();
			const existing = await findFileByIssueKey(plugin, key, context, options.templatePath);
			if (existing) return { kind: 'existing', file: existing };
			const issue = await fetchIssue(plugin, key, context, ['*all'], assertIntent);
			if (issue.key !== key) throw new Error('canonical-status-unavailable');
			assertJiraIssueResponse(issue, context, key);
			await current();
			let receipt: PullCommitReceipt | undefined;
			created = await materializeImportedIssue(plugin, issue, context, lease, {
				...options,
				current,
				checkDispatch: assertIntent,
				created: (file, content) => {
					created = file;
					artifact = { path: file.path, ctime: file.stat.ctime, content };
				},
				receipt: (value) => {
					receipt = value;
				},
			});
			const file = created;
			const verifyCreated = async (): Promise<void> => {
				const captured = artifact!;
				const content = await plugin.app.vault.read(file);
				if (
					plugin.app.vault.getFileByPath(captured.path) !== file ||
					file.path !== captured.path ||
					file.stat.ctime !== captured.ctime
				)
					throw new Error('note-missing-or-reused');
				if (content !== captured.content) throw new Error('import-note-changed');
			};
			await current();
			await verifyCreated();
			await plugin.setFilePathForIssueKey(key, artifact!.path, context, file);
			await current();
			await verifyCreated();
			if (!(await options.bind(file, key, context)))
				return { kind: 'note-created-unbound', file, reason: 'creation-binding-unconfirmed' };
			try {
				await publishPullReceipt(plugin, receipt);
			} catch {
				/* Optional evidence cannot invalidate a confirmed import. */
			}
			return { kind: 'confirmed', file };
		});
		if (result.kind === 'confirmed' && options.visible) {
			try {
				return { ...result, visible: await options.visible(result.file) };
			} catch {
				return { ...result, visible: false };
			}
		}
		return result;
	} catch (error) {
		const reason = error instanceof Error ? error.message : 'creation-failed';
		const details = error instanceof JiraFieldMappingError ? { mappingField: error.field } : {};
		return created
			? { kind: 'note-created-unbound', file: created, reason, ...details }
			: { kind: 'blocked', reason, ...details };
	}
}
