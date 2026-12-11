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

export function mappingCompletionMatches(index: MappingCompletionIndex, prefix: string): Completion[] {
	const exact = index.options.some((option) => option.label === prefix);
	return index.options
		.filter((option) => (exact ? option.parent === prefix : option.label.startsWith(prefix)))
		.slice(0, 100);
}
