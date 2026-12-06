/** Normalize only one unambiguous future Retry-After; malformed metadata is not fatal. */
export function retryAfterTimestamp(headers: Record<string, string> | undefined, now: number): number | undefined {
	try {
		const entries = Object.entries(headers ?? {}).filter(([name]) => name.toLowerCase() === 'retry-after');
		if (entries.length !== 1 || typeof entries[0][1] !== 'string') return undefined;
		const value = entries[0][1].trim();
		const delta = /^\d+$/.test(value);
		const at = delta
			? now + Number(value) * 1000
			: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d\d [A-Z][a-z]{2} \d{4} \d\d:\d\d:\d\d GMT$/.test(value)
				? Date.parse(value)
				: NaN;
		if (!Number.isSafeInteger(at) || at <= now || at > 8640000000000000) return undefined;
		return delta || new Date(at).toUTCString() === value ? at : undefined;
	} catch {
		return undefined;
	}
}
