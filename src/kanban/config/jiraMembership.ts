import type { BoardConfigV2, ExactNoteIdentity, JiraMembershipV2, NoteJiraBindingV2 } from '../../interfaces/kanban';
import type { DecodedBoardConfigV2 } from './boardCodec';

type NoteCandidate = ExactNoteIdentity & { issueKey?: string; link?: string };
const same = (a: NoteJiraBindingV2, b: NoteJiraBindingV2): boolean =>
	a.path === b.path && a.fileCtime === b.fileCtime && a.issueKey === b.issueKey && a.connectionId === b.connectionId;

export function resolveJiraMembershipV2(
	config: BoardConfigV2,
	note: NoteCandidate,
	connectionIds: readonly string[],
): JiraMembershipV2 {
	const candidates = config.jira.connectionBindings.filter((binding) => binding.path === note.path);
	if (!candidates.length) return { kind: 'ordinary' };
	if (candidates.length !== 1) return { kind: 'ambiguous', reason: 'duplicate-note-binding' };
	const binding = candidates[0];
	if (binding.fileCtime !== note.fileCtime || binding.issueKey !== note.issueKey)
		return { kind: 'unbound', reason: 'note-identity-changed' };
	const accounts = connectionIds.filter((id) => id === binding.connectionId);
	if (accounts.length !== 1)
		return { kind: accounts.length ? 'ambiguous' : 'unbound', reason: 'connection-unavailable' };
	return { kind: 'resolved', binding: { ...binding } };
}

export function mayUseLegacyInference(
	decoded: DecodedBoardConfigV2,
	evidence: { rawConfig: unknown; uniqueOrigin: boolean; currentSource: boolean },
): boolean {
	return (
		decoded.kind === 'legacy' &&
		decoded.raw === evidence.rawConfig &&
		evidence.uniqueOrigin &&
		evidence.currentSource
	);
}

export function confirmLegacyBindings(
	candidates: readonly NoteJiraBindingV2[],
	selected: readonly NoteJiraBindingV2[],
	currentNotes: readonly NoteCandidate[],
	connectionIds: readonly string[],
): NoteJiraBindingV2[] {
	const result: NoteJiraBindingV2[] = [];
	for (const selection of selected) {
		const matches = candidates.filter((candidate) => same(candidate, selection));
		const notes = currentNotes.filter(
			(note) =>
				note.path === selection.path &&
				note.fileCtime === selection.fileCtime &&
				note.issueKey === selection.issueKey,
		);
		const scope = candidates.filter(
			(candidate) =>
				candidate.connectionId === selection.connectionId && candidate.issueKey === selection.issueKey,
		);
		const paths = candidates.filter((candidate) => candidate.path === selection.path);
		if (
			matches.length !== 1 ||
			notes.length !== 1 ||
			scope.length !== 1 ||
			paths.length !== 1 ||
			connectionIds.filter((id) => id === selection.connectionId).length !== 1 ||
			result.some((item) => item.path === selection.path)
		)
			throw new Error('stale-or-ambiguous-binding-preview');
		result.push({ ...selection });
	}
	return result;
}
