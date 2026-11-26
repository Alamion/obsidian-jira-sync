import { describe, expect, it } from 'vitest';
import {
	readKanbanDefaults,
	readLocalStageRegistry,
	readMigrationBackups,
} from '../../../src/kanban/config/settingsState';

describe('V2 persisted settings state', () => {
	it('treats genuinely absent legacy stores as independent empty supported versions', () => {
		expect(readKanbanDefaults(undefined, false)).toMatchObject({
			kind: 'ready',
			value: { schemaVersion: 1, presentation: {} },
		});
		const first = readLocalStageRegistry(undefined, false),
			second = readLocalStageRegistry(undefined, false);
		expect(first).toEqual({ kind: 'ready', registry: { schemaVersion: 1, properties: {} } });
		if (first.kind === 'ready') first.registry.properties['note.stage'] = [];
		expect(second).toEqual({ kind: 'ready', registry: { schemaVersion: 1, properties: {} } });
		expect(readMigrationBackups(undefined, false)).toMatchObject({
			kind: 'ready',
			value: { schemaVersion: 1, entries: [] },
		});
	});
	it.each([
		null,
		undefined,
		{},
		'{broken',
		{ schemaVersion: 99, properties: { opaque: true } },
		{ schemaVersion: 1, properties: {}, extension: 42 },
	])('preserves a present unreadable registry as unavailable: %j', (raw) => {
		expect(readLocalStageRegistry(raw, true)).toMatchObject({ kind: 'unavailable', raw });
	});
	it('validates normalized note-property owners and returns detached copies', () => {
		const raw = {
			schemaVersion: 1,
			properties: { 'note.stage': [{ basePath: 'boards/Work.base', viewId: 'view-a' }] },
		};
		const state = readLocalStageRegistry(raw, true);
		expect(state).toEqual({ kind: 'ready', registry: raw });
		if (state.kind === 'ready') state.registry.properties['note.stage'][0].viewId = 'changed';
		expect(raw.properties['note.stage'][0].viewId).toBe('view-a');
		for (const property of ['stage', 'file.name', 'formula.stage', 'note.__proto__']) {
			expect(
				readLocalStageRegistry(
					{ schemaVersion: 1, properties: { [property]: raw.properties['note.stage'] } },
					true,
				).kind,
			).toBe('unavailable');
		}
		for (const basePath of ['../A.base', '/A.base', 'A.md', 'boards//A.base']) {
			expect(
				readLocalStageRegistry(
					{ schemaVersion: 1, properties: { 'note.stage': [{ basePath, viewId: 'a' }] } },
					true,
				).kind,
			).toBe('unavailable');
		}
		expect(
			readLocalStageRegistry(
				{
					schemaVersion: 1,
					properties: { 'note.stage': [raw.properties['note.stage'][0], raw.properties['note.stage'][0]] },
				},
				true,
			).kind,
		).toBe('unavailable');
	});
	it('rejects unknown or operational defaults and opaque backups without modifying raw data', () => {
		const defaults = {
			schemaVersion: 1,
			presentation: { columnWidth: 280 },
			connectionBindings: [{ secret: 'not implemented' }],
		};
		expect(readKanbanDefaults(defaults, true)).toMatchObject({ kind: 'unavailable', raw: defaults });
		const backups = { schemaVersion: 9, entries: [{ opaque: true }] };
		expect(readMigrationBackups(backups, true)).toMatchObject({ kind: 'unavailable', raw: backups });
	});
});
