import { vi } from 'vitest';

vi.mock('../../src/api/nodeMutationTransport', async (original) => {
	const transport = await original<typeof import('../../src/api/nodeMutationTransport')>();
	const { requestUrl } = await import('obsidian');
	return {
		...transport,
		initializeScopedMutationTransport: vi.fn(),
		canRequestScopedMutation: vi.fn(() => true),
		requestScopedMutation: vi.fn(
			(_plugin: unknown, params: import('../../src/api/nodeMutationRequest').MutationRequest) =>
				requestUrl(params),
		),
	};
});

vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(cb, 0));
vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
