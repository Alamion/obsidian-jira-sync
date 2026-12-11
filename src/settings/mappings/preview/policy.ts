export const previewPolicy = Object.freeze({
	sourceBytes: 65536,
	inputBytes: 2 * 1024 * 1024,
	inputDepth: 64,
	inputNodes: 100000,
	memoryBytes: 32 * 1024 * 1024,
	// Verified desktop budget: guest recursion must fail before the host stack
	// overflows; 512 KiB caused a host exception and failed runtime teardown.
	stackBytes: 64 * 1024,
	executionMs: 1000,
	watchdogMs: 3000,
	initializationMs: 5000,
	outputBytes: 256 * 1024,
	outputDepth: 32,
	outputNodes: 10000,
});
export const previewPolicyRevision = 'mapping-preview-policy-v2';
export const mappingAssistanceDelayMs = 450;
