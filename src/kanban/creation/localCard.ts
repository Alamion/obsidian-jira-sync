import { isMap, parseDocument } from 'yaml';
import type { Scalar } from '../../interfaces/kanban';
import {
	localNoteCopy,
	noteActionPath,
	sourceAllowsNotePath,
	sourceCreationFolder,
} from '../../file_operations/kanbanNoteActions';
import { noteProperty } from '../../file_operations/kanbanMove';
import { updateJiraSyncContent } from '../../tools/sectionTools';
import { validateCreationSettingsV2 } from '../config/boardCodec';

export function localCardPath(sourceRevision: string, folder: string, name: string): string {
	validateCreationSettingsV2({ folder });
	const path = noteActionPath((folder ? folder + '/' : '') + 'card.md', name);
	const problem = creationSourceProblem(sourceRevision, folder);
	if (problem) throw new Error(problem);
	return path;
}

export function creationSourceProblem(sourceRevision: string, folder: string): string | null {
	if (sourceAllowsNotePath(sourceRevision, (folder ? folder + '/' : '') + 'card.md')) return null;
	return sourceCreationFolder(sourceRevision) === null
		? 'creation-source-unsupported'
		: 'creation-folder-outside-source';
}

/** Preserve marker semantics, remove foreign identity/timers, and serialize scalar values as YAML. */
export function localCardContent(
	template: string,
	title: string,
	identityProperties: readonly string[],
	titleProperty?: string | null,
	grouping?: { property: string; value: Scalar },
	markers: { description?: string } = {},
): string {
	if (!title.trim()) throw new Error('creation-title-required');
	const identity = new Set([
		'key',
		'parent',
		'self',
		'link',
		'openlink',
		...identityProperties.map((property) => property.slice(5).toLowerCase()),
	]);
	if (
		(titleProperty?.startsWith('note.') && identity.has(titleProperty.slice(5).toLowerCase())) ||
		(grouping && identity.has(grouping.property.slice(5).toLowerCase()))
	)
		throw new Error('note-copy-unsupported');
	let clean: string;
	try {
		clean = localNoteCopy(template, identityProperties, ['summary', 'description', 'comments']);
	} catch {
		throw new Error('creation-template-unsupported');
	}
	const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(clean);
	const document = parseDocument(match ? match[1] : '{}');
	if (document.errors.length || !isMap(document.contents)) throw new Error('note-copy-unsupported');
	const body = match ? clean.slice(match[0].length) : clean;
	if (titleProperty?.startsWith('note.')) document.set(noteProperty(titleProperty), title.trim());
	if (grouping) document.set(noteProperty(grouping.property), grouping.value);
	const rendered = updateJiraSyncContent(body, { ...markers, summary: title.trim() });
	return `---\n${document.toString()}---\n\n${rendered}`;
}
