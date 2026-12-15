import type { Completion } from '@codemirror/autocomplete';

interface MappingCompletion extends Completion {
	parent?: string;
	segments?: readonly (string | number)[];
}

export interface MappingCompletionIndex {
	options: MappingCompletion[];
	partial: boolean;
	partialRoots: readonly string[];
}

/** Only inspect own data descriptors. Completion never evaluates source or invokes a getter. */
export function mappingCompletionIndex(issue: unknown, root = 'issue'): MappingCompletionIndex {
	const options: MappingCompletion[] = [];
	let partial = false,
		visited = 0;
	const walk = (value: unknown, path: string, depth: number, segments: readonly (string | number)[]): void => {
		if (!value || typeof value !== 'object') return;
		if (depth >= 32) {
			partial = true;
			return;
		}
		for (const key of Object.keys(value)) {
			if (++visited > 50000) {
				partial = true;
				return;
			}
			const descriptor = Object.getOwnPropertyDescriptor(value, key);
			if (!descriptor || !('value' in descriptor)) continue;
			const child: unknown = descriptor.value;
			const next =
				path +
				(Array.isArray(value) && /^\d+$/.test(key)
					? `[${key}]`
					: /^[a-zA-Z_$][\w$]*$/.test(key)
						? `.${key}`
						: `[${JSON.stringify(key)}]`);
			const kind = child === null ? 'null' : Array.isArray(child) ? 'array' : typeof child;
			const childSegments = [...segments, Array.isArray(value) && /^\d+$/.test(key) ? Number(key) : key];
			const example =
				kind === 'object' || kind === 'array'
					? ''
					: ` · ${typeof child === 'string' ? JSON.stringify(child.slice(0, 60)) : String(child).slice(0, 60)}`;
			options.push({
				parent: path,
				segments: childSegments,
				label: next,
				displayLabel: `${next} · ${kind}${example}`,
				apply: next,
				type: 'property',
				detail: kind + example,
			});
			walk(child, next, depth + 1, childSegments);
			if (visited > 50000) return;
		}
	};
	walk(issue, root, 0, []);
	return { options, partial, partialRoots: partial ? [root] : [] };
}

/** Combine independent roots (for example issue and an authored data_source) without re-indexing. */
export function mergeMappingCompletionIndexes(...indexes: readonly MappingCompletionIndex[]): MappingCompletionIndex {
	return {
		options: indexes.flatMap((index) => index.options),
		partial: indexes.some((index) => index.partial),
		partialRoots: [...new Set(indexes.flatMap((index) => index.partialRoots))],
	};
}

/** Related samples are data only. Labels/apply paths are real expressions, never a fake related_data global. */
export function relatedCompletionIndex(snapshot: unknown, aliases: readonly string[]): MappingCompletionIndex {
	if (!aliases.length) return { options: [], partial: false, partialRoots: [] };
	const options: MappingCompletion[] = [{ label: 'related', type: 'variable' }];
	const indexes: MappingCompletionIndex[] = [{ options, partial: false, partialRoots: [] }];
	const own = (value: unknown, key: string): unknown =>
		value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
	const sources = own(snapshot, 'sources');
	for (const alias of aliases) {
		const argument = aliases.length === 1 ? '' : JSON.stringify(alias);
		for (const method of ['one', 'all'])
			options.push({
				label: `related.${method}(${argument})`,
				parent: 'related',
				type: 'function',
			});
		const source = own(sources, alias);
		const issues = own(source, 'issues');
		if (own(source, 'state') !== 'ready' || !Array.isArray(issues)) continue;
		const root = `related.all(${argument})`;
		indexes.push(mappingCompletionIndex(issues, root));
		if (issues.length === 1)
			indexes.push(
				mappingCompletionIndex(Object.getOwnPropertyDescriptor(issues, '0')?.value, `related.one(${argument})`),
			);
	}
	const merged = mergeMappingCompletionIndexes(...indexes);
	if (merged.options.length <= 50000) return merged;
	return {
		options: merged.options.slice(0, 50000),
		partial: true,
		partialRoots: [...new Set([...merged.partialRoots, 'related'])],
	};
}

export function mappingCompletionMatches(index: MappingCompletionIndex, prefix: string): Completion[] {
	const exact = index.options.some((option) => option.label === prefix);
	return index.options
		.filter((option) => (exact ? option.parent === prefix : option.label.startsWith(prefix)))
		.slice(0, 100);
}
