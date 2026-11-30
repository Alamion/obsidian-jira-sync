import { parseDocument } from 'yaml';
import { Notice, Platform } from 'obsidian';
import type { App, TFile } from 'obsidian';
import type { BoardConfigV2, KanbanDefaultsV1, RequestContext } from '../../interfaces/kanban';
import type { KanbanRuntime, SavedBoardOriginV2 } from '../kanbanRuntime';
import type { BoardDraftSaveResultV2 } from '../config/boardDraft';
import { createBoardDraft } from '../config/boardDraft';
import { verifySavedBoardOrigin } from '../config/savedOrigin';
import { CreationSettingsDraftV2 } from '../config/creationSettings';
import { captureRequestContext, resolveContextConnection } from '../../tools/kanbanConnection';
import { createMetadataClient } from './createMetadata';
import { JiraCardModal, type JiraCardScope } from './JiraCardModal';
import { localCardContent, localCardPath } from './localCard';
import { JiraCreateService, type JiraCreateIntent } from './createService';
import { ensureVaultFolder } from '../../tools/filesUtils';
import { baseRequest, postScopedIssueCreation } from '../../api/base';
import { canonicalUser } from '../movePermissions';
import { isRecord, scalarId } from '../boardConfig';
import { canRequestScopedMutation } from '../../api/nodeMutationTransport';
import { fetchIssueFields } from '../../api/issues';
import { readKanbanFrontmatter } from '../../file_operations/kanbanMove';
import { createConnectionId } from '../../tools/migrateSettings';
import { resolveBoardSettings } from '../config/resolveSettings';
import { getPropertyOwnership } from '../moves/propertyOwnership';
import { kanbanMappings, kanbanMappingSignature, mapSingleJiraToLocal } from '../../tools/mapObsidianJiraFields';
import type { JiraIssue } from '../../interfaces';
import { moveReason, moveReasonCode } from '../moveMessages';

export interface BoardJiraCreationContext {
	app: App;
	runtime: KanbanRuntime;
	config: BoardConfigV2;
	defaults: KanbanDefaultsV1;
	origin: SavedBoardOriginV2;
	property: string;
	columnId: string;
	current(): boolean;
	save(draft: BoardConfigV2): Promise<BoardDraftSaveResultV2>;
}

