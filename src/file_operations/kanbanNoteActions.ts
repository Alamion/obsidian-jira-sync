import { isAlias, isMap, isScalar, parseDocument, visit } from 'yaml';
import { isRecord } from '../kanban/boardConfig';
import { validTimerData } from '../kanban/integrations/timekeepFormat';

export function noteActionIssueKey(source: string, property: string): string {
	if (!property.startsWith('note.') || !property.slice(5)) throw new Error('note-copy-unsupported');
	if (!/^\uFEFF?---(?:\r?\n|$)/.test(source)) return '';
	const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
	if (!match) throw new Error('note-action-stale');
	const document = parseDocument(match[1]);
	if (document.errors.length || !isMap(document.contents)) throw new Error('note-action-stale');
	const value: unknown = document.get(property.slice(5));
	if (value === undefined || value === null) return '';
	if (typeof value !== 'string') throw new Error('note-action-stale');
	return value;
}

export function noteActionPath(source: string, name: string): string {
	const value = name.trim();
	if (
		!value ||
		value !== name ||
		/^[.]/.test(value) ||
		/[\\/:*?"<>|]/.test(value) ||
		Array.from(value).some((char) => char.charCodeAt(0) < 32) ||
		/[. ]$/.test(value) ||
		/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value) ||
		/\.(?!md$)[^.]+$/i.test(value)
	)
		throw new Error('note-name-invalid');
	const folder = source.slice(0, source.lastIndexOf('/') + 1);
	return folder + value + (value.toLowerCase().endsWith('.md') ? '' : '.md');
}

export function sourceAllowsNotePath(sourceRevision: string, path: string): boolean {
	try {
		const source: unknown = JSON.parse(sourceRevision);
		if (!Array.isArray(source) || source.length !== 2 || !source.every(isRecord) || !path.endsWith('.md'))
			return false;
		const matches = (filter: unknown): boolean => {
			if (filter === undefined || filter === null) return true;
			if (isRecord(filter))
				return Object.keys(filter).length === 1 && Array.isArray(filter.and) && filter.and.every(matches);
			if (typeof filter !== 'string') return false;
			if (/^file\.ext\s*==\s*"md"$/.test(filter)) return true;
			const match = /^file\.inFolder\(("(?:[^"\\]|\\.)*")\)$/.exec(filter);
			if (!match) return false;
			const folder: unknown = JSON.parse(match[1]);
			return (
				typeof folder === 'string' &&
				!folder.startsWith('/') &&
				!folder.split('/').some((part) => part === '..' || part === '.') &&
				(folder === '' || path.startsWith(folder.replace(/\/$/, '') + '/'))
			);
		};
		return source.every((part) => matches(part.filters));
	} catch {
		return false;
	}
}

/** Infer only a supported conjunction of folder constraints; no source expansion. */
export function sourceCreationFolder(sourceRevision: string): string | null {
	try {
		const source: unknown = JSON.parse(sourceRevision);
		if (!Array.isArray(source) || source.length !== 2 || !source.every(isRecord)) return null;
		const folders: string[] = [];
		const collect = (filter: unknown): void => {
			if (isRecord(filter) && Array.isArray(filter.and)) filter.and.forEach(collect);
			if (typeof filter !== 'string') return;
			const match = /^file\.inFolder\(("(?:[^"\\]|\\.)*")\)$/.exec(filter);
			if (match) folders.push(JSON.parse(match[1]).replace(/\/$/, ''));
		};
		source.forEach((part) => collect(part.filters));
		const folder = folders.sort((a, b) => b.length - a.length)[0] ?? '';
		return sourceAllowsNotePath(sourceRevision, (folder ? folder + '/' : '') + 'card.md') ? folder : null;
	} catch {
		return null;
	}
}

