import {
	AutomationStore,
	automationPolicy,
	type AutomationClaim,
	type AutomationResult,
	type AutomationRule,
} from './automationStore';

export type AutomationRunner = (
	rule: AutomationRule,
	claim: AutomationClaim,
	active: () => boolean,
) => Promise<AutomationResult>;
export interface AutomationProgress {
	ruleId: string;
	processed: number;
	total: number;
}
export class AutomationScheduler {
	problem: string | null = null;
	progress: AutomationProgress | null = null;
	private lastEvaluatedAt: number | undefined;
	private disposed = false;
	private evaluating: Promise<void> | null = null;
	private draining: Promise<void> | null = null;
	private readonly queue: { rule: AutomationRule; claim: AutomationClaim }[] = [];
	private readonly reserved = new Set<string>();
	constructor(
		readonly store: AutomationStore,
		private readonly run: AutomationRunner,
		private readonly now: () => number = Date.now,
		private readonly timezone: () => string = () => Intl.DateTimeFormat().resolvedOptions().timeZone,
	) {}
	dispose(): void {
		this.disposed = true;
		this.queue.length = 0;
	}
	evaluate(): Promise<void> {
		if (this.disposed) return Promise.resolve();
		if (this.evaluating) return this.evaluating;
		const evaluation = this.due().catch(() => {
			this.problem = 'automation-persistence-failed';
		});
		this.evaluating = evaluation.finally(() => {
			this.evaluating = null;
		});
		return this.evaluating;
	}
	private async due(): Promise<void> {
		const now = this.now(),
			timezone = this.timezone();
		const startup = this.lastEvaluatedAt === undefined;
		const inactivity = startup || now - this.lastEvaluatedAt! >= automationPolicy.inactivityGapMs;
		this.lastEvaluatedAt = now;
		if (this.store.dispatchBlocked) {
			this.problem = 'automation-cooldown-save-failed';
			return;
		}
		const data = this.store.read();
		if (!data) {
			this.problem = 'automation-store-unavailable';
			return;
		}
		this.problem = null;
		for (const rule of data.rules) {
			if (this.disposed) return;
			if (!rule.enabled || !rule.state || this.reserved.has(rule.id)) continue;
			const state = rule.state;
			if (startup && state.lastClaim && state.lastResult?.runId !== state.lastClaim.runId) {
				await this.store.complete(
					rule.id,
					rule.revision,
					emptyAutomationResult(state.lastClaim, now, 'interrupted'),
					now,
				);
				continue;
			}
			if (state.timezone !== timezone) {
				await this.store.advance(rule.id, rule.revision, now, timezone);
				continue;
			}
			if (state.nextSlot.atUtc > now || now < state.evaluatedThroughUtc) continue;
			const missed = inactivity && state.nextSlot.atUtc < now;
			if (missed && !rule.catchUpOnResume) {
				await this.store.advance(rule.id, rule.revision, now, timezone);
				continue;
			}
			const claim = await this.store.claim(
				rule.id,
				rule.revision,
				now,
				missed ? 'catch-up' : 'scheduled',
				timezone,
			);
			this.reserved.add(rule.id);
			this.queue.push({ rule, claim });
		}
		if (!this.draining && this.queue.length) {
			this.draining = this.drain().finally(() => {
				this.draining = null;
			});
		}
	}
	private active(rule: AutomationRule): boolean {
		if (this.disposed || this.problem || this.store.dispatchBlocked) return false;
		const current = this.store.read()?.rules.find((entry) => entry.id === rule.id);
		return !!current?.enabled && current.revision === rule.revision;
	}
	private async drain(): Promise<void> {
		while (!this.disposed && !this.problem && this.queue.length) {
			const work = this.queue.shift()!;
			try {
				if (!this.active(work.rule)) continue;
				let result: AutomationResult;
				try {
					result = await this.run(work.rule, work.claim, () => this.active(work.rule));
				} catch {
					if (this.store.dispatchBlocked) {
						this.problem = 'automation-cooldown-save-failed';
						return;
					}
					result = emptyAutomationResult(work.claim, this.now(), 'failed');
					result.problems.push({ reason: 'automation-run-failed' });
				}
				if (this.active(work.rule))
					await this.store.complete(work.rule.id, work.rule.revision, result, this.now());
			} catch {
				this.problem = 'automation-persistence-failed';
			} finally {
				this.reserved.delete(work.rule.id);
				this.progress = null;
			}
		}
	}
	async idle(): Promise<void> {
		await this.evaluating;
		await this.draining;
	}
}

export function emptyAutomationResult(
	claim: AutomationClaim,
	now: number,
	kind: AutomationResult['kind'],
): AutomationResult {
	return {
		runId: claim.runId,
		revision: claim.revision,
		trigger: claim.trigger,
		slotUtc: claim.slotUtc,
		startedAtUtc: claim.claimedAtUtc,
		finishedAtUtc: now,
		kind,
		counts: { discovered: 0, local: 0, updated: 0, current: 0, skipped: 0, failed: 0, unprocessed: 0 },
		problems: [],
		omittedProblems: 0,
	};
}
