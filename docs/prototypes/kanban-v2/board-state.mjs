export function createPlacement(cards) {
	return {
		columns: Object.fromEntries(cards.map((card) => [card.id, card.column])),
		order: cards.map((card) => card.id),
	};
}

export function orderedCards(cards, placement, column) {
	const byId = new Map(cards.map((card) => [card.id, card]));
	return placement.order.filter((id) => placement.columns[id] === column && byId.has(id)).map((id) => byId.get(id));
}

export function placeCard(placement, cards, id, column, beforeId = null) {
	if (!cards.some((card) => card.id === id) || beforeId === id) return false;
	if (beforeId !== null && (!cards.some((card) => card.id === beforeId) || placement.columns[beforeId] !== column))
		return false;
	const order = placement.order.filter((value) => value !== id);
	const index = beforeId === null ? order.length : order.indexOf(beforeId);
	if (index < 0) return false;
	order.splice(index, 0, id);
	placement.columns[id] = column;
	placement.order = order;
	return true;
}

export function isCollapsed(column, matchCount, query) {
	return column.collapsed || (query.trim().length > 0 && matchCount === 0);
}

export function duplicateNote(card, id) {
	return {
		id,
		kind: 'note',
		column: card.column,
		title: `${card.title} — копия`,
		tags: [...(card.tags ?? [])],
		person: 'Я',
		description: card.description ?? '',
	};
}
