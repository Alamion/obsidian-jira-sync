import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = readFileSync(new URL('../../check-version.js', import.meta.url), 'utf8');
function runGate({ files, diff = '', failDiff = false }) {
	const commands = [];
	const output = [];
	let code;
	const exit = Symbol('exit');
	try {
		runInNewContext(source, {
			require: () => ({
				execSync(command) {
					commands.push(command);
					if (command.includes('--name-only')) return files.join('\n');
					if (failDiff) throw new Error('synthetic git failure');
					return diff;
				},
			}),
			console: { log: (message) => output.push(message), error: (message) => output.push(message) },
			process: {
				exit(value) {
					code = value;
					throw exit;
				},
			},
		});
	} catch (error) {
		if (error !== exit) throw error;
	}
	return { code, output, commands };
}
test('version gate keeps rejecting code without a manifest version change', () => {
	assert.equal(runGate({ files: ['src/main.ts'] }).code, 1);
	assert.equal(runGate({ files: ['src/main.ts', 'manifest.json'], diff: '+ "name": "new"' }).code, 1);
	assert.equal(runGate({ files: ['src/main.ts', 'manifest.json'], diff: '+ "version": "1.9.1"' }).code, 0);
});
test('version gate fails closed when Git cannot read the staged manifest diff', () => {
	const result = runGate({ files: ['src/main.ts', 'manifest.json'], failDiff: true });
	assert.equal(result.code, 1);
	assert.ok(result.output.some((line) => line.includes('Unable to verify')));
});
test('version gate rejects unchanged version context and formatting-only version edits', () => {
	const files = ['src/main.ts', 'manifest.json'];
	assert.equal(runGate({ files, diff: ' "version": "1.9.0",\n- "minAppVersion": "1.10.1"\n+ "minAppVersion": "1.12.7"' }).code, 1);
	assert.equal(runGate({ files, diff: '- "version": "1.9.0",\n+  "version": "1.9.0",' }).code, 1);
	assert.equal(runGate({ files, diff: '- "version": "1.9.0",\n+ "version": "1.10.0",' }).code, 0);
});
