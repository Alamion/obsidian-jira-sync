import type { TFile } from 'obsidian';
import type JiraPlugin from '../main';
import type { Scalar } from '../interfaces/kanban';
import { isScalar, scalarId } from '../kanban/boardConfig';
import { noteProperty, readKanbanFrontmatter } from './kanbanMove';

export type LocalSourceValue = { kind: 'missing' | 'null' | 'empty-string' } | { kind: 'scalar'; value: Scalar };

export function localSourceValue(frontmatter: Readonly<Record<string, unknown>>, property: string): LocalSourceValue {
	const key = noteProperty(property);
	if (!Object.prototype.hasOwnProperty.call(frontmatter, key)) return { kind: 'missing' };
	const value = frontmatter[key];
	if (value === null) return { kind: 'null' };
	if (value === '') return { kind: 'empty-string' };
	if (isScalar(value)) return { kind: 'scalar', value };
	throw new Error('local-value-unsupported');
}

export function sameLocalSource(a: LocalSourceValue, b: LocalSourceValue): boolean {
	return (
		a.kind === b.kind && (a.kind !== 'scalar' || (b.kind === 'scalar' && scalarId(a.value) === scalarId(b.value)))
	);
}

export interface LocalWriteCapture {
	file: TFile;
	path: string;
	ctime: number;
	property: string;
	expected: LocalSourceValue;
	target: Scalar;
}

export function assertLocalFile(plugin: JiraPlugin, capture: Pick<LocalWriteCapture, 'file' | 'path' | 'ctime'>): void {
	if (
		capture.file.path !== capture.path ||
		capture.file.stat.ctime !== capture.ctime ||
		plugin.app.vault.getFileByPath(capture.path) !== capture.file
	)
		throw new Error('note-missing-or-reused');
}

/** Run under the service's property lease; revalidate before assignment in the host transaction. */
export async function writeLocalKanbanProperty(
	plugin: JiraPlugin,
	capture: LocalWriteCapture,
	assertCurrent: () => void,
	willAssign: () => void,
): Promise<LocalSourceValue> {
	const assert = (): void => {
		assertLocalFile(plugin, capture);
		assertCurrent();
	};
	const property = noteProperty(capture.property);
	assert();
	const before = await readKanbanFrontmatter(plugin, capture.file, true);
	assert();
	if (!sameLocalSource(localSourceValue(before, capture.property), capture.expected))
		throw new Error('local-source-changed');
	await plugin.app.fileManager.processFrontMatter(capture.file, (frontmatter) => {
		assert();
		if (!sameLocalSource(localSourceValue(frontmatter, capture.property), capture.expected))
			throw new Error('local-source-changed');
		willAssign();
		frontmatter[property] = capture.target;
	});
	const persisted = await readKanbanFrontmatter(plugin, capture.file, true);
	assert();
	const observed = localSourceValue(persisted, capture.property);
	if (!sameLocalSource(observed, { kind: 'scalar', value: capture.target }))
		throw new Error('persisted-value-mismatch');
	return observed;
}
