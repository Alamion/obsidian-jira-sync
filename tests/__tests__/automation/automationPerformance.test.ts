import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveHarness } from '../kanban/moveFixtures';
import { AutomationStore, automationPolicy } from '../../../src/automation/automationStore';
import { AutomationScheduler } from '../../../src/automation/scheduler';
import { FolderRefresh } from '../../../src/automation/folderRefresh';
import { PullService } from '../../../src/sync/pullService';

vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), requestUrl: vi.fn() }));
const schedulers: AutomationScheduler[] = [];
afterEach(() => {
	for (const scheduler of schedulers.splice(0)) scheduler.dispose();
	vi.restoreAllMocks();
});

function setup() {
	const h = moveHarness();
	const store = new AutomationStore(h.plugin);
	const runner = new FolderRefresh(h.plugin, store);
	// Unique canonical provenance, independent of the global connection selection.
	h.settings.connections[1].jiraUrl = 'https://other.invalid';
	const seed = (count: number, folder = '') => {
		for (let i = 0; i < count; i++) {
			const key = `LOAD-${i + 1}`;
			h.app.vault.seedFile(
				`${folder ? folder + '/' : ''}${key}.md`,
				`---\nkey: ${key}\nself: https://jira.invalid/context/rest/api/2/issue/${key}\n---\n`,
			);
		}
	};
	const rule = () => store.add(1000, { folder: '', enabled: true, cron: '* * * * *', catchUpOnResume: false }, 'UTC');
	return { ...h, store, runner, seed, rule };
}

