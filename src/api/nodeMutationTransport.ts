import { Platform } from 'obsidian';
import type JiraPlugin from '../main';
import { nodeMutationRequest, type MutationRequest, type MutationResponse } from './nodeMutationRequest';

export class MutationTransportUnavailableError extends Error {
	constructor() {
		super('mutation-transport-unavailable');
	}
}

interface TransportState {
	disposed: boolean;
	controllers: Set<AbortController>;
}
const owners = new WeakMap<JiraPlugin, TransportState>();

export function canRequestScopedMutation(): boolean {
	if (!Platform.isDesktopApp || typeof require !== 'function') return false;
	try {
		// eslint-disable-next-line @typescript-eslint/no-require-imports -- Node capability checks must follow the desktop guard.
		return typeof require('http').request === 'function' && typeof require('https').request === 'function';
	} catch {
		return false;
	}
}

function transportState(plugin: JiraPlugin): TransportState {
	let state = owners.get(plugin);
	if (!state) {
		state = { disposed: false, controllers: new Set() };
		owners.set(plugin, state);
		const owned = state;
		plugin.register(() => {
			owned.disposed = true;
			for (const controller of owned.controllers) controller.abort();
			owned.controllers.clear();
		});
	}
	return state;
}

export function initializeScopedMutationTransport(plugin: JiraPlugin): void {
	transportState(plugin);
}

export async function requestScopedMutation(plugin: JiraPlugin, params: MutationRequest): Promise<MutationResponse> {
	if (!canRequestScopedMutation()) throw new MutationTransportUnavailableError();
	const state = transportState(plugin);
	if (state.disposed) throw new MutationTransportUnavailableError();
	const controller = new AbortController();
	state.controllers.add(controller);
	try {
		return await nodeMutationRequest(params, { signal: controller.signal });
	} finally {
		state.controllers.delete(controller);
	}
}
