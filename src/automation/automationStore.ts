import type JiraPlugin from '../main';
import { TFolder } from 'obsidian';
import type { RequestContext } from '../interfaces/kanban';
import { validJqlAdditionDraft, type JqlAdditionDraft } from '../sync/jqlAdditionConfig';
import { civilMinute, nextSlots, parseSchedule, type ScheduleSlot } from './cronSchedule';
import { isVaultConfigPath } from '../tools/filesUtils';

export const automationPolicy = {
	maxRules: 100,
	maxDetails: 200,
	maxTargets: 10000,
	yieldEvery: 20,
	tickMs: 30000,
	inactivityGapMs: 90000,
	retryAfterFallbackMs: 60000,
};
export interface AutomationClaim {
	runId: string;
	revision: number;
	slotUtc: number;
	civilMinute: string;
	claimedAtUtc: number;
	trigger: 'scheduled' | 'catch-up';
}
export interface AutomationCounts {
	created?: number;
	discovered: number;
	local: number;
	updated: number;
	current: number;
	skipped: number;
	failed: number;
	unprocessed: number;
}
export interface AutomationResult {
	runId: string;
	revision: number;
	trigger: AutomationClaim['trigger'];
	slotUtc: number;
	startedAtUtc: number;
	finishedAtUtc: number;
	kind: 'success' | 'partial' | 'failed' | 'cancelled' | 'interrupted';
	counts: AutomationCounts;
	problems: { path?: string; reason: string; connectionId?: string }[];
	omittedProblems: number;
}
export interface ScheduleState {
	scheduledRevision: number;
	timezone: string;
	evaluatedThroughUtc: number;
	nextSlot: ScheduleSlot;
	lastClaim?: AutomationClaim;
	lastAttemptAt?: number;
	lastFullSuccessAt?: number;
	lastResult?: AutomationResult;
}
export interface AutomationRule {
	jqlAddition?: JqlAdditionDraft;
	id: string;
	revision: number;
	enabled: boolean;
	folder: string;
	cron: string;
	catchUpOnResume: boolean;
	state: ScheduleState | null;
}
interface AccountCooldown extends RequestContext {
	notBeforeUtc: number;
}
export interface AutomationData {
	schemaVersion: 1;
	rules: AutomationRule[];
	accountCooldowns: AccountCooldown[];
}
type RuleChanges = Partial<Pick<AutomationRule, 'folder' | 'cron' | 'enabled' | 'catchUpOnResume' | 'jqlAddition'>>;
export type AutomationRuleInput = Pick<AutomationRule, 'folder' | 'cron' | 'enabled' | 'catchUpOnResume'> &
	Pick<RuleChanges, 'jqlAddition'>;
const blockedDispatch = new WeakSet<JiraPlugin>();
const validStoreCrons = new Set<string>();
type ObjectValue = Record<string, unknown>;
const object = (value: unknown): value is ObjectValue => !!value && typeof value === 'object' && !Array.isArray(value);
const keys = (value: ObjectValue, allowed: string[]): boolean =>
	Object.keys(value).every((key) => allowed.includes(key));
const time = (value: unknown): value is number =>
	Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 8640000000000000;
const positive = (value: unknown): value is number => time(value) && value > 0;
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 4096;
const civil = (value: unknown): value is string =>
	typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value);
const scopeKey = (scope: RequestContext): string =>
	JSON.stringify([scope.connectionId, scope.expectedBaseUrl, scope.expectedAccount, scope.apiVersion]);