describe('automation workload bounds (component tests; native suite verifies real pulls)', () => {
	it('reuses calendar calculations without caching mutable rules or accepting invalid in-place changes', async () => {
		const h = setup();
		await h.rule();
		const formatter = vi.spyOn(Intl, 'DateTimeFormat');
		for (let i = 0; i < 100; i++) expect(h.store.read()).not.toBeNull();
		expect(formatter).not.toHaveBeenCalled();
		const copy = h.store.read()!;
		copy.rules[0].enabled = false;
		expect(h.store.read()!.rules[0].enabled).toBe(true);
		const raw = h.settings.jiraAutomation as {
			rules: Array<{ cron: string; state: { nextSlot: { civilMinute: string } } }>;
		};
		raw.rules[0].cron = '0 9 31 FEB *';
		expect(h.store.read()).toBeNull();
		raw.rules[0].cron = '* * * * *';
		raw.rules[0].state.nextSlot.civilMinute = '2000-01-01T00:00';
		expect(h.store.read()).toBeNull();
	});
	it('runs 1000 notes across 20 rules serially and performs no file I/O or saves on idle ticks', async () => {
		const h = setup();
		h.seed(1000);
		for (let i = 0; i < 20; i++) await h.rule();
		// Isolate scheduling/scan costs; no mocked transport is claimed as native acceptance.
		const pull = vi.spyOn(PullService.prototype, 'refresh').mockResolvedValue({ kind: 'current' });
		const read = vi.spyOn(h.app.vault, 'read');
		const enumerate = vi.spyOn(h.app.vault, 'getMarkdownFiles');
		const root = vi.spyOn(h.app.vault, 'getRoot');
		const lookup = vi.spyOn(h.app.vault, 'getAbstractFileByPath');
		let now = 1000,
			concurrent = 0,
			maximum = 0;
		const scheduler = new AutomationScheduler(
			h.store,
			async (...args) => {
				maximum = Math.max(maximum, ++concurrent);
				try {
					return await h.runner.run(...args);
				} finally {
					concurrent--;
				}
			},
			() => now,
			() => 'UTC',
		);
		schedulers.push(scheduler);
		await scheduler.evaluate();
		for (now = 2000; now < 60000; now += 1000) await scheduler.evaluate();
		expect(read).not.toHaveBeenCalled();
		expect(enumerate).not.toHaveBeenCalled();
		expect(root).not.toHaveBeenCalled();
		expect(lookup).not.toHaveBeenCalled();
		const saves = vi.mocked(h.plugin.saveSettings).mock.calls.length;
		now = 61000;
		await scheduler.evaluate();
		await scheduler.idle();
		expect(maximum).toBe(1);
		expect(pull).toHaveBeenCalledTimes(20000);
		expect(read).toHaveBeenCalledTimes(20000);
		expect(enumerate).not.toHaveBeenCalled();
		expect(h.store.read()!.rules.every((r) => r.state?.lastResult?.counts.current === 1000)).toBe(true);
		expect(vi.mocked(h.plugin.saveSettings).mock.calls.length - saves).toBe(40);
		const completedReads = read.mock.calls.length,
			completedSaves = vi.mocked(h.plugin.saveSettings).mock.calls.length;
		const completedRoots = root.mock.calls.length,
			completedLookups = lookup.mock.calls.length;
		for (now = 62000; now < 120000; now += 1000) await scheduler.evaluate();
		expect(read).toHaveBeenCalledTimes(completedReads);
		expect(h.plugin.saveSettings).toHaveBeenCalledTimes(completedSaves);
		expect(root).toHaveBeenCalledTimes(completedRoots);
		expect(lookup).toHaveBeenCalledTimes(completedLookups);
		expect(h.ledger).toEqual([]);
	}, 30000);

	it('stops at the actual 10000-target limit and retains explicit incomplete accounting', async () => {
		const h = setup();
		h.seed(10003);
		const pull = vi.spyOn(PullService.prototype, 'refresh').mockResolvedValue({ kind: 'current' });
		const rule = await h.rule(),
			claim = await h.store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		const result = await h.runner.run(rule, claim, () => true);
		expect(automationPolicy.maxTargets).toBe(10000);
		expect(pull).toHaveBeenCalledTimes(10000);
		expect(result.kind).toBe('partial');
		expect(result.counts).toMatchObject({ discovered: 10003, current: 10000, unprocessed: 3 });
		expect(result.problems).toContainEqual({ reason: 'automation-target-limit' });
	}, 30000);

	it('persists only 200 details while retaining every omitted problem and skipped count', async () => {
		const h = setup();
		for (let i = 0; i < 1000; i++) h.app.vault.seedFile(`${i}.md`, `---\nkey: UNKNOWN-${i}\n---\n`);
		const rule = await h.rule(),
			claim = await h.store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		const result = await h.runner.run(rule, claim, () => true);
		await h.store.complete(rule.id, rule.revision, result, 61000);
		const saved = new AutomationStore(h.plugin).read()!.rules[0].state!.lastResult!;
		expect(saved.problems).toHaveLength(200);
		expect(saved.omittedProblems).toBe(800);
		expect(saved.counts).toMatchObject({ discovered: 1000, skipped: 1000, unprocessed: 0 });
		expect(saved.kind).toBe('partial');
		expect(h.ledger).toEqual([]);
	});

	it.each(['scan', 'pull'] as const)('yields and honors cancellation after 20 %s operations', async (phase) => {
		const h = setup();
		h.seed(1000);
		const pull = vi.spyOn(PullService.prototype, 'refresh').mockResolvedValue({ kind: 'current' });
		const read = vi.spyOn(h.app.vault, 'read');
		let active = true;
		const original = window.setTimeout.bind(window);
		const checkpoints: number[] = [];
		vi.spyOn(window, 'setTimeout').mockImplementation(((callback: () => void, delay?: number) =>
			original(() => {
				const count = phase === 'scan' ? read.mock.calls.length : pull.mock.calls.length;
				if (count) {
					checkpoints.push(count);
					active = false;
				}
				callback();
			}, delay)) as typeof window.setTimeout);
		const rule = await h.rule(),
			claim = await h.store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		const result = await h.runner.run(rule, claim, () => active);
		expect(checkpoints).toEqual([20]);
		expect(pull).toHaveBeenCalledTimes(phase === 'scan' ? 0 : 20);
		expect(result.kind).toBe('cancelled');
		expect(result.counts.unprocessed).toBe(phase === 'scan' ? 1000 : 980);
	});
});
