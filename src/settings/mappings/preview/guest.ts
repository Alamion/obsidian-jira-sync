import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import type { QuickJSWASMModule } from 'quickjs-emscripten-core';
import { previewPolicy } from './policy';
import type { PreviewResult } from './protocol';

declare const __HELPER_SOURCE__: string;
export const policy = previewPolicy;
let engine: Promise<QuickJSWASMModule> | undefined;
const encoder = new TextEncoder();
const initialization = () =>
	(engine ??= import('@jitl/quickjs-singlefile-browser-release-sync').then(({ default: variant }) =>
		newQuickJSWASMModuleFromVariant(variant),
	));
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
  const byteLength = text => {
    if(text.length > ${policy.outputBytes}) throw new Error("PROBE_OUTPUT_LIMIT");
    let size = 0;
    for(let i=0;i<text.length;i++) {
      const code=text.charCodeAt(i);
      if(code<128) size++;
      else if(code<2048) size+=2;
      else if(code>=55296 && code<=56319 && text.charCodeAt(i+1)>=56320 && text.charCodeAt(i+1)<=57343) {size+=4;i++;}
      else size+=3;
    }
    return size;
  };
  let count = 0, bytes = 0;
  const visit = (value, depth) => {
    if (++count > ${policy.outputNodes} || depth > ${policy.outputDepth}) throw new Error("PROBE_OUTPUT_LIMIT");
    const type = typeof value;
    if (type === "undefined") return {kind:"undefined"};
    if (value === null) return {kind:"null"};
    if (type === "number" && !isFinite(value)) throw new Error("PROBE_UNSUPPORTED_OUTPUT_NONFINITE");
    if (type !== "object") {
      if (!["string","boolean","number"].includes(type)) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
      bytes += byteLength(stringify(value));
      if (bytes > ${policy.outputBytes}) throw new Error("PROBE_OUTPUT_LIMIT");
      return {kind:type,value};
    }
    if (seen.has(value)) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
    const proto = prototype(value);
    if (proto !== null && proto !== plainPrototype && proto !== arrayPrototype)
      throw new Error("PROBE_UNSUPPORTED_OUTPUT");
    seen.add(value);
    const fields = descriptors(value);
    if (isArray(value) && fields.length.value > ${policy.outputNodes}) throw new Error("PROBE_OUTPUT_LIMIT");
    const list = [];
    for (const key of keys(fields)) {
      if (isArray(value) && key === "length") continue;
      if (!fields[key].enumerable) continue;
      if (!("value" in fields[key])) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
      if (isArray(value) && key !== String(list.length)) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
      bytes += byteLength(stringify(key));
      if (bytes > ${policy.outputBytes}) throw new Error("PROBE_OUTPUT_LIMIT");
      list.push([key, visit(fields[key].value, depth+1)]);
    }
    if (isArray(value) && list.length !== fields.length.value) throw new Error("PROBE_UNSUPPORTED_OUTPUT");
    seen.delete(value);
    return {kind:isArray(value)?"array":"object",value:list};
  };
  return value => {
    const encoded = stringify(visit(value,0));
    if (byteLength(encoded) > ${policy.outputBytes}) throw new Error("PROBE_OUTPUT_LIMIT");
    return encoded;
  };
})()`;

export async function runGuest(request: {
	source?: string;
	normalizedSource?: string;
	direction?: string;
	input?: Record<string, unknown>;
}): Promise<PreviewResult> {
	const source = request.normalizedSource ?? request.source ?? '';
	const inputText = JSON.stringify(request.input ?? {});
	if (
		encoder.encode(source).length > policy.sourceBytes + (request.normalizedSource === undefined ? 0 : 32) ||
		encoder.encode(inputText).length > policy.inputBytes
	)
		return { status: 'unsupported-input' };
	const module = await initialization();
	const runtime = module.newRuntime();
	runtime.setMemoryLimit(policy.memoryBytes);
	runtime.setMaxStackSize(policy.stackBytes);
	const started = performance.now();
	let interrupted = false;
	runtime.setInterruptHandler(() => (interrupted = performance.now() - started > policy.executionMs));
	const vm = runtime.newContext();
	const evalChecked = (code: string) => {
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
		vm.setProp(vm.global, '__bodyMode', request.normalizedSource === undefined ? vm.false : vm.true);
		const direction = request.direction === 'toJira' ? 'toJira' : 'fromJira';
		const value = evalChecked(`(() => {
			const input = JSON.parse(__inputText);
			const serialize = __serialize;
			const issue = input.issue, value = input.value, data_source = input.data_source || {};
			const api_version = input.api_version || "3";
			const context = Object.assign({}, __helpers, {JSON,Math,Date,String,Number,Boolean,Array,Object});
			const params = ${JSON.stringify(direction === 'toJira' ? ['value', 'api_version', 'data_source'] : ['issue', 'api_version', 'data_source'])};
			const evaluation = ${direction === 'fromJira' ? 'input.related ? __helpers.createRelatedEvaluation(input.related) : undefined' : 'undefined'};
			if (evaluation) params.push("related");
			const result = __bodyMode
				? Function(...params, "context", "with(context) { " + __source + " }")
				: eval("(" + __source + "\\n)");
			const args = [${direction === 'toJira' ? 'value, api_version, data_source' : 'issue, api_version, data_source'}];
			if (evaluation) args.push(evaluation.context);
			${request.normalizedSource === undefined ? '' : 'args.push(context);'}
			try {
				const output = typeof result === "function" ? result.apply(context, args) : result;
				if (evaluation) evaluation.assertComplete();
				return JSON.stringify({output: JSON.parse(serialize(output)), trace: evaluation?.trace()});
			} catch (error) {
				const trace = evaluation?.trace();
				if (trace?.failure) return JSON.stringify({relatedFailure: trace.failure, trace});
				throw error;
			}
		})()`);
		try {
			const text = vm.getString(value);
			if (encoder.encode(text).length > policy.outputBytes) return { status: 'output-limit' };
			const result = JSON.parse(text);
			return {
				status: result.relatedFailure ? 'related-error' : 'success',
				...result,
				elapsedMs: performance.now() - started,
			};
		} finally {
			value.dispose();
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Guest expression failed';
		const status = interrupted
			? 'timeout'
			: /out of memory/i.test(message)
				? 'memory-limit'
				: /PROBE_OUTPUT_LIMIT/.test(message)
					? 'output-limit'
					: /PROBE_UNSUPPORTED_OUTPUT/.test(message)
						? 'unsupported-output'
						: 'expression-error';
		return { status, diagnostic: message.slice(0, 500), elapsedMs: performance.now() - started };
	} finally {
		vm.dispose();
		runtime.dispose();
	}
}