export function validAutomationFolder(folder: unknown, configDir?: string): folder is string {
	return (
		typeof folder === 'string' &&
		folder.length <= 4096 &&
		(folder === '' ||
			(!/[\\:]/.test(folder) &&
				Array.from(folder).every((char) => char.charCodeAt(0) >= 32) &&
				folder.split('/').every((part) => !!part && part !== '.' && part !== '..'))) &&
		(configDir === undefined || !isVaultConfigPath({ configDir }, folder))
	);
}
function validClaim(value: unknown): value is AutomationClaim {
	return (
		object(value) &&
		keys(value, ['runId', 'revision', 'slotUtc', 'civilMinute', 'claimedAtUtc', 'trigger']) &&
		text(value.runId) &&
		positive(value.revision) &&
		time(value.slotUtc) &&
		civil(value.civilMinute) &&
		time(value.claimedAtUtc) &&
		['scheduled', 'catch-up'].includes(value.trigger as string)
	);
}
function validResult(value: unknown): value is AutomationResult {
	if (
		!object(value) ||
		!keys(value, [
			'runId',
			'revision',
			'trigger',
			'slotUtc',
			'startedAtUtc',
			'finishedAtUtc',
			'kind',
			'counts',
			'problems',
			'omittedProblems',
		]) ||
		!text(value.runId) ||
		!positive(value.revision) ||
		!['scheduled', 'catch-up'].includes(value.trigger as string) ||
		!time(value.slotUtc) ||
		!time(value.startedAtUtc) ||
		!time(value.finishedAtUtc) ||
		!['success', 'partial', 'failed', 'cancelled', 'interrupted'].includes(value.kind as string) ||
		!object(value.counts) ||
		!keys(value.counts, [
			'discovered',
			'local',
			'updated',
			'current',
			'skipped',
			'failed',
			'unprocessed',
			'created',
		]) ||
		(value.counts.created !== undefined && !time(value.counts.created)) ||
		!['discovered', 'local', 'updated', 'current', 'skipped', 'failed', 'unprocessed'].every((key) =>
			time((value.counts as ObjectValue)[key]),
		) ||
		!Array.isArray(value.problems) ||
		value.problems.length > automationPolicy.maxDetails ||
		!time(value.omittedProblems)
	)
		return false;
	const counts = value.counts as unknown as AutomationCounts;
	if (
		counts.discovered !==
		counts.local +
			counts.updated +
			counts.current +
			counts.skipped +
			counts.failed +
			counts.unprocessed +
			(counts.created ?? 0)
	)
		return false;
	if (
		value.kind === 'success' &&
		(counts.skipped || counts.failed || counts.unprocessed || value.problems.length || value.omittedProblems)
	)
		return false;
	return value.problems.every(
		(problem) =>
			object(problem) &&
			keys(problem, ['path', 'reason', 'connectionId']) &&
			text(problem.reason) &&
			(problem.path === undefined || text(problem.path)) &&
			(problem.connectionId === undefined || text(problem.connectionId)),
	);
}
function validState(value: unknown, revision: number): value is ScheduleState | null {
	if (value === null) return true;
	if (
		!object(value) ||
		!keys(value, [
			'scheduledRevision',
			'timezone',
			'evaluatedThroughUtc',
			'nextSlot',
			'lastClaim',
			'lastAttemptAt',
			'lastFullSuccessAt',
			'lastResult',
		]) ||
		value.scheduledRevision !== revision ||
		!text(value.timezone) ||
		!time(value.evaluatedThroughUtc) ||
		!object(value.nextSlot) ||
		!keys(value.nextSlot, ['atUtc', 'civilMinute']) ||
		!time(value.nextSlot.atUtc) ||
		!civil(value.nextSlot.civilMinute)
	)
		return false;
	try {
		if (civilMinute(value.nextSlot.atUtc, value.timezone) !== value.nextSlot.civilMinute) return false;
	} catch {
		return false;
	}
	return (
		(value.lastClaim === undefined || (validClaim(value.lastClaim) && value.lastClaim.revision === revision)) &&
		(value.lastAttemptAt === undefined || time(value.lastAttemptAt)) &&
		(value.lastFullSuccessAt === undefined || time(value.lastFullSuccessAt)) &&
		(value.lastResult === undefined || validResult(value.lastResult))
	);
}
export function readAutomationStore(raw: unknown): AutomationData | null {
	if (raw === undefined) return { schemaVersion: 1, rules: [], accountCooldowns: [] };
	if (
		!object(raw) ||
		!keys(raw, ['schemaVersion', 'rules', 'accountCooldowns']) ||
		raw.schemaVersion !== 1 ||
		!Array.isArray(raw.rules) ||
		raw.rules.length > automationPolicy.maxRules ||
		(raw.accountCooldowns !== undefined && !Array.isArray(raw.accountCooldowns))
	)
		return null;
	const ids = new Set<string>(),
		scopes = new Set<string>();
	for (const rule of raw.rules) {
		if (
			!object(rule) ||
			!keys(rule, ['id', 'revision', 'enabled', 'folder', 'cron', 'catchUpOnResume', 'state', 'jqlAddition']) ||
			(rule.jqlAddition !== undefined &&
				(!validJqlAdditionDraft(rule.jqlAddition) ||
					(rule.jqlAddition.enabled &&
						(!rule.jqlAddition.rows.length ||
							rule.jqlAddition.rows.some((row) => !row.jql.trim() || !row.context))))) ||
			!text(rule.id) ||
			ids.has(rule.id) ||
			!positive(rule.revision) ||
			typeof rule.enabled !== 'boolean' ||
			!validAutomationFolder(rule.folder) ||
			typeof rule.catchUpOnResume !== 'boolean' ||
			typeof rule.cron !== 'string' ||
			!validState(rule.state, rule.revision)
		)
			return null;
		try {
			// Only this pure, fixed-zone/fixed-epoch validation is memoized.
			if (!validStoreCrons.has(rule.cron)) {
				parseSchedule(rule.cron, 'UTC', 0);
				if (validStoreCrons.size >= automationPolicy.maxRules)
					validStoreCrons.delete(validStoreCrons.values().next().value!);
				validStoreCrons.add(rule.cron);
			}
		} catch {
			return null;
		}
		if (rule.enabled && rule.state === null) return null;
		ids.add(rule.id);
	}
	for (const cooldown of (raw.accountCooldowns ?? []) as unknown[]) {
		if (
			!object(cooldown) ||
			!keys(cooldown, ['connectionId', 'expectedBaseUrl', 'expectedAccount', 'apiVersion', 'notBeforeUtc']) ||
			!text(cooldown.connectionId) ||
			!text(cooldown.expectedBaseUrl) ||
			!text(cooldown.expectedAccount) ||
			!['2', '3'].includes(cooldown.apiVersion as string) ||
			!time(cooldown.notBeforeUtc)
		)
			return null;
		const key = scopeKey(cooldown as unknown as RequestContext);
		if (scopes.has(key)) return null;
		scopes.add(key);
	}
	return {
		schemaVersion: 1,
		rules: raw.rules as AutomationRule[],
		accountCooldowns: (raw.accountCooldowns ?? []) as AccountCooldown[],
	};
}

