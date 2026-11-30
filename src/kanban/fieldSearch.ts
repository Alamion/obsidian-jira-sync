import type { Workspace } from 'obsidian';
import { fieldSearchQuery, type FieldSearch } from './fieldPresentation';

export async function openFieldSearch(workspace: Workspace, search: FieldSearch): Promise<boolean> {
	const query = fieldSearchQuery(search);
	if (!query) return false;
	const leaf = workspace.getLeavesOfType('search')[0] ?? workspace.getLeftLeaf(true);
	if (!leaf) return false;
	const previous = leaf.getViewState();
	await leaf.setViewState({
		type: 'search',
		active: true,
		state: { ...(previous.type === 'search' ? previous.state : {}), query },
	});
	const state = leaf.getViewState();
	if (state.type !== 'search' || state.state?.query !== query) return false;
	await workspace.revealLeaf(leaf);
	return true;
}
