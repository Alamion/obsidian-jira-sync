import { App, requestUrl, TFile } from 'obsidian';
import { vi } from 'vitest';
import { parse, stringify } from 'yaml';
import type JiraPlugin from '../../../src/main';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import { defaultBoardConfig } from '../../../src/kanban/boardConfig';
import type { KanbanEnvironment, KanbanSource } from '../../../src/file_operations/kanbanMove';
import type { IssueRef } from '../../../src/interfaces/kanban';

export function moveHarness() {
	const settings = structuredClone(DEFAULT_SETTINGS);
	settings.connections = ['a', 'b'].map((connectionId) => ({
		...structuredClone(DEFAULT_SETTINGS.connections[0]),
		connectionId,
		jiraUrl: 'https://jira.invalid/context',
		username: connectionId,
		apiToken: `secret-${connectionId}`,
	}));
	const app = new App();
	const sources = new Map<TFile, KanbanSource>();
	const owned: Array<() => void> = [];
	let failSave: ((changes: unknown) => boolean) | undefined;
	let saved: unknown;
	let chain = Promise.resolve();
	const plugin = {
		app,
		settings,
		getCurrentConnection: () => settings.connections[settings.currentConnectionIndex],
		saveSettings: vi.fn((update?: Parameters<JiraPlugin['saveSettings']>[0]) => {
			const save = chain.then(async () => {
				const changes = update?.(settings);
				if (failSave?.(changes)) throw new Error('unsafe save error');
				saved = JSON.parse(JSON.stringify({ ...settings, ...changes }));
				if (changes) Object.assign(settings, changes);
			});
			chain = save.catch(() => {});
			return save;
		}),
		registerEvent: (event: { off: () => void }) => owned.push(event.off),
		register: (fn: () => void) => owned.push(fn),
		registerInterval: (id: number) => {
			owned.push(() => window.clearInterval(id));
			return id;
		},
		getFilePathForIssueKey: () => undefined,
		setFilePathForIssueKey: vi.fn(async () => {}),
	} as unknown as JiraPlugin;
	const environment: KanbanEnvironment = {
		resolveSource: (ref, origin) =>
			[...sources.values()].find(
				(s) =>
					s.file.path === ref.filePath &&
					(!origin ||
						(s.originBasePath === origin.originBasePath && s.originViewName === origin.originViewName)),
			) ?? null,
	};
	const add = (key = 'BOARD-1', connectionId = 'a', path = `${connectionId}-${key}.md`) => {
		const config = defaultBoardConfig();
		config.connectionBindings = [{ path, issueKey: key, connectionId }];
		config.columnsByProperty['note.status'] = [
			{ id: 'todo', value: 'To Do', label: 'To Do', collapsed: false, wipLimit: null },
			{ id: 'done', value: 'Done', label: 'Done', collapsed: false, wipLimit: null },
		];
		const file = app.vault.seedFile(
			path,
			`---\nkey: ${key}\nstatus: To Do\npriority: Low\nkeep: intact\n---\nBody and \`jira-sync-line-status\` To Do\n`,
			100,
		);
		const source: KanbanSource = {
			file,
			config,
			groupingProperty: 'note.status',
			dataGeneration: 1,
			originBasePath: 'board.base',
			originViewName: 'Board',
			scopedIssueCount: 1,
		};
		sources.set(file, source);
		return { file, source, ref: { connectionId, issueKey: key, filePath: path } satisfies IssueRef };
	};
	vi.spyOn(app.fileManager, 'processFrontMatter').mockImplementation(async (file, fn) => {
		const manager = app.fileManager;
		if (manager.failNext) {
			const error = manager.failNext;
			manager.failNext = null;
			throw error;
		}
		const body = await app.vault.read(file);
		const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(body);
		const fm = parse(match?.[1] ?? '') as Record<string, unknown>;
		fn(fm);
		manager.writes.push({ file, frontmatter: structuredClone(fm) });
		await app.vault.process(file, () => `---\n${stringify(fm)}---\n${body.slice(match?.[0].length ?? 0)}`);
	});
	vi.spyOn(app.metadataCache, 'getFileCache').mockImplementation((file) => ({
		frontmatter: parse(/^---\n([\s\S]*?)\n---/.exec(app.vault.contents.get(file) ?? '')?.[1] ?? ''),
	}));
	const http = vi.mocked(requestUrl);
	const remote = new Map<string, Record<string, unknown>>();
	const ledger: Array<{ method: string; key: string; body: unknown; url: string }> = [];
	let reject = false,
		lost = false,
		committed = true,
		readFailure = false;
	let delay: (() => Promise<void>) | undefined;
	http.mockImplementation(async (p) => {
		const url = new URL(p.url);
		const key = /\/issue\/([^/]+)/.exec(url.pathname)?.[1] ?? 'BOARD-1';
		ledger.push({ method: p.method ?? 'GET', key, body: p.body ? JSON.parse(p.body) : null, url: p.url });
		await delay?.();
		const fields = remote.get(key) ?? { status: { id: '1', name: 'To Do' }, priority: { id: '3', name: 'Low' } };
		remote.set(key, fields);
		const result = (status: number, json: unknown) =>
			({ status, json, text: '' }) as Awaited<ReturnType<typeof requestUrl>>;
		if (p.method === 'post' || p.method === 'put') {
			if (reject) return result(400, { errorMessages: ['Workflow refused the move'] });
			if (committed) {
				if (p.method === 'post') fields.status = { id: '4', name: 'Done' };
				else {
					Object.assign(fields, JSON.parse(p.body!).fields);
					if (fields.priority && typeof fields.priority === 'object')
						fields.priority = {
							...fields.priority,
							name: (fields.priority as { id: string }).id === '1' ? 'High' : 'Low',
						};
				}
			}
			if (lost) throw new Error('secret transport detail');
			return result(204, null);
		}
		if (url.pathname.endsWith('/transitions'))
			return result(200, {
				transitions: [
					{ id: 'finish', name: 'Finish', to: { id: '4', name: 'Done' }, hasScreen: false, fields: {} },
				],
			});
		if (url.pathname.endsWith('/editmeta'))
			return result(200, {
				fields: {
					priority: {
						schema: { type: 'priority' },
						operations: ['set'],
						required: false,
						allowedValues: [
							{ id: '1', name: 'High' },
							{ id: '3', name: 'Low' },
						],
					},
				},
			});
		if (readFailure) throw new Error('offline secret');
		const requested = url.searchParams.get('fields');
		return result(200, {
			key,
			self: 'https://jira.invalid/context/rest/api/2/issue/' + key,
			fields: requested === 'summary' ? { summary: 'Summary' } : structuredClone(fields),
		});
	});
	return {
		plugin,
		app,
		settings,
		sources,
		environment,
		add,
		http,
		ledger,
		remote,
		fault: (f: { reject?: boolean; lost?: boolean; committed?: boolean; readFailure?: boolean }) => {
			reject = f.reject ?? false;
			lost = f.lost ?? false;
			committed = f.committed ?? true;
			readFailure = f.readFailure ?? false;
		},
		delay: (fn?: () => Promise<void>) => {
			delay = fn;
		},
		failSave: (fn?: typeof failSave) => {
			failSave = fn;
		},
		saved: () => saved,
		dispose: () => owned.forEach((fn) => fn()),
	};
}
export const request = (ref: IssueRef, overrides = {}) => ({
	operationId: 'op-1',
	source: ref,
	groupingProperty: 'note.status',
	sourceValue: 'To Do',
	targetColumnId: 'done',
	dataGeneration: 1,
	...overrides,
});
