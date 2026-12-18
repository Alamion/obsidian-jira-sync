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

/** Folder automation keeps the legacy sanitizing policy. Board templates are not duplicates. */
export function localCardContent(
	template: string,
	title: string,
	identityProperties: readonly string[],
	titleProperty?: string | null,
	grouping?: { property: string; value: Scalar },
	markers: { description?: string } = {},
	policy: 'board' | 'folder' | 'projection' = 'board',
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
		clean =
			policy === 'folder'
				? localNoteCopy(template, identityProperties, ['summary', 'description', 'comments'])
				: template.replace(/^\uFEFF/, '');
	} catch {
		throw new Error('creation-template-unsupported');
	}
	const match = /^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m.exec(clean);
	const header = match?.index === 0 ? match : undefined;
	if (!header && /^---(?:\r?\n|$)/.test(clean)) throw new Error('creation-template-unsupported');
	const document = parseDocument(header?.[1].trim() ? header[1] : '{}');
	if (document.errors.length || !isMap(document.contents)) throw new Error('creation-template-unsupported');
	const body = header ? clean.slice(header[0].length) : clean;
	if (titleProperty?.startsWith('note.')) document.set(noteProperty(titleProperty), title.trim());
	if (grouping) document.set(noteProperty(grouping.property), grouping.value);
	const rendered =
		policy === 'projection'
			? body
			: updateJiraSyncContent(body, { ...markers, summary: title.trim() }, policy === 'board');
	return `---\n${document.toString()}---\n${policy === 'folder' ? '\n' : ''}${rendered}`;
}
