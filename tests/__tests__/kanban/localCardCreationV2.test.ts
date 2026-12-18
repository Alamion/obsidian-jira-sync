import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Vault } from 'obsidian';
import { ensureVaultFolder } from '../../../src/tools/filesUtils';
import { parse } from 'yaml';
import { localCardContent, localCardPath } from '../../../src/kanban/creation/localCard';
import { localNoteCopy, sourceCreationFolder } from '../../../src/file_operations/kanbanNoteActions';
import { CreationSettingsDraftV2 } from '../../../src/kanban/config/creationSettings';
import {
	decodeBoardConfig,
	emptyBoardConfigV2,
	encodeBoardConfigV2,
	validateKanbanDefaultsV1,
} from '../../../src/kanban/config/boardCodec';
import type { CardCreationSettingsV2 } from '../../../src/interfaces/kanban';

const source = JSON.stringify([{ filters: { and: ['file.inFolder("Cards")', 'file.ext == "md"'] } }, {}]);
describe('independent creation settings and local card rendering', () => {
	it('accepts the real inherited main template with description/comments markers and an empty tracker', () => {
		const template = readFileSync('tests/fixtures/kanban/main-creation-template.md', 'utf8');
		const result = localCardContent(
			template,
			'Created from main template',
			['note.key', 'note.parent_key', 'note.status'],
			'note.summary',
		);
		expect(result).toContain('summary: Created from main template');
		expect(result).toContain('`jira-sync-section-comments`');
		expect(result).toContain('timekeep');
		expect(result).toMatch(/^key:/m);
		expect(result).toMatch(/^status:/m);
	});
	it('keeps duplicate-note protection and explains invalid creation templates without executing them', () => {
		const template = readFileSync('tests/fixtures/kanban/main-creation-template.md', 'utf8');
		expect(() => localNoteCopy(template, ['note.key'])).toThrow('note-copy-unsupported');
		expect(localCardContent(template.replace('{"entries":[]}', 'not-json'), 'New', [])).toContain('not-json');
		expect(() => localCardContent('---\nkey: [\n---\n', 'New', [])).toThrow('creation-template-unsupported');
	});
	it('inherits the main plugin template independently and preserves explicit blank overrides', () => {
		const owner: { creation?: Partial<CardCreationSettingsV2> } = {};
		const global = new CreationSettingsDraftV2(owner, 'global', undefined, 'Issues', 'Templates/Jira.md');
		expect(global.effective()).toEqual({ templatePath: 'Templates/Jira.md', folder: 'Issues' });
		global.set('templatePath', '');
		expect(global.effective().templatePath).toBe('');
		global.reset('templatePath');
		expect(global.effective().templatePath).toBe('Templates/Jira.md');
		const view = new CreationSettingsDraftV2(
			{},
			'view',
			{
				schemaVersion: 1,
				presentation: {},
				creation: { folder: 'Cards' },
			},
			'Issues',
			'Templates/Jira.md',
		);
		expect(view.effective()).toEqual({ templatePath: 'Templates/Jira.md', folder: 'Cards' });
	});
	it('defaults to the actual Issues folder while preserving explicit global/view and root overrides', () => {
		const global = new CreationSettingsDraftV2({}, 'global', undefined, 'Jira Issues');
		expect(global.effective().folder).toBe('Jira Issues');
		const view = new CreationSettingsDraftV2({}, 'view', undefined, 'Jira Issues');
		expect(view.effective().folder).toBe('Jira Issues');
		view.set('folder', '');
		expect(view.effective().folder).toBe('');
		view.reset('folder');
		expect(view.effective().folder).toBe('Jira Issues');
	});
	it('creates absent parent folders once and never overwrites a file collision', async () => {
		const folders = new Set<string>();
		const vault = {
			configDir: '.obsidian',
			getFolderByPath: (path: string) => (folders.has(path) ? {} : null),
			getAbstractFileByPath: (path: string) => (path === 'Collision' ? {} : null),
			createFolder: vi.fn(async (path: string) => {
				folders.add(path);
			}),
		};
		await ensureVaultFolder(vault as unknown as Vault, 'Jira Issues/Nested');
		await ensureVaultFolder(vault as unknown as Vault, 'Jira Issues/Nested');
		expect(vault.createFolder.mock.calls).toEqual([['Jira Issues'], ['Jira Issues/Nested']]);
		await expect(ensureVaultFolder(vault as unknown as Vault, 'Collision/Nested')).rejects.toThrow(
			'creation-path-exists',
		);
		expect(vault.createFolder).toHaveBeenCalledTimes(2);
		await expect(ensureVaultFolder(vault as unknown as Vault, '.obsidian/plugins')).rejects.toThrow(
			'creation-folder-missing',
		);
		vault.configDir = 'Meta/Settings';
		await expect(ensureVaultFolder(vault as unknown as Vault, 'Meta/Settings/cache')).rejects.toThrow(
			'creation-folder-missing',
		);
		expect(vault.createFolder).toHaveBeenCalledTimes(2);
	});
	it('inherits each creation setting independently, including explicit blank overrides', () => {
		const owner: { creation?: Partial<CardCreationSettingsV2> } = {};
		const draft = new CreationSettingsDraftV2(owner, 'view', {
			schemaVersion: 1,
			presentation: {},
			creation: { templatePath: 'Templates/Card.md', folder: 'Cards' },
		});
		expect(draft.effective()).toEqual({ templatePath: 'Templates/Card.md', folder: 'Cards' });
		draft.set('templatePath', '');
		expect(draft.effective()).toEqual({ templatePath: '', folder: 'Cards' });
		expect(draft.source('templatePath')).toBe('view');
		expect(draft.source('folder')).toBe('global');
		draft.reset('templatePath');
		expect(owner.creation).toBeUndefined();
		expect(draft.effective().templatePath).toBe('Templates/Card.md');
	});
	it('roundtrips optional view/default creation config without changing inbound settings', () => {
		const config = emptyBoardConfigV2();
		config.viewId = 'test';
		config.creation = { templatePath: 'Templates/Card.md', folder: 'Cards' };
		const decoded = decodeBoardConfig(encodeBoardConfigV2(config));
		expect(decoded.kind).toBe('v2');
		expect(decoded.config?.creation).toEqual(config.creation);
		expect(() =>
			validateKanbanDefaultsV1({ schemaVersion: 1, presentation: {}, creation: config.creation }),
		).not.toThrow();
	});
	it.each(['../Cards', '/Cards', 'Cards//Nested', 'Cards/./Nested', 'C:/Cards', 'Cards\\Nested'])(
		'rejects unsafe destination %s',
		(folder) => expect(() => localCardPath(source, folder, 'Card')).toThrow(),
	);
	it('requires folder membership and rejects unsupported native filters without expanding the source', () => {
		expect(sourceCreationFolder(source)).toBe('Cards');
		expect(localCardPath(source, 'Cards/Nested', 'A card')).toBe('Cards/Nested/A card.md');
		expect(() => localCardPath(source, 'Other', 'A card')).toThrow('creation-folder-outside-source');
		const unknown = JSON.stringify([{ filters: 'note.owner == "Alice"' }, {}]);
		expect(sourceCreationFolder(unknown)).toBeNull();
		expect(() => localCardPath(unknown, 'Cards', 'A card')).toThrow();
	});
	it('infers the narrower conjunction and refuses disjoint/OR constraints', () => {
		const nested = JSON.stringify([
			{ filters: { and: ['file.inFolder("Cards")', 'file.inFolder("Cards/Sub")'] } },
			{},
		]);
		expect(sourceCreationFolder(nested)).toBe('Cards/Sub');
		const disjoint = JSON.stringify([{ filters: 'file.inFolder("Cards")' }, { filters: 'file.inFolder("Other")' }]);
		expect(sourceCreationFolder(disjoint)).toBeNull();
		expect(sourceCreationFolder(JSON.stringify([{ filters: { or: ['file.inFolder("Cards")'] } }, {}]))).toBeNull();
	});
	it('creates safe scalar YAML while preserving template identity and marker/body content', () => {
		const result = localCardContent(
			'---\nkey: OLD-1\ncustomKey: OLD-2\nparent: OLD-3\nlink: https://jira.test/browse/OLD-1\nkeep: preserved\n---\n\n`jira-sync-line-summary`old\nBody\n',
			'New: card',
			['note.customKey'],
			'note.summary',
			{ property: 'note.stage', value: false },
		);
		const header = parse(result.match(/^---\n([\s\S]*?)---/)[1]);
		expect(header).toEqual({
			key: 'OLD-1',
			customKey: 'OLD-2',
			parent: 'OLD-3',
			link: 'https://jira.test/browse/OLD-1',
			keep: 'preserved',
			summary: 'New: card',
			stage: false,
		});
		expect(result).toContain('`jira-sync-line-summary`New: card');
		expect(result).toContain('Body');
	});
	it('does not set status on ordinary Jira-mode creation and does not execute template code', () => {
		const result = localCardContent('Hello <% code %> {{summary}}', 'Name', [], 'note.summary');
		expect(result).toContain('Hello <% code %> {{summary}}');
		expect(result).not.toContain('status:');
	});
});