function validTracker(value: unknown): boolean {
	if (!isRecord(value) || !Array.isArray(value.entries)) return false;
	const pending: unknown[] = [...value.entries];
	while (pending.length) {
		const entry = pending.pop();
		if (!isRecord(entry)) return false;
		for (const key of ['startTime', 'endTime'])
			if (entry[key] !== undefined && entry[key] !== null && typeof entry[key] !== 'string') return false;
		if (entry.subEntries !== undefined) {
			if (!Array.isArray(entry.subEntries)) return false;
			pending.push(...entry.subEntries);
		}
	}
	return true;
}

/** Reject uncertain layouts rather than copy identity aliases or an unrecognized active timer. */
export function localNoteCopy(
	source: string,
	identityProperties: readonly string[],
	templateMarkers: readonly string[] = [],
): string {
	const keys = new Set(['key', 'parent', 'self', 'link', 'openlink']);
	for (const property of identityProperties) {
		if (!/^note\.[^\r\n]+$/.test(property) || ['__proto__', 'constructor', 'prototype'].includes(property.slice(5)))
			throw new Error('note-copy-unsupported');
		keys.add(property.slice(5).toLowerCase());
	}
	let body = source,
		header = '';
	if (/^\uFEFF?---(?:\r?\n|$)/.test(source)) {
		const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
		if (!match) throw new Error('note-copy-unsupported');
		const document = parseDocument(match[1]);
		if (document.errors.length || !isMap(document.contents)) throw new Error('note-copy-unsupported');
		visit(document, (_, node) => {
			if (
				isAlias(node) ||
				(node && typeof node === 'object' && 'tag' in node && node.tag) ||
				(isScalar(node) && node.value === '<<')
			)
				throw new Error('note-copy-unsupported');
		});
		for (const pair of [...document.contents.items]) {
			if (!isScalar(pair.key) || typeof pair.key.value !== 'string') throw new Error('note-copy-unsupported');
			if (keys.has(pair.key.value.toLowerCase())) document.delete(pair.key.value);
		}
		header = `---\n${document.toString()}---\n`;
		body = source.slice(match[0].length);
	}
	const withoutAllowedMarkers = body.replace(
		/`jira-sync-(section|line|inline-start|block-start)-([\w-]+)`|`jira-sync-end`/g,
		(marker, _type: string, name: string | undefined) =>
			templateMarkers.length && (name === undefined || templateMarkers.includes(name)) ? '' : marker,
	);
	if (/jira-sync-/i.test(withoutAllowedMarkers)) throw new Error('note-copy-unsupported');
	// Line split that keeps each line's own terminator, without ES2018 lookbehind.
	const lines = body.match(/[^\n]*\n|[^\n]+$/g) ?? [],
		kept: string[] = [];
	for (let index = 0; index < lines.length; index++) {
		const open = /^ {0,3}(`{3,}|~{3,})(timekeep|simple-time-tracker)[ \t]*\r?\n$/.exec(lines[index]);
		if (!open) {
			kept.push(lines[index]);
			const other = /^ {0,3}(`{3,}|~{3,})[^\r\n]*\r?\n$/.exec(lines[index]);
			if (other) {
				const end = new RegExp(`^ {0,3}${other[1][0]}{${other[1].length},}[ \\t]*(?:\\r?\\n)?$`);
				while (++index < lines.length) {
					kept.push(lines[index]);
					if (end.test(lines[index])) break;
				}
			}
			continue;
		}
		const end = new RegExp(`^ {0,3}${open[1][0]}{${open[1].length},}[ \\t]*(?:\\r?\\n)?$`);
		const data: string[] = [];
		while (++index < lines.length && !end.test(lines[index])) data.push(lines[index]);
		if (index === lines.length) throw new Error('note-copy-unsupported');
		try {
			const parsed: unknown = JSON.parse(data.join(''));
			if (!(open[2] === 'timekeep' ? validTimerData(parsed) : validTracker(parsed))) throw new Error();
		} catch {
			throw new Error('note-copy-unsupported');
		}
	}
	body = kept.join('');
	if (/timekeep|simple-time-tracker/i.test(body)) throw new Error('note-copy-unsupported');
	return header + body;
}
