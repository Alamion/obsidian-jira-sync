import type { BoardConfigV2, ExactNoteIdentity, JiraMembershipV2 } from '../../interfaces/kanban';

type NoteCandidate = ExactNoteIdentity & { issueKey?: string; link?: string };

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
