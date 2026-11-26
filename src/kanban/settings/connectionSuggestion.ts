export interface SuggestionConnection {
	connectionId: string;
	jiraUrl?: string;
}
/** Compile configured base URLs once; suggestions never establish operational membership. */
export function connectionSuggester(
	connections: readonly SuggestionConnection[],
): (frontmatter: Record<string, unknown>, issueKey: string) => string | undefined {
	const cache = new WeakMap<Record<string, unknown>, { input: string; result: string | undefined }>();
	const bases = connections.flatMap((connection) => {
		try {
			const url = new URL(connection.jiraUrl ?? '');
			return ['http:', 'https:'].includes(url.protocol)
				? [{ id: connection.connectionId, origin: url.origin, path: url.pathname.replace(/\/$/, '') }]
				: [];
		} catch {
			return [];
		}
	});
	return (frontmatter, issueKey) => {
		const input = JSON.stringify([
			issueKey,
			...['self', 'link', 'openLink'].map((key) =>
				typeof frontmatter[key] === 'string' ? frontmatter[key] : null,
			),
		]);
		const cached = cache.get(frontmatter);
		if (cached?.input === input) return cached.result;
		const matches = new Set<string>();
		for (const key of ['self', 'link', 'openLink']) {
			const raw = frontmatter[key];
			if (typeof raw !== 'string') continue;
			const candidate = raw.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/)?.[1] ?? raw;
			try {
				const url = new URL(candidate);
				if (url.username || url.password || !issueKey) continue;
				for (const base of bases) {
					if (url.origin !== base.origin || !url.pathname.startsWith(base.path + '/')) continue;
					const suffix = url.pathname.slice(base.path.length);
					if (
						suffix === `/browse/${issueKey}` ||
						(/^\/rest\/api\/[^/]+\/issue\/[^/]+$/.test(suffix) &&
							(suffix.split('/').pop() === issueKey || /^\d+$/.test(suffix.split('/').pop()!)))
					)
						matches.add(base.id);
				}
			} catch {
				/* Invalid or non-web metadata is not evidence. */
			}
		}
		const result = matches.size === 1 ? [...matches][0] : undefined;
		cache.set(frontmatter, { input, result });
		return result;
	};
}
