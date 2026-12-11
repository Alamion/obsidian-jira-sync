import type JiraPlugin from '../../main';
import type { LocalStagePropertyRegistryV1 } from '../../interfaces/kanban';
import type { FieldMappingSettingsInterface } from '../../settings/default';
import { obsidianJiraFieldMappings } from '../../default/obsidianJiraFieldsMapping';
import { normalizeProperty } from '../boardConfig';
import { LocalStageRegistry } from '../config/localStageRegistry';
import { readPendingKanbanEntries } from '../pendingSyncStore';

export interface StagePropertyOwner {
	basePath: string;
	viewId: string;
}
export function ownershipProperty(value: string): string {
	const property = normalizeProperty(value);
	if (!property.startsWith('note.') || ['__proto__', 'constructor', 'prototype'].includes(property.slice(5)))
		throw new Error('field-read-only');
	return property;
}
export class PropertyOwnershipCoordinator {
	private readonly registry: LocalStageRegistry;
	private readonly tails = new Map<string, Promise<void>>();
	private disposed = false;
	private policyTail: Promise<void> = Promise.resolve();
	private noteMutation = false;
	get noteMutationActive(): boolean {
		return this.noteMutation;
	}
	async withNoteMutation<T>(operation: () => Promise<T>): Promise<T> {
		return this.withPolicyProperties([], async () => {
			this.noteMutation = true;
			try {
				await Promise.all([...this.tails.values()]);
				this.state();
				return await operation();
			} finally {
				this.noteMutation = false;
			}
		});
	}
	constructor(readonly plugin: JiraPlugin) {
		this.registry = new LocalStageRegistry(plugin);
		plugin.register(() => {
			this.disposed = true;
		});
	}
	state(): LocalStagePropertyRegistryV1 {
		if (this.disposed) throw new Error('ownership-disposed');
		const state = this.registry.read();
		if (state.kind !== 'ready') throw new Error(state.reason);
		return state.registry;
	}
	/** Fixed sorted acquisition order; callers release before any remote network work. */
	async withProperties<T>(properties: readonly string[], operation: () => Promise<T> | T): Promise<T> {
		if (this.disposed) throw new Error('ownership-disposed');
		if (this.noteMutation) throw new Error('note-action-busy');
		const releases: Array<() => void> = [];
		try {
			for (const property of [...new Set(properties.map(ownershipProperty))].sort()) {
				const previous = this.tails.get(property) ?? Promise.resolve();
				let release!: () => void;
				const done = new Promise<void>((resolve) => {
					release = resolve;
				});
				const tail = previous.then(() => done);
				this.tails.set(property, tail);
				releases.push(() => {
					release();
					if (this.tails.get(property) === tail) this.tails.delete(property);
				});
				await previous;
				if (this.disposed) throw new Error('ownership-disposed');
				if (this.noteMutation) throw new Error('note-action-busy');
			}
			return await operation();
		} finally {
			releases.reverse().forEach((release) => release());
		}
	}
	/** Freeze registry/mapping policy across a whole normal-sync commit, including converter side effects. */
	private async withPolicyProperties<T>(properties: readonly string[], operation: () => Promise<T> | T): Promise<T> {
		const previous = this.policyTail;
		let release!: () => void;
		const done = new Promise<void>((resolve) => {
			release = resolve;
		});
		this.policyTail = previous.then(() => done);
		await previous;
		try {
			return await this.withProperties(properties, operation);
		} finally {
			release();
		}
	}
	async withSyncWrite<T>(properties: readonly string[], operation: () => Promise<T>): Promise<T> {
		return this.withPolicyProperties(properties, async () => {
			this.state();
			return operation();
		});
	}
	private mappedProperties(settings: FieldMappingSettingsInterface = this.plugin.settings.fieldMapping): string[] {
		return [
			...new Set(
				[
					...Object.keys(obsidianJiraFieldMappings),
					...Object.keys(settings.fieldMappings),
					...Object.keys(settings.fieldMappingsStrings),
				].map((key) => ownershipProperty(`note.${key}`)),
			),
		];
	}
	private assertUnmapped(property: string): void {
		if (this.mappedProperties().includes(property)) throw new Error('property-mapping-conflict');
	}
	private assertNoPending(property: string): void {
		if (
			readPendingKanbanEntries(this.plugin.settings.pendingKanbanSync).some((entry) =>
				[entry.localProperty, entry.statusProperty].some((key) => ownershipProperty(key) === property),
			)
		)
			throw new Error('property-pending-conflict');
	}
	async reserve(property: string, owner: StagePropertyOwner, assertScope: () => void = () => {}): Promise<void> {
		const name = ownershipProperty(property),
			captured = { ...owner };
		await this.withPolicyProperties([name], async () => {
			assertScope();
			this.state();
			this.assertUnmapped(name);
			this.assertNoPending(name);
			await this.registry.change((registry) => {
				assertScope();
				this.state();
				this.assertUnmapped(name);
				this.assertNoPending(name);
				const owners = registry.properties[name] ?? [];
				if (!owners.some((entry) => entry.basePath === captured.basePath && entry.viewId === captured.viewId))
					registry.properties[name] = [...owners, captured];
			});
		});
	}
	async release(property: string, owner: StagePropertyOwner, assertScope: () => void = () => {}): Promise<void> {
		const name = ownershipProperty(property),
			captured = { ...owner };
		await this.withPolicyProperties([name], async () => {
			assertScope();
			this.state();
			await this.registry.change((registry) => {
				assertScope();
				this.state();
				const remaining = (registry.properties[name] ?? []).filter(
					(entry) => entry.basePath !== captured.basePath || entry.viewId !== captured.viewId,
				);
				if (remaining.length) registry.properties[name] = remaining;
				else delete registry.properties[name];
			});
		});
	}
	assertLocalWrite(property: string, owner: StagePropertyOwner): void {
		const name = ownershipProperty(property),
			registry = this.state();
		if (
			!registry.properties[name]?.some(
				(entry) => entry.basePath === owner.basePath && entry.viewId === owner.viewId,
			)
		)
			throw new Error('local-property-not-owned');
		this.assertUnmapped(name);
		this.assertNoPending(name);
	}
	assertJiraWrite(properties: readonly string[]): void {
		const registry = this.state();
		if (properties.some((property) => !!registry.properties[ownershipProperty(property)]?.length))
			throw new Error('property-reserved-local');
	}
	syncMappingConflicts(): string[] {
		const registry = this.state();
		return this.mappedProperties().filter((property) => registry.properties[property]?.length);
	}
	async applyMappings(next: FieldMappingSettingsInterface, assertCurrent: () => void = () => {}): Promise<void> {
		const captured = {
			...next,
			fieldMappings: { ...next.fieldMappings },
			fieldMappingsStrings: JSON.parse(
				JSON.stringify(next.fieldMappingsStrings),
			) as FieldMappingSettingsInterface['fieldMappingsStrings'],
		};
		const properties = [...this.mappedProperties(), ...this.mappedProperties(captured)];
		await this.withPolicyProperties(properties, async () => {
			const assert = (): void => {
				assertCurrent();
				const registry = this.state();
				if (this.mappedProperties(captured).some((property) => registry.properties[property]?.length))
					throw new Error('property-mapping-conflict');
			};
			assert();
			await this.plugin.saveSettings(() => {
				assert();
				return { fieldMapping: captured };
			});
		});
	}
	async withJiraDispatch<T>(properties: readonly string[], persist: () => Promise<T>): Promise<T> {
		return this.withProperties(properties, async () => {
			this.assertJiraWrite(properties);
			return persist();
		});
	}
}
const owners = new WeakMap<JiraPlugin, PropertyOwnershipCoordinator>();
export function getPropertyOwnership(plugin: JiraPlugin): PropertyOwnershipCoordinator {
	let owner = owners.get(plugin);
	if (!owner) {
		owner = new PropertyOwnershipCoordinator(plugin);
		owners.set(plugin, owner);
	}
	return owner;
}
