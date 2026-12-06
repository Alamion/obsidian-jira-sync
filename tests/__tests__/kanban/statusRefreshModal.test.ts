import { App } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatusRefreshModal } from '../../../src/kanban/StatusRefreshModal';
import type { StatusRefreshResult, StatusRefreshTarget } from '../../../src/kanban/statusRefresh';

vi.mock('../../../src/localization/translator', () => ({
	useTranslations: () => ({
		t: (key: string, values: Record<string, unknown> = {}) => key + ' ' + Object.values(values).join(' '),
	}),
}));
vi.mock('obsidian', async (original) => {
	const host = await original<typeof import('obsidian')>();
	const element = (el: HTMLElement): HTMLElement =>
		Object.assign(el, {
			createEl(tag: string, options: { text?: string; cls?: string } = {}) {
				const child = element(document.createElement(tag));
				child.textContent = options.text ?? '';
				child.className = options.cls ?? '';
				el.append(child);
				return child;
			},
			createDiv(cls?: string) {
				return this.createEl('div', { cls });
			},
		});
	return {
		...host,
		Modal: class extends host.Modal {
			modalEl = document.createElement('div');
			constructor(app: App) {
				super(app);
				element(this.contentEl);
			}
			setTitle() {}
		},
		Setting: class extends host.Setting {
			addToggle(callback: (toggle: import('obsidian').ToggleComponent) => unknown): this {
				const toggleEl = document.createElement('input');
				toggleEl.type = 'checkbox';
				this.controlEl.append(toggleEl);
				const toggle = {
					toggleEl,
					setValue(value: boolean) {
						toggleEl.checked = value;
						return this;
					},
					setDisabled(value: boolean) {
						toggleEl.disabled = value;
						return this;
					},
					onChange(changed: (value: boolean) => void) {
						toggleEl.addEventListener('change', () => changed(toggleEl.checked));
						return this;
					},
				};
				callback(toggle as unknown as import('obsidian').ToggleComponent);
				return this;
			}
			addButton(callback: (button: import('obsidian').ButtonComponent) => unknown): this {
				callback(new host.ButtonComponent(this.controlEl));
				return this;
			}
			addDropdown(callback: (dropdown: import('obsidian').DropdownComponent) => unknown): this {
				callback(new host.DropdownComponent(this.controlEl));
				return this;
			}
			addSearch(callback: (search: import('obsidian').SearchComponent) => unknown): this {
				const inputEl = document.createElement('input');
				this.controlEl.append(inputEl);
				const search = {
					inputEl,
					setPlaceholder(value: string) {
						inputEl.placeholder = value;
						return this;
					},
					onChange(changed: (value: string) => void) {
						inputEl.addEventListener('input', () => changed(inputEl.value));
						return this;
					},
				};
				callback(search as import('obsidian').SearchComponent);
				return this;
			}
		},
	};
});