/** New-issue authority is the reviewed create scope, never a borrowed existing-card/source pin. */
export function boardJiraCreation(context: BoardJiraCreationContext): JiraCardModal {
	const { app, runtime, config, origin, property, columnId } = context,
		plugin = runtime.plugin;
	const contexts = new Map<string, RequestContext>();
	const creationDraft = new CreationSettingsDraftV2(
		config,
		'view',
		context.defaults,
		plugin.settings.global.issuesFolder,
		plugin.settings.global.templatePath,
	);
	const settings = creationDraft.effective();
	const files = new Map<string, TFile>();
	const renderTemplate = async (title: string, description = ''): Promise<string> => {
		let template = '';
		if (settings.templatePath) {
			const file = app.vault.getFileByPath(settings.templatePath);
			if (!file || file.extension !== 'md') throw new Error('creation-template-missing');
			template = await app.vault.read(file);
			if (app.vault.getFileByPath(settings.templatePath) !== file) throw new Error('creation-source-changed');
		}
		return localCardContent(
			template,
			title,
			[config.jira.fields.key, config.jira.fields.parent, config.jira.fields.status],
			resolveBoardSettings(config, context.defaults).presentation.cardLayout.titleProperty,
			undefined,
			{ description },
		);
	};
	const signature = (version: '2' | '3'): string =>
		kanbanMappingSignature(
			plugin,
			[config.jira.fields.key, config.jira.fields.status, config.jira.fields.summary, 'note.description'].map(
				(property) => property.slice(5),
			),
			version,
		);
	const signatures = new Map<string, string>();
	const initialStatuses = new Map<string, string | undefined>();
	const scopeKey = (scope: JiraCardScope): string => JSON.stringify(scope);
	const requestContext = (id: string): RequestContext => {
		if (!context.current()) throw new Error('creation-source-changed');
		const captured = contexts.get(id);
		if (!captured) throw new Error('connection-changed');
		resolveContextConnection(plugin.settings.connections, captured);
		if (signature(captured.apiVersion) !== signatures.get(id)) throw new Error('mapping-changed');
		return captured;
	};
	const policy = (scope: JiraCardScope) =>
		config.jira.creationInitialStatuses?.find(
			(item) =>
				item.connectionId === scope.connectionId &&
				item.projectId === scope.projectId &&
				item.issueTypeId === scope.issueTypeId,
		);
	const allowed = (scope: JiraCardScope): boolean => {
		const column = config.columnsByProperty[property]?.find((item) => item.id === columnId);
		return (
			config.mode === 'jira' &&
			property === config.jira.fields.status &&
			!!column &&
			contexts.has(scope.connectionId)
		);
	};
	const service = new JiraCreateService({
		current: async (intent) => {
			try {
				resolveContextConnection(plugin.settings.connections, intent.context);
				requestContext(intent.context.connectionId);
				runtime.creations.assertWritable();
				const scope = {
					connectionId: intent.context.connectionId,
					projectId: intent.record.projectId,
					issueTypeId: intent.record.issueTypeId,
				};
				if (!canRequestScopedMutation() || !allowed(scope)) return false;
				getPropertyOwnership(plugin).assertJiraWrite([
					config.jira.fields.key,
					config.jira.fields.status,
					config.jira.fields.summary,
				]);
				return (await verifySavedBoardOrigin(app, origin)) && context.current();
			} catch {
				return false;
			}
		},
		fields: (intent) =>
			createMetadataClient(plugin, intent.context, true).fields(
				intent.record.projectId,
				intent.record.issueTypeId,
			),
		begin: (record) => runtime.creations.begin(record),
		advance: (id, change) => runtime.creations.advance(id, change),
		finish: (id) => runtime.creations.finish(id),
		post: (payload, captured) => postScopedIssueCreation(plugin, payload, captured),
		read: (key, captured) =>
			fetchIssueFields(plugin, key, ['project', 'issuetype', 'status', 'summary', 'description'], captured),
		materialize: async (intent, issue) => {
			requestContext(intent.context.connectionId);
			if (!context.current() || !(await verifySavedBoardOrigin(app, origin)))
				throw new Error('creation-source-changed');
			const path = intent.record.notePath;
			if (intent.record.noteCtime !== undefined) {
				const existing = app.vault.getFileByPath(path);
				if (!existing || existing.stat.ctime !== intent.record.noteCtime)
					throw new Error('note-missing-or-reused');
				const frontmatter = await readKanbanFrontmatter(plugin, existing);
				if (
					frontmatter[config.jira.fields.key.slice(5)] !== issue.key ||
					frontmatter.link !== intent.context.expectedBaseUrl + '/browse/' + encodeURIComponent(issue.key)
				)
					throw new Error('note-key-or-roles-changed');
				files.set(intent.record.operationId, existing);
				return { path, ctime: existing.stat.ctime };
			}
			if (app.vault.getAbstractFileByPath(path)) throw new Error('creation-path-exists');
			const description =
				issue.fields.description === undefined || issue.fields.description === null
					? ''
					: mapSingleJiraToLocal(
							'description',
							'description',
							issue as JiraIssue,
							kanbanMappings(plugin),
							intent.context.apiVersion,
							{},
						);
			const text = await renderTemplate(
				typeof issue.fields.summary === 'string' ? issue.fields.summary : issue.key,
				typeof description === 'string' ? description : String(description ?? ''),
			);
			const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
			if (!match) throw new Error('note-copy-unsupported');
			const document = parseDocument(match[1]);
			const keyName = config.jira.fields.key.slice(5),
				statusName = config.jira.fields.status.slice(5);
			document.set(keyName, issue.key);
			document.set(
				config.jira.fields.summary.slice(5),
				typeof issue.fields.summary === 'string' ? issue.fields.summary : issue.key,
			);
			if (document.has('description')) document.set('description', description);
			const status = mapSingleJiraToLocal(
				statusName,
				'status',
				issue as JiraIssue,
				kanbanMappings(plugin),
				intent.context.apiVersion,
				{},
			);
			if (
				status === null ||
				!config.columnsByProperty[property]?.some((column) =>
					column.representedValues.some((value) => scalarId(value) === scalarId(status)),
				)
			)
				throw new Error('creation-binding-unconfirmed');
			document.set(statusName, status);
			document.set('link', intent.context.expectedBaseUrl + '/browse/' + encodeURIComponent(issue.key));
			// Creation never imports a template's reserved local-stage assignments.
			const registry = getPropertyOwnership(plugin).state();
			for (const reserved of Object.keys(registry.properties)) document.delete(reserved.slice(5));
			const content = `---\n${document.toString()}---\n` + text.slice(match[0].length);
			const properties = Object.keys(document.toJS() ?? {}).map((key) => 'note.' + key);
			const file = await getPropertyOwnership(plugin).withSyncWrite(properties, async () => {
				requestContext(intent.context.connectionId);
				if (!(await verifySavedBoardOrigin(app, origin)) || !context.current())
					throw new Error('creation-source-changed');
				getPropertyOwnership(plugin).assertJiraWrite([
					config.jira.fields.key,
					config.jira.fields.status,
					config.jira.fields.summary,
				]);
				return app.vault.create(path, content);
			});
			files.set(intent.record.operationId, file);
			return { path: file.path, ctime: file.stat.ctime };
		},
		bind: async (intent, issueKey, note) => {
			const file = files.get(intent.record.operationId);
			if (
				!file ||
				app.vault.getFileByPath(note.path) !== file ||
				file.stat.ctime !== note.ctime ||
				!context.current()
			)
				return false;
			const draft = createBoardDraft(config);
			const existing = draft.jira.connectionBindings.filter((binding) => binding.path === note.path);
			if (existing.length)
				return (
					existing.length === 1 &&
					existing[0].fileCtime === note.ctime &&
					existing[0].issueKey === issueKey &&
					existing[0].connectionId === intent.context.connectionId
				);
			draft.jira.connectionBindings.push({
				path: note.path,
				fileCtime: note.ctime,
				issueKey,
				connectionId: intent.context.connectionId,
			});
			const result = await context.save(draft);
			return result.kind === 'confirmed';
		},
	});
	return new JiraCardModal(app, {
		destination: { folder: settings.folder, sourceRevision: origin.sourceRevision },
		connections: plugin.settings.connections.map((connection) => ({
			id: connection.connectionId,
			name: connection.name,
		})),
		projects: async (id) => {
			const captured = captureRequestContext(plugin.settings.connections, id);
			contexts.set(id, captured);
			signatures.set(id, signature(captured.apiVersion));
			const result = await createMetadataClient(plugin, captured).projects();
			requestContext(id);
			return result;
		},
		types: async (id, project) => {
			const result = await createMetadataClient(plugin, requestContext(id)).types(project);
			requestContext(id);
			return result;
		},
		metadata: async (scope) => {
			const client = createMetadataClient(plugin, requestContext(scope.connectionId));
			const [fields, statuses, initial] = await Promise.all([
				client.fields(scope.projectId, scope.issueTypeId),
				client.statuses(scope.projectId, scope.issueTypeId),
				client.initialStatus(scope.projectId, scope.issueTypeId),
			]);
			requestContext(scope.connectionId);
			initialStatuses.set(scopeKey(scope), initial ?? policy(scope)?.statusId);
			return {
				fields,
				statuses,
				initialStatusId: initialStatuses.get(scopeKey(scope)),
				allowed: allowed(scope),
				apiVersion: requestContext(scope.connectionId).apiVersion,
			};
		},
		users: async (scope, field, query) => {
			if (!query.trim() || query.length > 256) throw new Error('invalid-user-query');
			const captured = requestContext(scope.connectionId);
			const response = await baseRequest(
				plugin,
				'get',
				field === 'assignee' ? '/user/assignable/search' : '/user/search',
				undefined,
				{
					[captured.apiVersion === '3' ? 'query' : 'username']: query,
					project: scope.projectId,
					maxResults: 1000,
				},
				0,
				captured,
			);
			requestContext(scope.connectionId);
			if (!Array.isArray(response)) throw new Error('invalid-jira-metadata');
			const users: Array<{ id: string; name: string }> = [];
			for (const value of response) {
				const user = canonicalUser(value);
				if (!user || user.active === false) continue;
				const id =
					captured.apiVersion === '3' && user.kind === 'cloud'
						? user.accountId
						: captured.apiVersion === '2' && user.kind === 'server'
							? user.name
							: undefined;
				if (id) users.push({ id, name: user.displayName || id });
			}
			return users;
		},
		create: async (scope, fields, input, name) => {
			const folder = settings.folder;
			const initial = initialStatuses.get(scopeKey(scope));
			if (!initialStatuses.has(scopeKey(scope)) || !allowed(scope))
				return { kind: 'blocked', reason: 'creation-source-changed' };
			let captured: RequestContext;
			let path: string;
			try {
				captured = requestContext(scope.connectionId);
				path = localCardPath(origin.sourceRevision, folder, name);
			} catch (error) {
				return {
					kind: 'blocked',
					reason: moveReasonCode(error instanceof Error ? error.message : 'creation-failed'),
				};
			}
			try {
				await ensureVaultFolder(app.vault, folder);
			} catch (error) {
				return {
					kind: 'blocked',
					reason:
						error instanceof Error && error.message === 'creation-path-exists'
							? 'creation-path-exists'
							: 'creation-folder-missing',
				};
			}
			if (app.vault.getAbstractFileByPath(path)) return { kind: 'blocked', reason: 'creation-path-exists' };
			try {
				const summary = input.get('summary');
				await renderTemplate(typeof summary === 'string' && summary.trim() ? summary : name);
				requestContext(scope.connectionId);
			} catch (error) {
				return {
					kind: 'blocked',
					reason: moveReasonCode(error instanceof Error ? error.message : 'creation-failed'),
				};
			}
			const values = new Map(input);
			for (const [key, value] of values)
				if (isRecord(value) && typeof value.selectedUserId === 'string')
					values.set(key, { [captured.apiVersion === '3' ? 'accountId' : 'name']: value.selectedUserId });
			const intent: JiraCreateIntent = {
				context: captured,
				metadata: fields,
				values,
				record: {
					operationId: createConnectionId(),
					at: Date.now(),
					context: captured,
					boardPath: origin.basePath,
					boardCtime: origin.baseCtime,
					viewId: config.viewId,
					viewName: origin.viewName,
					projectId: scope.projectId,
					issueTypeId: scope.issueTypeId,
					...(initial ? { initialStatusId: initial } : {}),
					notePath: path,
					state: 'dispatching',
				},
			};
			const started = performance.now();
			const result = await service.create(intent);
			const file = files.get(intent.record.operationId);
			runtime.activity.append({
				kind: 'create',
				level: result.kind === 'confirmed' ? 'info' : 'warning',
				result: result.kind === 'confirmed' ? 'success' : result.kind === 'blocked' ? 'blocked' : 'unconfirmed',
				boardPath: origin.basePath,
				viewId: config.viewId,
				viewName: origin.viewName,
				operationId: intent.record.operationId,
				connectionId: captured.connectionId,
				...('issueKey' in result ? { issueKey: result.issueKey } : {}),
				...(file ? { notePath: file.path, noteCtime: file.stat.ctime } : {}),
				...('reason' in result ? { reason: result.reason } : {}),
				elapsedMs: performance.now() - started,
			});
			return result;
		},
		pending: (scope) =>
			runtime.creations
				.read()
				.filter(
					(record) =>
						record.boardPath === origin.basePath &&
						record.boardCtime === origin.baseCtime &&
						record.viewId === config.viewId &&
						record.context.connectionId === scope.connectionId &&
						record.projectId === scope.projectId &&
						record.issueTypeId === scope.issueTypeId,
				),
		recover: async (scope, operationId, issueKey) => {
			const record = runtime.creations.read().find((record) => record.operationId === operationId);
			const captured = requestContext(scope.connectionId);
			if (
				!record ||
				record.boardPath !== origin.basePath ||
				record.boardCtime !== origin.baseCtime ||
				record.viewId !== config.viewId ||
				record.context.connectionId !== captured.connectionId ||
				record.context.expectedBaseUrl !== captured.expectedBaseUrl ||
				record.context.expectedAccount !== captured.expectedAccount ||
				record.context.apiVersion !== captured.apiVersion ||
				record.projectId !== scope.projectId ||
				record.issueTypeId !== scope.issueTypeId
			)
				return { kind: 'blocked', reason: 'creation-source-changed' };
			// The current saved source must still permit the original destination; never broaden its filter.
			const folder = record.notePath.slice(0, record.notePath.lastIndexOf('/'));
			localCardPath(
				origin.sourceRevision,
				record.notePath.includes('/') ? folder : '',
				record.notePath.split('/').pop()!,
			);
			return service.recover({ record, context: captured, metadata: [], values: new Map() }, issueKey);
		},
		openIssue: (scope, key) => {
			if (!scope.connectionId) return;
			try {
				const captured = contexts.get(scope.connectionId);
				if (!captured) return;
				resolveContextConnection(plugin.settings.connections, captured);
				const url =
					captured.expectedBaseUrl +
					(key
						? '/browse/' + encodeURIComponent(key)
						: scope.projectId
							? '/issues/?jql=' +
								encodeURIComponent('project = ' + scope.projectId + ' ORDER BY created DESC')
							: '');
				if (Platform.isDesktopApp) {
					// eslint-disable-next-line @typescript-eslint/no-require-imports -- Desktop host opener avoids blocked Electron popup windows.
					const { shell } = require('electron') as { shell: { openExternal(url: string): Promise<void> } };
					void shell.openExternal(url).catch(() => new Notice(moveReason('creation-open-failed')));
				} else window.open(url, '_blank');
			} catch {
				new Notice(moveReason('creation-open-failed'));
			}
		},
	});
}
