// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { build } from 'esbuild';
import { runInNewContext } from 'node:vm';
import type JiraPlugin from '../../../src/main';
import type * as Transport from '../../../src/api/nodeMutationTransport';

let code: string;
beforeAll(async () => {
	const result = await build({
		entryPoints: ['src/api/nodeMutationTransport.ts'],
		bundle: true,
		write: false,
		format: 'cjs',
		target: 'es2018',
		external: ['obsidian', 'http', 'https'],
		logLevel: 'silent',
	});
	code = result.outputFiles![0].text;
});

describe('mutation adapter bundle loading boundary', () => {
	it.each([false, true])(
		'loads with desktop=%s and unavailable Node modules without dispatching',
		async (desktop) => {
			const loaded: string[] = [];
			const module = { exports: {} };
			runInNewContext(code, {
				module,
				exports: module.exports,
				require: (name: string) => {
					loaded.push(name);
					if (name === 'obsidian') return { Platform: { isDesktopApp: desktop } };
					throw new Error('Unavailable device module');
				},
			});
			expect(loaded).toEqual(['obsidian']);
			const transport = module.exports as typeof Transport;
			expect(transport.canRequestScopedMutation()).toBe(false);
			const register = vi.fn();
			await expect(
				transport.requestScopedMutation({ register } as unknown as JiraPlugin, {
					url: 'https://jira.invalid/rest/api/3/issue/BOARD-1/transitions',
					method: 'POST',
					headers: {},
				}),
			).rejects.toMatchObject({ message: 'mutation-transport-unavailable' });
			expect(register).not.toHaveBeenCalled();
			if (!desktop) expect(loaded).toEqual(['obsidian']);
			else expect(loaded.filter((name) => name !== 'obsidian').every((name) => name === 'http')).toBe(true);
		},
	);
});
