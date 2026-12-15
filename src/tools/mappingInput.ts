/** Shared plain-input boundary for runtime/guest preparation. No getter/toJSON execution. */
export function copyMappingInput(
	value: unknown,
	limits: { inputNodes: number; inputDepth: number; inputBytes: number },
): unknown {
	const encoder = new TextEncoder();
	let nodes = 0,
		bytes = 0;
	const seen = new Set<object>();
	const copy = (value: unknown, depth: number): unknown => {
		if (++nodes > limits.inputNodes || depth > limits.inputDepth) throw new Error('input-limit');
		if (value === undefined || value === null || typeof value === 'boolean') return value;
		if (typeof value === 'string' || typeof value === 'number') {
			if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('input-type');
			bytes += encoder.encode(JSON.stringify(value)).length;
			if (bytes > limits.inputBytes) throw new Error('input-limit');
			return value;
		}
		if (typeof value !== 'object' || seen.has(value)) throw new Error('input-type');
		const array = Array.isArray(value),
			prototype = Object.getPrototypeOf(value);
		if (prototype !== null && prototype !== Object.prototype && !(array && prototype === Array.prototype))
			throw new Error('input-type');
		seen.add(value);
		const entries: [string, unknown][] = [];
		for (const key of Object.keys(value)) {
			const descriptor = Object.getOwnPropertyDescriptor(value, key);
			if (!descriptor || !('value' in descriptor)) throw new Error('input-type');
			bytes += encoder.encode(JSON.stringify(key)).length + 4;
			if (bytes > limits.inputBytes || (array && key !== String(entries.length))) throw new Error('input-limit');
			entries.push([key, copy(descriptor.value, depth + 1)]);
		}
		seen.delete(value);
		if (array && entries.length !== value.length) throw new Error('input-type');
		return array ? entries.map(([, item]) => item) : Object.fromEntries(entries);
	};
	const result = copy(value, 0);
	if (encoder.encode(JSON.stringify(result)).length > limits.inputBytes) throw new Error('input-limit');
	return result;
}
