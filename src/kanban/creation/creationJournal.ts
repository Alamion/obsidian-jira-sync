import type JiraPlugin from '../../main';
import type { RequestContext } from '../../interfaces/kanban';
import { isRecord } from '../boardConfig';
import { normalizeJiraBaseUrl } from '../../tools/kanbanConnection';

export interface CreationRecordV1 {
	operationId: string;
	at: number;
	context: RequestContext;
	boardPath: string;
	boardCtime: number;
	viewId: string;
	viewName: string;
	projectId: string;
	issueTypeId: string;
	initialStatusId?: string;
	notePath: string;
	issueKey?: string;
	noteCtime?: number;
	state: 'dispatching' | 'unknown' | 'created' | 'note-created';
}
const fields = [
	'operationId',
	'at',
	'context',
	'boardPath',
	'boardCtime',
	'viewId',
	'viewName',
	'projectId',
	'issueTypeId',
	'initialStatusId',
	'notePath',
	'issueKey',
	'noteCtime',
	'state',
];
const text = (value: unknown): value is string =>
	typeof value === 'string' &&
	!!value &&
	value.length <= 2048 &&
	Array.from(value).every((char) => char.charCodeAt(0) >= 32);
const stamp = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const vaultPath = (value: unknown, extension: string): boolean =>
	text(value) &&
	value.endsWith(extension) &&
	!value.startsWith('/') &&
	!/^[a-z]:/i.test(value) &&
	!value.includes('\\') &&
	!value.split('/').some((part) => !part || part === '.' || part === '..');
