import type { KanbanDefaultsV1 } from '../../interfaces/kanban';
import type { JiraSettingsInterface } from '../../settings/default';
import { isRecord } from '../boardConfig';
import { validateKanbanDefaultsV1 } from './boardCodec';
import { readKanbanDefaults } from './settingsState';

export interface DefaultsPersistenceHost {
	settings(): JiraSettingsInterface;
	serialize<T>(operation: () => Promise<T>): Promise<T>;
	readData(): Promise<unknown>;
	writeData(snapshot: JiraSettingsInterface): Promise<void>;
	changed(): void;
}
export type DefaultsSaveResult = { kind: 'confirmed' | 'unconfirmed' | 'not-applied' | 'conflict' };
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const token = (settings: Pick<JiraSettingsInterface, 'kanbanDefaults'>): string =>
	JSON.stringify([Object.prototype.hasOwnProperty.call(settings, 'kanbanDefaults'), settings.kanbanDefaults]);

/** Shares the plugin settings queue and retains a write barrier until uncertain storage can be read. */
export class KanbanDefaultsStore {
	private pending: { expected: string; previous: KanbanDefaultsV1; next: KanbanDefaultsV1 } | null = null;
	constructor(private readonly host: DefaultsPersistenceHost) {}
	assertWritable(): void {
		if (this.pending) throw new Error('defaults-save-unconfirmed');
	}
	get unconfirmed(): boolean {
		return this.pending !== null;
	}
	capture(): string {
		this.assertWritable();
		const settings = this.host.settings();
		const state = readKanbanDefaults(
			settings.kanbanDefaults,
			Object.prototype.hasOwnProperty.call(settings, 'kanbanDefaults'),
		);
		if (state.kind !== 'ready') throw new Error(state.reason);
		return token(settings);
	}
	async save(expected: string, value: KanbanDefaultsV1): Promise<DefaultsSaveResult> {
		validateKanbanDefaultsV1(value);
		const next = copy(value);
		return this.host.serialize(async (): Promise<DefaultsSaveResult> => {
			this.assertWritable();
			if (this.capture() !== expected) throw new Error('defaults-draft-conflict');
			const settings = this.host.settings();
			const state = readKanbanDefaults(
				settings.kanbanDefaults,
				Object.prototype.hasOwnProperty.call(settings, 'kanbanDefaults'),
			);
			if (state.kind !== 'ready') throw new Error(state.reason);
			if (JSON.stringify(state.value) === JSON.stringify(next)) return { kind: 'confirmed' };
			const snapshot = copy({ ...settings, kanbanDefaults: next });
			this.pending = { expected, previous: state.value, next };
			try {
				await this.host.writeData(snapshot);
			} catch {
				/* Only a read decides whether the write landed. */
			}
			return this.refreshInsideQueue();
		});
	}
	refresh(): Promise<DefaultsSaveResult | null> {
		return this.host.serialize(async () => (this.pending ? this.refreshInsideQueue() : null));
	}
	private async refreshInsideQueue(): Promise<DefaultsSaveResult> {
		const pending = this.pending;
		if (!pending) return { kind: 'confirmed' };
		let disk: unknown;
		try {
			disk = await this.host.readData();
		} catch {
			return { kind: 'unconfirmed' };
		}
		if (disk === null) disk = {};
		if (token(this.host.settings()) !== pending.expected) return { kind: 'unconfirmed' };
		if (!isRecord(disk)) return { kind: 'unconfirmed' };
		const present = Object.prototype.hasOwnProperty.call(disk, 'kanbanDefaults');
		const state = readKanbanDefaults(disk.kanbanDefaults, present);
		if (state.kind === 'ready' && JSON.stringify(state.value) === JSON.stringify(pending.next)) {
			this.host.settings().kanbanDefaults = copy(state.value);
			this.pending = null;
			this.host.changed();
			return { kind: 'confirmed' };
		}
		if (state.kind === 'ready' && JSON.stringify(state.value) === JSON.stringify(pending.previous)) {
			this.pending = null;
			return { kind: 'not-applied' };
		}
		this.host.settings().kanbanDefaults = present
			? copy(disk.kanbanDefaults)
			: { schemaVersion: 1, presentation: {} };
		this.pending = null;
		this.host.changed();
		return { kind: 'conflict' };
	}
}
