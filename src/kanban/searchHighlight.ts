/** Highlight literal matches without rewriting Markdown, links, or event-owned elements. */
export function highlightCardSearch(card: HTMLElement, query: string): void {
	for (const mark of card.querySelectorAll<HTMLElement>(
		':scope > .jira-kanban-summary mark.jira-kanban-search-match, :scope > .jira-kanban-fields mark.jira-kanban-search-match',
	)) {
		const parent = mark.parentNode;
		mark.replaceWith(document.createTextNode(mark.textContent ?? ''));
		parent?.normalize();
	}
	const needle = query.trim().toLowerCase();
	if (!needle) return;
	for (const root of card.querySelectorAll<HTMLElement>(
		':scope > .jira-kanban-summary, :scope > .jira-kanban-fields',
	)) {
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
			nodes: Text[] = [];
		while (walker.nextNode()) nodes.push(walker.currentNode as Text);
		for (const node of nodes) {
			const text = node.data,
				lower = text.toLowerCase();
			let index = lower.indexOf(needle),
				start = 0;
			if (index < 0) continue;
			const fragment = document.createDocumentFragment();
			while (index >= 0) {
				fragment.append(document.createTextNode(text.slice(start, index)));
				const mark = document.createElement('mark');
				mark.className = 'jira-kanban-search-match';
				mark.textContent = text.slice(index, index + needle.length);
				fragment.append(mark);
				start = index + needle.length;
				index = lower.indexOf(needle, start);
			}
			fragment.append(document.createTextNode(text.slice(start)));
			node.replaceWith(fragment);
		}
	}
}