/** Every mutation re-reads validated data inside the plugin's serialized save. */
export class AutomationStore {
	get dispatchBlocked(): boolean {
		return blockedDispatch.has(this.plugin);
	}
	private setDispatchBlocked(value: boolean): void {
		if (value) blockedDispatch.add(this.plugin);
		else blockedDispatch.delete(this.plugin);
	}
	constructor(private readonly plugin: JiraPlugin) {}
	read(): AutomationData | null {
		const value = readAutomationStore(this.plugin.settings.jiraAutomation);
		return value ? (JSON.parse(JSON.stringify(value)) as AutomationData) : null;
	}
	private async update<T>(change: (data: AutomationData) => T): Promise<T> {
		let result!: T;
		let staged = false;
		try {
			await this.plugin.saveSettings((settings) => {
				const current = readAutomationStore(settings.jiraAutomation);
				if (!current) throw new Error('automation-store-unavailable');
				const draft = JSON.parse(JSON.stringify(current)) as AutomationData;
				result = change(draft);
				if (!readAutomationStore(draft)) throw new Error('automation-invalid-update');
				staged = true;
				return { jiraAutomation: draft };
			});
		} catch (error) {
			if (staged) this.setDispatchBlocked(true);
			throw error;
		}
		return result === undefined ? result! : (JSON.parse(JSON.stringify(result)) as T);
	}
	private rule(data: AutomationData, id: string, revision: number): AutomationRule {
		const rule = data.rules.find((entry) => entry.id === id);
		if (!rule || rule.revision !== revision) throw new Error('automation-rule-changed');
		return rule;
	}
	async add(
		now: number,
		input?: AutomationRuleInput,
		timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
	): Promise<AutomationRule> {
		if (!time(now)) throw new Error('invalid-schedule-range');
		return this.update((data) => {
			if (data.rules.length >= automationPolicy.maxRules) throw new Error('automation-rule-limit');
			const rule: AutomationRule = {
				id: crypto.randomUUID(),
				revision: 1,
				enabled: false,
				folder: '',
				cron: '0 9 * * *',
				catchUpOnResume: false,
				state: null,
			};
			if (input) {
				if (
					!keys(input, ['folder', 'cron', 'enabled', 'catchUpOnResume', 'jqlAddition']) ||
					!validAutomationFolder(input.folder, this.plugin.app.vault.configDir)
				)
					throw new Error('automation-invalid-update');
				const folder =
					input.folder === ''
						? this.plugin.app.vault.getRoot()
						: this.plugin.app.vault.getAbstractFileByPath(input.folder);
				if (!(folder instanceof TFolder)) throw new Error('automation-folder-missing');
				Object.assign(rule, input, { cron: parseSchedule(input.cron, timezone, now).cron });
				rule.state = {
					scheduledRevision: 1,
					timezone,
					evaluatedThroughUtc: now,
					nextSlot: nextSlots(parseSchedule(rule.cron, timezone, now), now, 1)[0],
				};
			}
			data.rules.push(rule);
			return rule;
		});
	}
	async edit(
		id: string,
		revision: number,
		changes: RuleChanges,
		now: number,
		timezone: string,
	): Promise<AutomationRule> {
		if (!keys(changes, ['folder', 'cron', 'enabled', 'catchUpOnResume', 'jqlAddition']) || !time(now))
			throw new Error('automation-invalid-update');
		return this.update((data) => {
			const rule = this.rule(data, id, revision);
			if (
				Object.entries(changes).every(([key, value]) =>
					key === 'jqlAddition'
						? JSON.stringify(rule.jqlAddition) === JSON.stringify(value)
						: rule[key as keyof RuleChanges] === value,
				)
			)
				return rule;
			const previous = rule.state;
			Object.assign(rule, changes);
			if (
				(rule.enabled || changes.folder !== undefined) &&
				!validAutomationFolder(rule.folder, this.plugin.app.vault.configDir)
			)
				throw new Error('automation-invalid-update');
			if (rule.enabled) {
				const folder =
					rule.folder === ''
						? this.plugin.app.vault.getRoot()
						: this.plugin.app.vault.getAbstractFileByPath(rule.folder);
				if (!(folder instanceof TFolder)) throw new Error('automation-folder-missing');
			}
			rule.cron = parseSchedule(rule.cron, timezone, now).cron;
			rule.revision++;
			const highWater = Math.max(now, previous?.evaluatedThroughUtc ?? 0);
			rule.state = {
				scheduledRevision: rule.revision,
				timezone,
				evaluatedThroughUtc: highWater,
				nextSlot: nextSlots(parseSchedule(rule.cron, timezone, highWater), highWater, 1)[0],
				...(previous?.lastResult ? { lastResult: previous.lastResult } : {}),
				...(previous?.lastAttemptAt !== undefined ? { lastAttemptAt: previous.lastAttemptAt } : {}),
				...(previous?.lastFullSuccessAt !== undefined ? { lastFullSuccessAt: previous.lastFullSuccessAt } : {}),
			};
			return rule;
		});
	}
	async remove(id: string, revision: number): Promise<void> {
		await this.update((data) => {
			this.rule(data, id, revision);
			data.rules = data.rules.filter((rule) => rule.id !== id);
		});
	}
	async advance(id: string, revision: number, now: number, timezone: string): Promise<void> {
		await this.update((data) => {
			const rule = this.rule(data, id, revision);
			if (!rule.enabled || !rule.state) throw new Error('automation-rule-changed');
			const through = Math.max(now, rule.state.evaluatedThroughUtc);
			rule.state = {
				...rule.state,
				timezone,
				evaluatedThroughUtc: through,
				nextSlot: nextSlots(parseSchedule(rule.cron, timezone, through), through, 1)[0],
			};
		});
	}
	async claim(
		id: string,
		revision: number,
		now: number,
		trigger: AutomationClaim['trigger'],
		timezone: string,
	): Promise<AutomationClaim> {
		return this.update((data) => {
			const rule = this.rule(data, id, revision),
				state = rule.state;
			if (
				!rule.enabled ||
				!state ||
				state.timezone !== timezone ||
				state.nextSlot.atUtc > now ||
				(state.lastClaim && state.lastResult?.runId !== state.lastClaim.runId)
			)
				throw new Error('automation-not-due');
			const claim: AutomationClaim = {
				runId: crypto.randomUUID(),
				revision,
				slotUtc: state.nextSlot.atUtc,
				civilMinute: state.nextSlot.civilMinute,
				claimedAtUtc: now,
				trigger,
			};
			const through = Math.max(now, state.evaluatedThroughUtc);
			state.lastClaim = claim;
			state.lastAttemptAt = now;
			state.evaluatedThroughUtc = through;
			state.nextSlot = nextSlots(parseSchedule(rule.cron, timezone, through), through, 1, claim.civilMinute)[0];
			return claim;
		});
	}
	async complete(id: string, revision: number, result: AutomationResult, now: number): Promise<void> {
		await this.update((data) => {
			const rule = this.rule(data, id, revision),
				state = rule.state;
			if (
				!state ||
				state.lastClaim?.runId !== result.runId ||
				result.revision !== revision ||
				!validResult(result)
			)
				throw new Error('automation-rule-changed');
			state.lastResult = result;
			if (result.kind === 'success') state.lastFullSuccessAt = result.finishedAtUtc;
			const through = Math.max(now, state.evaluatedThroughUtc);
			state.evaluatedThroughUtc = through;
			state.nextSlot = nextSlots(
				parseSchedule(rule.cron, state.timezone, through),
				through,
				1,
				state.lastClaim.civilMinute,
			)[0];
		});
	}
	notBefore(scope: RequestContext): number {
		const data = this.read();
		if (!data) throw new Error('automation-store-unavailable');
		return data.accountCooldowns.find((entry) => scopeKey(entry) === scopeKey(scope))?.notBeforeUtc ?? 0;
	}
	async cooldown(scope: RequestContext, notBeforeUtc: number): Promise<void> {
		try {
			await this.update((data) => {
				const existing = data.accountCooldowns.find((entry) => scopeKey(entry) === scopeKey(scope));
				if (existing) existing.notBeforeUtc = Math.max(existing.notBeforeUtc, notBeforeUtc);
				else
					data.accountCooldowns.push({
						connectionId: scope.connectionId,
						expectedBaseUrl: scope.expectedBaseUrl,
						expectedAccount: scope.expectedAccount,
						apiVersion: scope.apiVersion,
						notBeforeUtc,
					});
			});
			this.setDispatchBlocked(false);
		} catch (error) {
			this.setDispatchBlocked(true);
			throw error;
		}
	}
}