const modals: StatusRefreshModal[] = [];
afterEach(() => {
	modals.splice(0).forEach((modal) => modal.onClose());
});
const targets: StatusRefreshTarget[] = Array.from({ length: 500 }, (_, index) => ({
	path: `notes/Task ${index}.md`,
	fileCtime: index + 1,
	ref: { issueKey: `DEMO-${index}`, connectionId: 'demo' } as StatusRefreshTarget['ref'],
}));
const result = (target: StatusRefreshTarget, index: number): StatusRefreshResult => ({
	path: target.path,
	kind: [4, 207, 498].includes(index) ? 'failed' : index % 2 ? 'current' : 'updated',
	reason: [4, 207, 498].includes(index) ? 'mapping-failed' : undefined,
});
function setup(
	scope: 'all' | 'status',
	refresh = vi.fn(async (target: StatusRefreshTarget) => result(target, targets.indexOf(target))),
	testTargets = targets,
	preferences?: { onlyChanged: boolean; save(value: boolean): Promise<void> },
) {
	const finished = vi.fn();
	const modal = new StatusRefreshModal(new App(), testTargets, refresh, vi.fn(), scope, finished, preferences);
	modals.push(modal);
	modal.onOpen();
	const select = (value: string) => {
		const input = modal.contentEl.querySelector<HTMLSelectElement>('[data-refresh-result-filter]')!;
		input.value = value;
		input.dispatchEvent(new Event('change'));
	};
	const search = (value: string) => {
		const input = modal.contentEl.querySelector<HTMLInputElement>('[data-refresh-result-search]')!;
		input.value = value;
		input.dispatchEvent(new Event('input'));
	};
	const visible = () =>
		[...modal.contentEl.querySelectorAll<HTMLElement>('[data-status-refresh-result]')].filter((row) => !row.hidden);
	return { modal, refresh, finished, select, search, visible };
}
describe('shared refresh result filters', () => {
	it('keeps reference information collapsed separately from the remembered preparation control', async () => {
		const save = vi.fn(async () => {});
		const h = setup('all', undefined, targets, { onlyChanged: true, save });
		const help = h.modal.contentEl.querySelector<HTMLDetailsElement>('[data-refresh-help]')!;
		expect(help.open).toBe(false);
		expect(help.textContent).toContain('board-refresh.preserved');
		const toggle = h.modal.contentEl.querySelector<HTMLInputElement>('[data-action="only-changed-refresh"]')!;
		expect(help.contains(toggle)).toBe(false);
		expect(toggle.checked).toBe(true);
		toggle.checked = false;
		toggle.dispatchEvent(new Event('change'));
		await vi.waitFor(() => expect(save).toHaveBeenCalledWith(false));
		h.modal.onClose();
		expect(h.refresh).not.toHaveBeenCalled();
	});
	it('waits for the preference save before enabling Start and recovers after failure', async () => {
		let reject!: (reason: Error) => void;
		const h = setup('all', undefined, targets, {
			onlyChanged: false,
			save: () =>
				new Promise((_resolve, fail) => {
					reject = fail;
				}),
		});
		const toggle = h.modal.contentEl.querySelector<HTMLInputElement>('[data-action="only-changed-refresh"]')!;
		const start = h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		expect(start.disabled).toBe(true);
		expect(toggle.disabled).toBe(true);
		reject(new Error('save-failed'));
		await vi.waitFor(() => expect(start.disabled).toBe(false));
		expect(toggle.disabled).toBe(false);
	});
	it('plans 500 checks first, then synchronizes only two required targets with a two-note progress total', async () => {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const refresh = vi.fn(
			async (
				target: StatusRefreshTarget,
				_active?: () => boolean,
				_onlyChanged?: boolean,
				prepareOnly?: boolean,
			): Promise<StatusRefreshResult> => {
				if (prepareOnly)
					return {
						path: target.path,
						kind: 'current',
						...(target === targets[4] || target === targets[207]
							? { requiresRefresh: true as const }
							: { unchangedInJira: true as const }),
					};
				await gate;
				return { path: target.path, kind: 'updated' };
			},
		);
		const h = setup('all', refresh);
		const toggle = h.modal.contentEl.querySelector<HTMLInputElement>('[data-action="only-changed-refresh"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
		expect(h.modal.contentEl.querySelector('.jira-kanban-inspector-controls > p')!.textContent).toContain(
			'preparing',
		);
		await vi.waitFor(() => expect(refresh.mock.calls.filter((call) => !call[3])).toHaveLength(1));
		expect(h.modal.contentEl.querySelector('.jira-kanban-inspector-controls > p')!.textContent).toContain('0 2');
		expect(h.visible()).toHaveLength(0);
		release();
		await vi.waitFor(() => expect(h.modal.contentEl.dataset.complete).toBe('true'));
		expect(refresh.mock.calls.filter((call) => call[3])).toHaveLength(500);
		expect(refresh.mock.calls.filter((call) => !call[3])).toHaveLength(2);
		expect(h.visible()).toHaveLength(2);
	});
	it.each(['status', 'all'] as const)(
		'does not continue %s execution/planning or render after the modal closes',
		async (scope) => {
			let release!: () => void;
			const wait = new Promise<void>((resolve) => {
				release = resolve;
			});
			const refresh = vi.fn(async (target: StatusRefreshTarget) => {
				await wait;
				return result(target, 0);
			});
			const h = setup(scope, refresh);
			if (scope === 'all') {
				const toggle = h.modal.contentEl.querySelector<HTMLInputElement>(
					'[data-action="only-changed-refresh"]',
				)!;
				toggle.checked = true;
				toggle.dispatchEvent(new Event('change'));
			}
			h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
			expect(refresh).toHaveBeenCalledOnce();
			h.modal.onClose();
			release();
			await vi.waitFor(() => expect(h.finished).toHaveBeenCalledOnce());
			expect(refresh).toHaveBeenCalledOnce();
			expect(h.modal.contentEl.childElementCount).toBe(0);
		},
	);
	it('omits only verified baseline matches from changed-only rows and counts', async () => {
		const refresh = vi.fn(
			async (target: StatusRefreshTarget): Promise<StatusRefreshResult> =>
				target === targets[207]
					? { path: target.path, kind: 'failed', reason: 'mapping-failed' }
					: target === targets[4]
						? { path: target.path, kind: 'current' }
						: { path: target.path, kind: 'current', unchangedInJira: true },
		);
		const h = setup('all', refresh);
		const toggle = h.modal.contentEl.querySelector<HTMLInputElement>('[data-action="only-changed-refresh"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
		await vi.waitFor(() => expect(h.modal.contentEl.dataset.complete).toBe('true'));
		expect(h.visible()).toHaveLength(1);
		expect(h.modal.contentEl.querySelector('option[value=""]')!.textContent).toContain('(1)');
		expect(h.modal.contentEl.querySelector('option[value="current"]')!.textContent).toContain('(0)');
		expect(refresh).toHaveBeenCalledTimes(500);
	});
	it('explains an all-unchanged run without fabricating rows', async () => {
		const refresh = vi.fn(
			async (target: StatusRefreshTarget): Promise<StatusRefreshResult> => ({
				path: target.path,
				kind: 'current',
				unchangedInJira: true,
			}),
		);
		const h = setup('all', refresh);
		const toggle = h.modal.contentEl.querySelector<HTMLInputElement>('[data-action="only-changed-refresh"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
		await vi.waitFor(() => expect(h.modal.contentEl.dataset.complete).toBe('true'));
		expect(h.visible()).toHaveLength(0);
		expect(h.modal.contentEl.querySelector('[data-refresh-result-empty]')!.textContent).toContain('no-changes');
	});
	it('does not report the 326 unbound notes or 106 current results as changed-only synchronization', async () => {
		const refresh = vi.fn(
			async (
				target: StatusRefreshTarget,
				_active?: () => boolean,
				_onlyChanged?: boolean,
				prepareOnly?: boolean,
			): Promise<StatusRefreshResult> =>
				targets.indexOf(target) < 106
					? { path: target.path, kind: 'current', ...(prepareOnly ? { requiresRefresh: true as const } : {}) }
					: { path: target.path, kind: 'skipped', reason: 'note-not-jira-bound' },
		);
		const h = setup('all', refresh, targets.slice(0, 432));
		const toggle = h.modal.contentEl.querySelector<HTMLInputElement>('[data-action="only-changed-refresh"]')!;
		toggle.checked = true;
		toggle.dispatchEvent(new Event('change'));
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
		await vi.waitFor(() => expect(h.modal.contentEl.dataset.complete).toBe('true'));
		expect(h.visible()).toHaveLength(0);
		expect(refresh.mock.calls.filter((call) => !call[3])).toHaveLength(106);
		expect(h.modal.contentEl.querySelector('option[value=""]')!.textContent).toContain('(0)');
	});
	it.each(['all', 'status'] as const)(
		'finds three failures among 500 %s results without changing the run',
		async (scope) => {
			const h = setup(scope);
			expect(h.modal.contentEl.querySelector('[data-refresh-result-search]')).toBeNull();
			h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
			await vi.waitFor(() => expect(h.modal.contentEl.dataset.complete).toBe('true'));
			expect(h.refresh).toHaveBeenCalledTimes(500);
			expect(h.finished).toHaveBeenCalledOnce();
			h.select('failed');
			expect(h.visible()).toHaveLength(3);
			expect(h.modal.contentEl.querySelector('[data-refresh-result-scope]')!.textContent).toContain('3 500');
			h.search('  dEmO-207 ');
			expect(h.visible()).toHaveLength(1);
			expect(h.visible()[0].textContent).toContain('notes/Task 207.md');
			h.search('MAPPING-FAILED');
			expect(h.visible()).toHaveLength(3);
			h.search('Task 4.md');
			expect(h.visible()).toHaveLength(1);
			h.search('not present');
			expect(h.visible()).toHaveLength(0);
			expect(h.modal.contentEl.querySelector<HTMLElement>('[data-refresh-result-empty]')!.hidden).toBe(false);
			h.search('');
			h.select('skipped');
			expect(h.visible()).toHaveLength(0);
			h.select('');
			expect(h.visible()).toHaveLength(500);
			expect(h.visible()[0].textContent).toContain('Task 499.md');
			expect(h.refresh).toHaveBeenCalledTimes(500);
			expect(h.modal.contentEl.querySelector('option[value="failed"]')!.textContent).toContain('(3)');
			expect(h.modal.contentEl.querySelector('.jira-kanban-inspector-controls > p')!.textContent).toContain('3');
		},
	);
	it('keeps an active filter for later results, including exceptions, and stops on close', async () => {
		let release!: () => void;
		const wait = new Promise<void>((resolve) => {
			release = resolve;
		});
		const refresh = vi.fn(async (target: StatusRefreshTarget) => {
			const index = targets.indexOf(target);
			if (index === 1) await wait;
			if (index === 2) throw new Error('private details');
			return result(target, index);
		});
		const h = setup('all', refresh);
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="confirm-status-refresh"]')!.click();
		await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
		h.select('failed');
		expect(h.visible()).toHaveLength(0);
		release();
		await vi.waitFor(() => expect(h.modal.contentEl.dataset.complete).toBe('true'));
		expect(h.visible()).toHaveLength(4);
		expect(h.visible().some((row) => row.textContent!.includes('private details'))).toBe(false);
		h.modal.onClose();
		expect(h.modal.contentEl.childElementCount).toBe(0);
	});
});
