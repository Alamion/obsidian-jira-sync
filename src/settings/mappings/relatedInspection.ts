import type { RelatedSnapshotV1 } from '../../interfaces/relatedIssueMapping';

export function relatedSnapshotMatches(snapshot: RelatedSnapshotV1, aliases: readonly string[]): boolean {
	return (
		Object.keys(snapshot.sources).length === aliases.length &&
		aliases.every((alias) => Object.prototype.hasOwnProperty.call(snapshot.sources, alias))
	);
}

/** Source selection is explicit; stale/missing related data never falls back to main data. */
export function relatedInspectionValue(selection: string, main: unknown, snapshot?: RelatedSnapshotV1): unknown {
	if (selection === 'main') return main;
	if (selection === 'related') return snapshot;
	if (!selection.startsWith('source:')) return undefined;
	const alias = selection.slice(7);
	return snapshot && Object.prototype.hasOwnProperty.call(snapshot.sources, alias)
		? snapshot.sources[alias]
		: undefined;
}