const writerSymbol = Symbol.for('jira-sync.creation-journal-writers.v1');
type Writers = WeakMap<object, Promise<void>>;
const globals = globalThis as unknown as Record<symbol, Writers>;
const writers = globals[writerSymbol] ?? (globals[writerSymbol] = new WeakMap());
function serial<T>(owner: object, operation: () => Promise<T>): Promise<T> {
	const previous = writers.get(owner) ?? Promise.resolve();
	const result = previous.catch(() => {}).then(operation);
	const tail = result.then(
		() => {},
		() => {},
	);
	writers.set(owner, tail);
	void tail.then(() => {
		if (writers.get(owner) === tail) writers.delete(owner);
	});
	return result;
}
function valid(value: unknown): value is CreationRecordV1 {
	if (!isRecord(value) || Object.keys(value).some((key) => !fields.includes(key))) return false;
	if (
		!['dispatching', 'unknown', 'created', 'note-created'].includes(String(value.state)) ||
		!stamp(value.at) ||
		!stamp(value.boardCtime) ||
		!isRecord(value.context)
	)
		return false;
	for (const key of ['operationId', 'boardPath', 'viewId', 'viewName', 'projectId', 'issueTypeId', 'notePath'])
		if (!text(value[key])) return false;
	if (value.initialStatusId !== undefined && !text(value.initialStatusId)) return false;
	if (!vaultPath(value.boardPath, '.base') || !vaultPath(value.notePath, '.md')) return false;
	const context = value.context;
	if (
		Object.keys(context).some(
			(key) => !['connectionId', 'expectedBaseUrl', 'expectedAccount', 'apiVersion'].includes(key),
		) ||
		!text(context.connectionId) ||
		!text(context.expectedBaseUrl) ||
		!text(context.expectedAccount) ||
		!['2', '3'].includes(context.apiVersion as string)
	)
		return false;
	try {
		if (normalizeJiraBaseUrl(context.expectedBaseUrl) !== context.expectedBaseUrl) return false;
	} catch {
		return false;
	}
	if (
		value.issueKey !== undefined &&
		(typeof value.issueKey !== 'string' || !/^[A-Z][A-Z0-9_]*-\d+$/.test(value.issueKey))
	)
		return false;
	if (['created', 'note-created'].includes(String(value.state)) && !value.issueKey) return false;
	if (value.noteCtime !== undefined && !stamp(value.noteCtime)) return false;
	return value.state !== 'note-created' || value.noteCtime !== undefined;
}
export function readCreationJournal(raw: unknown): CreationRecordV1[] {
	if (raw === undefined) return [];
	if (
		!isRecord(raw) ||
		raw.schemaVersion !== 1 ||
		Object.keys(raw).some((key) => !['schemaVersion', 'entries'].includes(key)) ||
		!Array.isArray(raw.entries) ||
		raw.entries.length > 1000 ||
		!raw.entries.every(valid) ||
		new Set(raw.entries.map((entry) => entry.operationId)).size !== raw.entries.length
	)
		throw new Error('creation-journal-unavailable');
	return structuredClone(raw.entries);
}
/** Durable unknown-key create records; never stores a form body or authorizes replay. */
export class CreationJournal {
	private uncertain = false;
	private disposed = false;
	private hydrated = false;
	private readonly owner: object;
	readonly ready: Promise<void>;
	constructor(private readonly plugin: JiraPlugin) {
		this.owner = plugin.app?.vault?.adapter ?? plugin;
		this.ready = serial(this.owner, async () => {
			try {
				const saved = await plugin.loadData();
				plugin.settings.pendingKanbanCreation = saved?.pendingKanbanCreation;
				readCreationJournal(saved?.pendingKanbanCreation);
			} catch {
				this.uncertain = true;
			}
			this.hydrated = true;
		});
		plugin.register?.(() => {
			this.disposed = true;
		});
	}
	read(): CreationRecordV1[] {
		return readCreationJournal(this.plugin.settings.pendingKanbanCreation);
	}
	assertWritable(): void {
		if (this.uncertain || this.disposed || !this.hydrated) throw new Error('creation-journal-unavailable');
		this.read();
	}
	private save(update: (entries: CreationRecordV1[]) => CreationRecordV1[]): Promise<void> {
		return serial(this.owner, async () => {
			await this.ready;
			await this.persist(update);
		});
	}
	private async persist(update: (entries: CreationRecordV1[]) => CreationRecordV1[]): Promise<void> {
		this.assertWritable();
		let expected = '';
		try {
			await this.plugin.saveSettings((settings) => {
				const entries = update(readCreationJournal(settings.pendingKanbanCreation));
				const raw = { schemaVersion: 1, entries };
				readCreationJournal(raw);
				expected = JSON.stringify(raw);
				return { pendingKanbanCreation: raw };
			});
			const saved = await this.plugin.loadData();
			if (!expected || JSON.stringify(saved?.pendingKanbanCreation) !== expected)
				throw new Error('creation-journal-readback');
		} catch (error) {
			if (!expected && error instanceof Error && error.message === 'creation-already-pending') throw error;
			this.uncertain = true;
			throw Object.assign(new Error('creation-journal-unavailable'), { cause: error });
		}
	}
	async begin(record: CreationRecordV1): Promise<void> {
		if (!valid(record) || record.state !== 'dispatching') throw new Error('creation-journal-unavailable');
		await this.save((entries) => {
			if (
				entries.some(
					(entry) =>
						entry.operationId === record.operationId ||
						(entry.boardPath === record.boardPath && entry.viewId === record.viewId),
				)
			)
				throw new Error('creation-already-pending');
			return [...entries, structuredClone(record)];
		});
	}
	async advance(
		operationId: string,
		change: Pick<CreationRecordV1, 'state'> & Partial<Pick<CreationRecordV1, 'issueKey' | 'noteCtime'>>,
	): Promise<void> {
		await this.save((entries) => {
			const existing = entries.find((entry) => entry.operationId === operationId);
			if (
				!existing ||
				(existing.issueKey !== undefined &&
					change.issueKey !== undefined &&
					existing.issueKey !== change.issueKey) ||
				(existing.noteCtime !== undefined &&
					change.noteCtime !== undefined &&
					existing.noteCtime !== change.noteCtime) ||
				(existing.state === 'created' && !['created', 'note-created'].includes(change.state)) ||
				(existing.state === 'note-created' && change.state !== 'note-created')
			)
				throw new Error('creation-journal-unavailable');
			return entries.map((entry) => (entry.operationId === operationId ? { ...entry, ...change } : entry));
		});
	}
	async finish(operationId: string): Promise<void> {
		await this.save((entries) => entries.filter((entry) => entry.operationId !== operationId));
	}
}
