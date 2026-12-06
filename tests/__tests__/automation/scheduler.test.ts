import { describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian';
import { AutomationStore, type AutomationResult } from '../../../src/automation/automationStore';
import { AutomationScheduler } from '../../../src/automation/scheduler';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';

async function setup(catchUpOnResume = false) {
	let now = 1000,
		timezone = 'UTC';
	const plugin = {
		app: new App(),
		settings: structuredClone(DEFAULT_SETTINGS),
		saveSettings: vi.fn(async (update: (settings: any) => any) => {
			plugin.settings = { ...plugin.settings, ...update(plugin.settings) };
		}),
	};
	const store = new AutomationStore(plugin as any);
	const initial = await store.add(now);
	const rule = await store.edit(initial.id, 1, { enabled: true, cron: '* * * * *', catchUpOnResume }, now, 'UTC');
	const run = vi.fn(
		async (_rule, claim, _active): Promise<AutomationResult> => ({
			runId: claim.runId,
			revision: claim.revision,
			trigger: claim.trigger,
			slotUtc: claim.slotUtc,
			startedAtUtc: now,
			finishedAtUtc: now,
			kind: 'success',
			counts: { discovered: 0, local: 0, updated: 0, current: 0, skipped: 0, failed: 0, unprocessed: 0 },
			problems: [],
			omittedProblems: 0,
		}),
	);
	const scheduler = new AutomationScheduler(
		store,
		run,
		() => now,
		() => timezone,
	);
	await scheduler.evaluate();
	return {
		store,
		plugin,
		rule,
		run,
		scheduler,
		at: (value: number) => {
			now = value;
		},
		inZone: (value: string) => {
			timezone = value;
		},
	};
}
describe('plugin-owned durable due scheduler', () => {
	it('does not turn a partial result into a new full-success timestamp', async () => {
		const h = await setup(false);
		h.at(61000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		const original = h.run.getMockImplementation()!;
		h.run.mockImplementation(async (...args) => ({
			...(await original(...args)),
			kind: 'partial',
			counts: { discovered: 1, local: 0, updated: 0, current: 0, failed: 0, skipped: 1, unprocessed: 0 },
			problems: [{ reason: 'account-cooldown' }],
		}));
		h.at(121000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.store.read()!.rules[0].state).toMatchObject({
			lastAttemptAt: 121000,
			lastFullSuccessAt: 61000,
			lastResult: { kind: 'partial' },
		});
	});
	it('rebases a live timezone change and keeps completed UTC slots consumed after a backward clock jump', async () => {
		const h = await setup(false);
		h.at(61000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		h.inZone('Europe/Berlin');
		h.at(30000);
		await h.scheduler.evaluate();
		expect(h.store.read()!.rules[0].state).toMatchObject({ timezone: 'Europe/Berlin', evaluatedThroughUtc: 61000 });
		h.at(60000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalledTimes(1);
		h.at(121000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalledTimes(2);
		expect(h.run.mock.calls[1][1].slotUtc).toBe(120000);
	});
	it('drains 20 durable claims serially without losing queued work on inactivity', async () => {
		const h = await setup(true);
		for (let i = 1; i < 20; i++) {
			const rule = await h.store.add(1000);
			await h.store.edit(
				rule.id,
				rule.revision,
				{ enabled: true, cron: '* * * * *', catchUpOnResume: true },
				1000,
				'UTC',
			);
		}
		let release!: () => void;
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const original = h.run.getMockImplementation()!;
		let concurrency = 0,
			maximum = 0;
		h.run.mockImplementation(async (...args) => {
			maximum = Math.max(maximum, ++concurrency);
			await held;
			const result = await original(...args);
			concurrency--;
			return result;
		});
		h.at(61000);
		await h.scheduler.evaluate();
		expect(h.store.read()!.rules.every((rule) => !!rule.state?.lastClaim)).toBe(true);
		expect(h.run).toHaveBeenCalledTimes(1);
		h.at(361000);
		await h.scheduler.evaluate();
		release();
		await h.scheduler.idle();
		expect(maximum).toBe(1);
		expect(h.run).toHaveBeenCalledTimes(20);
		expect(new Set(h.run.mock.calls.map((call) => call[1].runId)).size).toBe(20);
		expect(h.store.read()!.rules.every((rule) => rule.state!.nextSlot.atUtc > 361000)).toBe(true);
	});

	it.each(['disable', 'delete', 'edit'] as const)(
		'drops stale queued work after %s without duplicate replay',
		async (change) => {
			const h = await setup(true);
			const next = await h.store.add(1000);
			const second = await h.store.edit(next.id, 1, { enabled: true, cron: '* * * * *' }, 1000, 'UTC');
			let release!: () => void;
			const original = h.run.getMockImplementation()!;
			h.run.mockImplementation(async (...args) => {
				await new Promise<void>((resolve) => {
					release = resolve;
				});
				return original(...args);
			});
			h.at(61000);
			await h.scheduler.evaluate();
			if (change === 'delete') await h.store.remove(second.id, second.revision);
			else
				await h.store.edit(
					second.id,
					second.revision,
					change === 'disable' ? { enabled: false } : { cron: '*/2 * * * *' },
					61000,
					'UTC',
				);
			release();
			await h.scheduler.idle();
			expect(h.run).toHaveBeenCalledTimes(1);
		},
	);

	it('halts all queued dispatch on a completion save failure until reload', async () => {
		const h = await setup();
		const next = await h.store.add(1000);
		await h.store.edit(next.id, 1, { enabled: true, cron: '* * * * *' }, 1000, 'UTC');
		const original = h.run.getMockImplementation()!;
		h.run.mockImplementation(async (...args) => {
			h.plugin.saveSettings.mockImplementationOnce(async (update) => {
				update(h.plugin.settings);
				throw new Error('lost save acknowledgement');
			});
			return original(...args);
		});
		h.at(61000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalledTimes(1);
		expect(h.store.dispatchBlocked).toBe(true);
		h.at(121000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalledTimes(1);
	});
	it.each([30000, 45000, 60000])('runs ordinary due on %dms heartbeats even when catch-up is off', async (step) => {
		const h = await setup(false);
		h.at(1000 + step);
		await h.scheduler.evaluate();
		h.at(1000 + 2 * step);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalled();
		expect(h.run.mock.calls[0][1].trigger).toBe('scheduled');
	});

	it.each([
		[89999, 1],
		[90000, 0],
	])('classifies heartbeat gap %dms correctly', async (gap, expected) => {
		const h = await setup(false);
		h.at(1000 + gap);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalledTimes(expected);
	});

	it('focus without a long heartbeat gap does not suppress due work', async () => {
		const h = await setup(false);
		h.at(40000);
		await h.scheduler.evaluate();
		h.at(61000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).toHaveBeenCalledTimes(1);
	});

	it.each([false, true])('coalesces cold-start/inactivity work with catch-up=%s', async (catchUp) => {
		const h = await setup(catchUp);
		h.at(3600000);
		const restarted = new AutomationScheduler(
			h.store,
			h.run,
			() => 3600000,
			() => 'UTC',
		);
		await restarted.evaluate();
		await restarted.idle();
		expect(h.run).toHaveBeenCalledTimes(catchUp ? 1 : 0);
		if (catchUp) expect(h.run.mock.calls[0][1].trigger).toBe('catch-up');
		expect(h.store.read()!.rules[0].state!.nextSlot.atUtc).toBeGreaterThan(3600000);
	});

	it('treats a slot exactly at startup now as ordinary due', async () => {
		const h = await setup(false);
		const restarted = new AutomationScheduler(
			h.store,
			h.run,
			() => 60000,
			() => 'UTC',
		);
		await restarted.evaluate();
		await restarted.idle();
		expect(h.run.mock.calls[0][1].trigger).toBe('scheduled');
	});

	it('saves claim before running and never runs after save failure', async () => {
		const h = await setup();
		h.plugin.saveSettings.mockRejectedValueOnce(new Error('disk'));
		h.at(61000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		expect(h.run).not.toHaveBeenCalled();
		expect(h.scheduler.problem).toBe('automation-persistence-failed');
	});

	it('updates heartbeat while busy, never duplicates a rule and coalesces long runs', async () => {
		const h = await setup();
		let release!: () => void;
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const original = h.run.getMockImplementation()!;
		h.run.mockImplementation(async (...args) => {
			await held;
			return original(...args);
		});
		h.at(61000);
		await h.scheduler.evaluate();
		h.at(91000);
		await h.scheduler.evaluate();
		h.at(121000);
		await h.scheduler.evaluate();
		expect(h.run).toHaveBeenCalledTimes(1);
		release();
		await h.scheduler.idle();
		expect(h.store.read()!.rules[0].state!.nextSlot.atUtc).toBe(180000);
	});

	it('invalidates an in-flight intent after rule edit or unload', async () => {
		const h = await setup();
		let active!: () => boolean, release!: () => void;
		const original = h.run.getMockImplementation()!;
		h.run.mockImplementation(async (...args) => {
			active = args[2];
			await new Promise<void>((resolve) => {
				release = resolve;
			});
			return original(...args);
		});
		h.at(61000);
		await h.scheduler.evaluate();
		expect(active()).toBe(true);
		await h.store.edit(h.rule.id, h.rule.revision, { enabled: false }, 61000, 'UTC');
		expect(active()).toBe(false);
		h.scheduler.dispose();
		expect(active()).toBe(false);
		release();
		await h.scheduler.idle();
		expect(h.store.read()!.rules[0].enabled).toBe(false);
	});

	it('marks an unfinished durable claim interrupted instead of replaying it', async () => {
		const h = await setup(true);
		await h.store.claim(h.rule.id, h.rule.revision, 60000, 'scheduled', 'UTC');
		const restarted = new AutomationScheduler(
			h.store,
			h.run,
			() => 61000,
			() => 'UTC',
		);
		await restarted.evaluate();
		await restarted.idle();
		expect(h.run).not.toHaveBeenCalled();
		expect(h.store.read()!.rules[0].state!.lastResult?.kind).toBe('interrupted');
	});

	it('rebases a timezone change and does not roll UTC watermark backwards', async () => {
		const h = await setup();
		h.at(61000);
		await h.scheduler.evaluate();
		await h.scheduler.idle();
		const changed = new AutomationScheduler(
			h.store,
			h.run,
			() => 30000,
			() => 'Europe/Berlin',
		);
		await changed.evaluate();
		await changed.idle();
		const state = h.store.read()!.rules[0].state!;
		expect(state.timezone).toBe('Europe/Berlin');
		expect(state.evaluatedThroughUtc).toBeGreaterThanOrEqual(61000);
		expect(h.run).toHaveBeenCalledTimes(1);
	});
});
