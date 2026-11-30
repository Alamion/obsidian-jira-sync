// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createV2FixtureScenario, generateFixtures } from '../../e2e/fixtures/board/generate.mjs';
import { parse } from 'yaml';

describe('V2 preparation fixtures', () => {
	it('is deterministic and covers mixed notes without inferring Jira membership', () => {
		const scenario = createV2FixtureScenario();
		expect(scenario).toEqual(createV2FixtureScenario());
		expect(scenario.cards).toHaveLength(429);
		expect(new Set(scenario.cards.map((card) => card.status)).size).toBe(20);
		expect(scenario.views).toHaveLength(2);
		expect(scenario.cards.some((card) => card.binding === null && card.key === 'V2-1')).toBe(true);
		expect(scenario.cards.some((card) => card.binding === null && card.link)).toBe(true);
		expect(scenario.cards.some((card) => card.hidden && card.parent)).toBe(true);
		expect(scenario.registries.map((entry) => entry.kind)).toEqual(['absent', 'malformed', 'future', 'unreadable']);
		expect(scenario.localFault).toMatchObject({ persisted: true, readbackFails: true, jiraJournal: false });
		expect(scenario.unknownConfig.schemaVersion).toBe(999);
		expect(scenario.columnIdsByProperty['note.stage']).toEqual(scenario.columnIdsByProperty['note.status']);
		expect(scenario.routing).toHaveLength(4);
		expect(scenario.history).toHaveLength(240);
	});
	it('emits V2 data alongside, not instead of, legacy fault fixtures', async () => {
		const scratch = await mkdtemp(join(tmpdir(), 'kanban-v2-fixtures-'));
		try {
			const manifest = await generateFixtures(scratch);
			expect(manifest.datasets['v2-mixed'].count).toBe(429);
			expect(manifest.datasets['transport-fixtures'].count).toBe(24);
			const emitted = JSON.parse(await readFile(join(scratch, 'v2-scenarios.json'), 'utf8'));
			expect(emitted).toEqual(createV2FixtureScenario());
			const base = parse(await readFile(join(scratch, 'v2-mixed.base'), 'utf8'));
			expect(base.views).toHaveLength(2);
			expect(base.views.map((view: { groupBy: { property: string } }) => view.groupBy.property)).toEqual([
				'status',
				'stage',
			]);
			expect(await readFile(join(scratch, 'v2-mixed-cards/card-001.md'), 'utf8')).toContain('stage:');
		} finally {
			await rm(scratch, { recursive: true, force: true });
		}
	});
});
