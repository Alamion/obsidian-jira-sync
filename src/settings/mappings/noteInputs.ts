import { TFile, type Vault } from 'obsidian';
import { isAlias, isMap, isScalar, parseDocument, visit } from 'yaml';
import { parseFileContent } from '../../tools/sectionTools';
import { previewPolicy } from './preview/policy';

export interface MappingNoteData {
	frontmatter: Record<string, unknown>;
	body: Record<string, string>;
}
export interface MappingNoteStamp {
	path: string;
	ctime: number;
	mtime: number;
	size: number;
}
export interface MappingNoteState {
	status: 'empty' | 'loading' | 'ready' | 'missing' | 'stale' | 'invalid' | 'error';
	snapshot?: { stamp: MappingNoteStamp; fetchedAt: number; data: MappingNoteData };
}

/** One bounded text snapshot; no metadata cache, writers, template engine or logging. */
export function parseMappingNote(text: string): MappingNoteData {
	if (new TextEncoder().encode(text).length > previewPolicy.inputBytes) throw new Error('note-input-limit');
	let frontmatter: unknown = {},
		bodyText = text;
	if (/^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(text)) {
		const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
		if (!match) throw new Error('note-input-invalid');
		const doc = parseDocument(match[1]);
		if (doc.errors.length || (doc.contents && !isMap(doc.contents))) throw new Error('note-input-invalid');
		visit(doc, (_, node) => {
			if (isAlias(node) || (node && typeof node === 'object' && 'tag' in node && node.tag))
				throw new Error('note-input-invalid');
			if (isMap(node) && node.items.some((pair) => !isScalar(pair.key) || typeof pair.key.value !== 'string'))
				throw new Error('note-input-invalid');
		});
		frontmatter = doc.toJS({ maxAliasCount: 0 }) ?? {};
		bodyText = text.slice(match[0].length);
	}
	let nodes = 0;
	const plain = (value: unknown, depth: number): unknown => {
		if (++nodes > previewPolicy.inputNodes || depth > previewPolicy.inputDepth) throw new Error('note-input-limit');
		if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
		if (typeof value === 'number' && Number.isFinite(value)) return value;
		if (!value || typeof value !== 'object') throw new Error('note-input-invalid');
		if (Array.isArray(value)) return Object.freeze(value.map((child) => plain(child, depth + 1)));
		if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
			throw new Error('note-input-invalid');
		return Object.freeze(
			Object.fromEntries(Object.entries(value).map(([key, child]) => [key, plain(child, depth + 1)])),
		);
	};
	const body = Object.fromEntries(parseFileContent(bodyText).map((block) => [block.name, block.content]));
	return Object.freeze({
		frontmatter: plain(frontmatter, 0) as Record<string, unknown>,
		body: plain(body, 0) as Record<string, string>,
	});
}

function stamp(file: TFile): MappingNoteStamp {
	return { path: file.path, ctime: file.stat.ctime, mtime: file.stat.mtime, size: file.stat.size };
}

export class MappingNoteInput {
	private value: MappingNoteState = { status: 'empty' };
	private intent?: { file: TFile; stamp: MappingNoteStamp; current: () => boolean; revision: number };
	private disposed = false;
	revision = 0;
	constructor(
		private vault: Pick<Vault, 'getFileByPath' | 'read'>,
		private changed: () => void,
	) {}
	get state(): MappingNoteState {
		if (this.intent && !this.valid(this.intent)) this.invalidate();
		return this.value;
	}
	private valid(intent: NonNullable<MappingNoteInput['intent']>): boolean {
		return (
			!this.disposed &&
			intent.revision === this.revision &&
			intent.current() &&
			this.vault.getFileByPath(intent.stamp.path) === intent.file &&
			JSON.stringify(stamp(intent.file)) === JSON.stringify(intent.stamp)
		);
	}
	private publish(value: MappingNoteState): void {
		this.value = value;
		if (!this.disposed) this.changed();
	}
	invalidate(): void {
		this.revision++;
		this.intent = undefined;
		this.publish({ status: 'stale' });
	}
	prepare(path: string, current: () => boolean = () => true): () => Promise<void> {
		if (this.disposed) return async () => {};
		const revision = ++this.revision;
		this.intent = undefined;
		const file = this.vault.getFileByPath(path);
		if (!(file instanceof TFile) || file.extension !== 'md') {
			this.publish({ status: 'missing' });
			return async () => {};
		}
		const intent = (this.intent = { file, stamp: stamp(file), current, revision });
		this.publish({ status: 'loading' });
		let started = false;
		return async () => {
			if (started) return;
			started = true;
			if (!this.valid(intent)) {
				if (revision === this.revision) this.invalidate();
				return;
			}
			let text: string;
			try {
				text = await this.vault.read(file);
			} catch {
				if (this.valid(intent)) this.publish({ status: 'error' });
				else if (revision === this.revision) this.invalidate();
				return;
			}
			try {
				if (!this.valid(intent)) {
					if (revision === this.revision) this.invalidate();
					return;
				}
				const data = parseMappingNote(text);
				this.publish({ status: 'ready', snapshot: { stamp: intent.stamp, fetchedAt: Date.now(), data } });
			} catch {
				if (this.valid(intent)) this.publish({ status: 'invalid' });
				else if (revision === this.revision) this.invalidate();
			}
		};
	}
	async load(path: string, current: () => boolean = () => true): Promise<void> {
		await this.prepare(path, current)();
	}
	/** Forget the current selection without ending this input's lifetime. */
	clear(): void {
		this.revision++;
		this.intent = undefined;
		if (this.disposed) return;
		this.publish({ status: 'empty' });
	}
	dispose(): void {
		this.disposed = true;
		this.revision++;
		this.intent = undefined;
		this.value = { status: 'empty' };
	}
}
