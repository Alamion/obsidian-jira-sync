import type { BoardConfigV2, CardSnapshot, NoteJiraBindingV2 } from '../../interfaces/kanban';

export interface BindingReviewRow {
	path: string;
	issueKey: string;
	card?: CardSnapshot;
	binding?: NoteJiraBindingV2;
	status: 'unbound' | 'confirmed' | 'review' | 'outside';
}
export const bindingKeyValid = (key: string): boolean => /^[A-Z][A-Z0-9_]*-\d+$/.test(key);
export function bindingReviewRows(
	cards: readonly CardSnapshot[],
	bindings: readonly NoteJiraBindingV2[],
	connectionIds: readonly string[],
): BindingReviewRow[] {
	const byPath = new Map<string, NoteJiraBindingV2[]>(),
		scoped = new Map<string, number>(),
		connections = new Map<string, number>();
	for (const id of connectionIds) connections.set(id, (connections.get(id) ?? 0) + 1);
	for (const binding of bindings) {
		const at = byPath.get(binding.path) ?? [];
		at.push(binding);
		byPath.set(binding.path, at);
		const key = JSON.stringify([binding.connectionId, binding.issueKey]);
		scoped.set(key, (scoped.get(key) ?? 0) + 1);
	}
	const result: BindingReviewRow[] = [],
		seen = new Set<string>();
	for (const card of cards) {
		seen.add(card.filePath);
		const matches = byPath.get(card.filePath) ?? [];
		if (!bindingKeyValid(card.issueKey) && !matches.length) continue;
		const binding = matches.length === 1 ? matches[0] : undefined;
		const exact =
			!!binding &&
			binding.fileCtime === card.fileCtime &&
			binding.issueKey === card.issueKey &&
			connections.get(binding.connectionId) === 1 &&
			scoped.get(JSON.stringify([binding.connectionId, binding.issueKey])) === 1;
		result.push({
			path: card.filePath,
			issueKey: card.issueKey,
			card,
			binding,
			status: matches.length ? (exact ? 'confirmed' : 'review') : 'unbound',
		});
	}
	for (const [path, matches] of byPath)
		if (!seen.has(path))
			result.push({
				path,
				issueKey: matches[0].issueKey,
				binding: matches.length === 1 ? matches[0] : undefined,
				status: 'outside',
			});
	return result;
}
export function confirmReviewBinding(
	draft: BoardConfigV2,
	row: BindingReviewRow,
	connectionId: string,
	connectionIds: readonly string[],
): void {
	if (
		!row.card ||
		!bindingKeyValid(row.card.issueKey) ||
		connectionIds.filter((id) => id === connectionId).length !== 1
	)
		throw new Error('binding-unavailable');
	if (
		draft.jira.connectionBindings.some(
			(binding) =>
				binding.path !== row.path &&
				binding.connectionId === connectionId &&
				binding.issueKey === row.card!.issueKey,
		)
	)
		throw new Error('binding-duplicate');
	draft.jira.connectionBindings = draft.jira.connectionBindings.filter((binding) => binding.path !== row.path);
	draft.jira.connectionBindings.push({
		path: row.path,
		fileCtime: row.card.fileCtime,
		issueKey: row.card.issueKey,
		connectionId,
	});
}
export function removeReviewBinding(draft: BoardConfigV2, path: string): void {
	draft.jira.connectionBindings = draft.jira.connectionBindings.filter((binding) => binding.path !== path);
}
