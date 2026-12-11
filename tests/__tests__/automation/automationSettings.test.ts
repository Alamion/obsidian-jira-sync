import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutomationSettingsComponent } from '../../../src/settings/components/AutomationSettingsComponent';
import type { SettingsComponentProps } from '../../../src/interfaces/settingsTypes';

vi.mock('../../../src/localization/translator', () => ({
	useTranslations: () => ({ t: (key: string, values?: object) => key + (values ? JSON.stringify(values) : '') }),
}));
vi.mock('obsidian', async (original) => {
	const base = await original<typeof import('obsidian')>();
	return {
		...base,
		SearchComponent: class extends base.TextComponent {
			constructor(container: HTMLElement) {
				super();
				container.append(this.inputEl);
			}
			onChange(callback: (value: string) => void) {
				this.inputEl.addEventListener('input', () => callback(this.inputEl.value));
				return this;
			}
		},
		Setting: class extends base.Setting {
			addToggle() {
				return this;
			}
			addExtraButton() {
				return this;
			}
		},
	};
});

const components: AutomationSettingsComponent[] = [];
afterEach(() => {
	components.splice(0).forEach((component) => component.hide());
	vi.useRealTimers();
	document.body.replaceChildren();
});
function setup(result: object | null) {
	vi.useFakeTimers();
	const rule = {
		id: 'rule',
		revision: 1,
		folder: 'Issues',
		cron: '0 9 * * *',
		enabled: false,
		state: { lastAttemptAt: 1000, lastFullSuccessAt: 900, lastResult: result },
	};
	const component = new AutomationSettingsComponent({
		app: {},
		plugin: { automation: { store: { read: () => ({ rules: [rule] }) }, scheduler: {} } },
	} as unknown as SettingsComponentProps);
	const container = document.createElement('div');
	document.body.append(container);
	component.render(container);
	components.push(component);
	return { container, rule };
}
const result = {
	kind: 'partial',
	finishedAtUtc: 1100,
	counts: { updated: 3, current: 2, skipped: 4, failed: 1, unprocessed: 5, local: 6 },
	problems: [] as { reason: string; path: string }[],
	omittedProblems: 0,
};
describe('saved automation result summary', () => {
	it('keeps Add outside a named keyboard-focusable rule inventory', () => {
		const { container } = setup(null);
		const list = container.querySelector<HTMLElement>('.jira-automation-rule-list')!;
		expect(list.tabIndex).toBe(0);
		expect(list.getAttribute('role')).toBe('region');
		expect(list.getAttribute('aria-label')).toBe('automation.title');
		expect(container.querySelector('[data-action="automation-add"]')?.closest('.jira-automation-rule-list')).toBeNull();
		expect(list.querySelectorAll('.jira-automation-rule')).toHaveLength(1);
	});
	it('shows persisted status counts without expanding details or opening a modal', () => {
		const { container } = setup(result);
		const summary = container.querySelector('.jira-automation-result-counts')!;
		expect(summary.closest('.jira-automation-rule')).not.toBeNull();
		expect(summary.closest('details')).toBeNull();
		expect(summary.textContent).toContain('"kind":"automation.kinds.partial"');
		for (const [key, count] of Object.entries(result.counts))
			expect(summary.textContent).toContain(`"${key}":${count}`);
		expect(container.querySelector('details')).toBeNull();
	});
	it('keeps problem details optional while counts remain visible and refresh with the last result', () => {
		const { container, rule } = setup({ ...result, problems: [{ path: 'Issues/a.md', reason: 'mapping-failed' }] });
		expect(container.querySelector('details')?.open).toBe(false);
		expect(container.querySelector('.jira-automation-result-counts')?.closest('details')).toBeNull();
		rule.state.lastResult = { ...result, kind: 'success', counts: { ...result.counts, updated: 8 } };
		vi.advanceTimersByTime(1000);
		expect(container.querySelectorAll('.jira-automation-result-counts')).toHaveLength(1);
		expect(container.querySelector('.jira-automation-result-counts')?.textContent).toContain('"updated":8');
		expect(container.querySelector('details')).toBeNull();
	});
	it('does not invent zero statistics before the first attempt', () => {
		const { container } = setup(null);
		expect(container.querySelector('.jira-automation-result-counts')).toBeNull();
		expect(container.textContent).toContain('automation.no-runs');
	});
	it('filters long details locally by path or translated reason, with an empty state and reset', () => {
		const { container } = setup({
			...result,
			problems: [
				{ path: 'Issues/Alpha.md', reason: 'mapping-failed' },
				{ path: 'Issues/Beta.md', reason: 'locally-modified' },
			],
		});
		const viewport = container.querySelector<HTMLElement>('.jira-automation-details-list')!;
		expect(viewport.tabIndex).toBe(0);
		expect(viewport.classList.contains('jira-copyable')).toBe(true);
		const input = container.querySelector<HTMLInputElement>('input')!;
		const filter = (value: string) => {
			input.value = value;
			input.dispatchEvent(new Event('input'));
		};
		filter('ALPHA');
		expect([...viewport.querySelectorAll('li')].filter((item) => !item.hidden)).toHaveLength(1);
		filter('locally-modified');
		expect([...viewport.querySelectorAll('li')].filter((item) => !item.hidden)[0].textContent).toContain('Beta');
		filter('no such path');
		expect(viewport.querySelector<HTMLElement>('[role="status"]')!.hidden).toBe(false);
		filter('');
		expect([...viewport.querySelectorAll('li')].every((item) => !item.hidden)).toBe(true);
		expect(viewport.querySelector<HTMLElement>('[role="status"]')!.hidden).toBe(true);
	});
});
