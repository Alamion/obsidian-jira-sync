import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';

export const policy = Object.freeze({
	sourceBytes: 65536,
	inputBytes: 2 * 1024 * 1024,
	memoryBytes: 32 * 1024 * 1024,
	stackBytes: 512 * 1024,
	executionMs: 1000,
	outputBytes: 256 * 1024,
	outputDepth: 32,
	outputNodes: 10000,
});
let engine;
const encoder = new TextEncoder();
const initialization = () => (engine ??= newQuickJSWASMModuleFromVariant(variant));
export const initializeGuest = () => initialization().then(() => true);

// Trusted bootstrap runs in the guest too: no native callbacks or guest object dumps.
const serializeSource = `(() => {
  const stringify = JSON.stringify.bind(JSON);
  const keys = Object.keys.bind(Object);
  const isArray = Array.isArray.bind(Array);
  const isFinite = Number.isFinite.bind(Number);
  const descriptors = Object.getOwnPropertyDescriptors.bind(Object);
  const prototype = Object.getPrototypeOf.bind(Object);
  const plainPrototype = Object.prototype, arrayPrototype = Array.prototype;
  const seen = new Set();
  let count = 0, bytes = 0;
  const visit = (value, depth) => {
    if (++count > 10000 || depth > 32) throw new Error("PROBE_OUTPUT_LIMIT");
    const type = typeof value;
    if (type === "undefined") return {kind:"undefined"};
    if (value === null) return {kind:"null"};
    if (type === "number" && !isFinite(value)) return {kind:"non-finite",value:String(value)};
    if (type !== "object") {
      if (!["string","boolean","number"].includes(type)) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
      bytes += stringify(value).length;
      if (bytes > 131072) throw new Error("PROBE_OUTPUT_LIMIT");
      return {kind:type,value};
    }
    if (seen.has(value)) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
    const proto = prototype(value);
    if (proto !== null && proto !== plainPrototype && proto !== arrayPrototype)
      throw new Error("PROBE_UNSUPPORTED_OUTPUT");
    seen.add(value);
    const fields = descriptors(value);
    const list = [];
    for (const key of keys(fields)) {
      if (isArray(value) && key === "length") continue;
      if (!fields[key].enumerable) continue;
      if (!("value" in fields[key])) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
      bytes += key.length;
      if (bytes > 131072) throw new Error("PROBE_OUTPUT_LIMIT");
      list.push([key, visit(fields[key].value, depth+1)]);
    }
    seen.delete(value);
    return {kind:isArray(value)?"array":"object",value:list};
  };
  return value => {
    const encoded = stringify(visit(value,0));
    if (encoded.length > 131072) throw new Error("PROBE_OUTPUT_LIMIT");
    return encoded;
  };
})()`;

export async function runGuest(request) {
	const source = request.source ?? '';
	const inputText = JSON.stringify(request.input ?? {});
	if (encoder.encode(source).length > policy.sourceBytes || encoder.encode(inputText).length > policy.inputBytes)
		return { status: 'unsupported-input' };
	const module = await initialization();
	const runtime = module.newRuntime();
	runtime.setMemoryLimit(policy.memoryBytes);
	runtime.setMaxStackSize(policy.stackBytes);
	const started = performance.now();
	let interrupted = false;
	runtime.setInterruptHandler(() => (interrupted = performance.now() - started > policy.executionMs));
	const vm = runtime.newContext();
	const evalChecked = (code) => {
		const result = vm.evalCode(code);
		if (result.error) {
			// Error conversion also stays in guest; bound the copied primitive string.
			let message = 'Guest expression failed';
			try {
				const handle = vm.getProp(result.error, 'message');
				try {
					if (vm.typeof(handle) === 'string') {
						const length = vm.getProp(handle, 'length');
						try {
							if (vm.getNumber(length) <= 1000) message = vm.getString(handle);
						} finally {
							length.dispose();
						}
					}
				} finally {
					handle.dispose();
				}
			} finally {
				result.error.dispose();
			}
			throw new Error(message);
		}
		return result.value;
	};
	try {
		evalChecked(`globalThis.console = Object.freeze({error(){},warn(){},log(){}}); ${__HELPER_SOURCE__}
			Object.assign(globalThis, __helpers);
			globalThis.__serialize = ${serializeSource};`).dispose();
		// Copies are plain guest data; only selected argument values enter the guest.
		const payload = vm.newString(inputText);
		vm.setProp(vm.global, '__inputText', payload);
		payload.dispose();
		const sourceHandle = vm.newString(source);
		vm.setProp(vm.global, '__source', sourceHandle);
		sourceHandle.dispose();
		const direction = request.direction === 'toJira' ? 'toJira' : 'fromJira';
		const value = evalChecked(`(() => {
			const input = JSON.parse(__inputText);
			const serialize = __serialize;
			const issue = input.issue, value = input.value, data_source = input.data_source || {};
			const api_version = input.api_version || "3";
			const result = eval("(" + __source + "\\n)");
			const output = typeof result === "function"
				? result(${direction === 'toJira' ? 'value, api_version' : 'issue, api_version, data_source'})
				: result;
			return serialize(output);
		})()`);
		try {
			const text = vm.getString(value);
			if (encoder.encode(text).length > policy.outputBytes) return { status: 'output-limit' };
			return { status: 'success', output: JSON.parse(text), elapsedMs: performance.now() - started };
		} finally {
			value.dispose();
		}
	} catch (error) {
		const message = String(error.message);
		const status = interrupted
			? 'timeout'
			: /out of memory/i.test(message)
				? 'memory-limit'
				: /PROBE_OUTPUT_LIMIT/.test(message)
					? 'output-limit'
					: /PROBE_UNSUPPORTED_OUTPUT/.test(message)
						? 'unsupported-output'
						: 'expression-error';
		return { status, message: message.slice(0, 500), elapsedMs: performance.now() - started };
	} finally {
		vm.dispose();
		runtime.dispose();
	}
}
