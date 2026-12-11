import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, Component } from 'obsidian';
import * as obsidian from 'obsidian';
import { TimekeepCards } from '../../../src/kanban/integrations/timekeep';
import { timerBlocks, timerState } from '../../../src/kanban/integrations/timekeepFormat';
import { fixture } from './cardFixtures';
import { KanbanCard } from '../../../src/kanban/cardRenderer';

const wrap = (data = { entries: [] as unknown[] }) => 'Before\n```timekeep\n' + JSON.stringify(data) + '\n```\nAfter';
const owners: Component[] = [];
afterEach(() => {
	owners
		.splice(0)
		.reverse()
		.forEach((owner) => owner.unload());
	vi.restoreAllMocks();
});
function setup(content = wrap(), version = '1.16.0') {
	const app = new App() as any;
	app.plugins = { plugins: { timekeep: { manifest: { version } } } };
	const file = app.vault.seedFile('Timer.md', content, 123);
	const service = new TimekeepCards(app);
	service.load();
	owners.push(service);
	const mount = () => {
		const owner = new Component();
		owner.load();
		owners.push(owner);
		const el = document.createElement('dd');
		document.body.append(el);
		owner.register(() => el.remove());
		service.mount(owner, el, file);
		return {
			owner,
			el,
			button: (index = 0) => el.querySelectorAll<HTMLButtonElement>('[data-action="timekeep-toggle"]')[index]!,
		};
	};
	const process = vi.spyOn(app.vault, 'process');
	return { app, file, service, mount, process, read: () => app.vault.read(file) as Promise<string> };
}
describe('optional Timekeep card lifecycle and activation safety', () => {
	it('shows excluded-count/incomplete-total help without blocking a new interval or changing history', async () => {
		const old = [
			{ name: 'Good', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T10:01:00Z', subEntries: null },
			{ name: 'Reversed', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T09:00:00Z', subEntries: null, extra: 7 },
		];
		const h = setup(wrap({ entries: old })), a = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		expect(a.el.querySelector('.jira-kanban-timekeep-total')!.textContent).toBe('1m');
		const warning = a.el.querySelector<HTMLButtonElement>('[data-action="timekeep-warning"]')!;
		const tooltip = vi.spyOn(obsidian, 'displayTooltip');
		expect(warning.textContent).toBe('1');
		expect(warning.hasAttribute('title')).toBe(false);
		expect(warning.getAttribute('aria-label')).toContain('excluded');
		expect(a.el.querySelector('.jira-kanban-timekeep-explanation')).toBeNull();
		expect(a.el.querySelector('[data-action="timekeep-warning-close"]')).toBeNull();
		warning.focus();
		expect(tooltip).toHaveBeenCalledTimes(1);
		warning.click();
		expect(tooltip).toHaveBeenCalledTimes(2);
		expect(h.process).not.toHaveBeenCalled();
		a.button().click();
		await vi.waitFor(() => expect(a.button().getAttribute('aria-label')).toBe('Stop'));
		expect(a.el.querySelector('[data-action="timekeep-warning"]')).not.toBeNull();
		a.button().click();
		await vi.waitFor(() => expect(a.button().getAttribute('aria-label')).toBe('Start'));
		const saved = timerBlocks(await h.read())[0].data!;
		expect(saved.entries.slice(0, 2)).toEqual(old);
		expect(saved.entries).toHaveLength(3);
		expect(saved.entries[2].endTime).not.toBeNull();
		a.owner.unload();
		expect(h.mount().el.querySelector('[data-action="timekeep-warning"]')?.getAttribute('aria-label')).toContain('incomplete');
	});

	it('does not let a history warning bypass uncertain or unavailable guards', async () => {
		const h = setup(wrap({ entries: [
			{ name: 'Reversed', startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T09:00:00Z', subEntries: null },
		] })), a = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		h.process.mockRejectedValueOnce(new Error('uncertain'));
		a.button().click();
		await vi.waitFor(() => expect(a.el.dataset.timekeepState).toBe('uncertain'));
		expect(a.button().disabled).toBe(true);
		expect(a.el.querySelector('[data-action="timekeep-warning"]')).not.toBeNull();
		a.button().click();
		expect(h.process).toHaveBeenCalledTimes(1);
	});

	it('retains the provider layout class, never styles a live timer as unavailable, and keeps preview non-writing', () => {
		const h = fixture(),
			dispose = vi.fn();
		const layout = {
			titleProperty: null,
			blocks: [
				{
					id: 'timer',
					kind: 'integration' as const,
					provider: 'timekeep' as const,
					showLabel: false,
					empty: 'indicator' as const,
				},
			],
		};
		const mount = vi.fn((owner: Component, el: HTMLElement) => {
			el.classList.add('jira-kanban-timekeep');
			owner.register(dispose);
		});
		const card = new KanbanCard(h.card, vi.fn(), { ...h.context, noteFirst: true, layout, timekeep: { mount } });
		expect(card.el.querySelector('dd.jira-kanban-timekeep')).not.toBeNull();
		expect(card.el.querySelector('.jira-kanban-layout-unavailable')).toBeNull();
		expect(mount).toHaveBeenCalledOnce();
		card.update(h.card, { ...h.context, noteFirst: true, layout });
		expect(dispose).toHaveBeenCalledOnce();
		expect(card.el.textContent).toContain('Preview only');
		card.unload();
	});
	it('shares a note lock across two board/card mounts, starts one period and stops without duplication', async () => {
		const h = setup(),
			a = h.mount(),
			b = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		a.button().click();
		b.button().click();
		await vi.waitFor(() => expect(a.button().getAttribute('aria-label')).toBe('Stop'));
		expect(h.process).toHaveBeenCalledTimes(1);
		expect(b.button().getAttribute('aria-label')).toBe('Stop');
		expect(a.button().title).toBe('Stop');
		expect(a.button().dataset.icon).toBe('square');
		const data = timerBlocks(await h.read())[0].data!;
		expect(data.entries).toHaveLength(1);
		expect(timerState(data).running).toBe(true);
		b.button().click();
		await vi.waitFor(() => expect(a.button().getAttribute('aria-label')).toBe('Start'));
		const stopped = timerBlocks(await h.read())[0].data!;
		expect(stopped.entries).toHaveLength(1);
		expect(stopped.entries[0].endTime).not.toBeNull();
	});
	it('shows every identical tracker separately and mutates only its explicit row ordinal', async () => {
		const h = setup(wrap() + '\n' + wrap()),
			a = h.mount();
		await vi.waitFor(() => expect(a.el.querySelectorAll('[data-action="timekeep-toggle"]')).toHaveLength(2));
		expect(a.el.querySelector('select')).toBeNull();
		a.button(1).click();
		await vi.waitFor(() => expect(a.button(1).getAttribute('aria-label')).toBe('Stop · Tracker 2'));
		const blocks = timerBlocks(await h.read());
		expect(blocks[0].data!.entries).toHaveLength(0);
		expect(blocks[1].data!.entries).toHaveLength(1);
		expect(a.button(0).getAttribute('aria-label')).toBe('Start · Tracker 1');
	});
	it('preserves a lost-ack period and requires explicit refresh instead of retrying the activation', async () => {
		const h = setup(),
			a = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		const original = Object.getPrototypeOf(h.app.vault).process.bind(h.app.vault);
		h.process.mockImplementationOnce(async (file: any, fn: any) => {
			await original(file, fn);
			throw new Error('lost ack');
		});
		a.button().click();
		await vi.waitFor(() => expect(a.el.textContent).toContain('Could not confirm'));
		expect(a.button().disabled).toBe(true);
		a.button().click();
		expect(h.process).toHaveBeenCalledTimes(1);
		a.el.querySelector<HTMLButtonElement>('[data-action="timekeep-refresh"]')!.click();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		expect(a.button().getAttribute('aria-label')).toBe('Stop');
		expect(timerBlocks(await h.read())[0].data!.entries).toHaveLength(1);
	});
	it.each(['1.16.0', '4.0.4', '4.0.5', 'unknown'])(
		'uses enabled Timekeep with validated data independently of version %s',
		async (version) => {
			const h = setup(wrap(), version),
				a = h.mount();
			await vi.waitFor(() => expect(a.button().disabled).toBe(false));
			a.button().click();
			await vi.waitFor(() => expect(a.button().getAttribute('aria-label')).toBe('Stop'));
			expect(h.process).toHaveBeenCalledTimes(1);
		},
	);
	it('disables only timer actions when Timekeep is not enabled', async () => {
		const h = setup();
		delete h.app.plugins.plugins.timekeep;
		const a = h.mount();
		await vi.waitFor(() => expect(a.el.textContent).toContain('Enable Timekeep'));
		expect(a.button().disabled).toBe(true);
		a.button().click();
		expect(h.process).not.toHaveBeenCalled();
	});
	it('hides absent trackers entirely and keeps malformed trackers non-writing without inventing zero durations', async () => {
		const h = setup('Existing note body.'),
			a = h.mount();
		await vi.waitFor(() => expect((h.service as any).states.get(h.file).loaded).toBe(true));
		expect(a.el.hidden).toBe(true);
		expect(a.el.querySelector('[data-action="timekeep-toggle"]')).toBeNull();
		expect(h.process).not.toHaveBeenCalled();
		expect(await h.read()).toBe('Existing note body.');
		await h.app.vault.process(h.file, () => wrap({ entries: [{ bad: true }] }));
		await vi.waitFor(() => expect(a.el.textContent).toContain('Invalid Timekeep'));
		expect(a.button().disabled).toBe(true);
	});
	it('coalesces simultaneous reads, survives in-flight unmount/remount and reuses warm data synchronously', async () => {
		const h = setup();
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const original = h.app.vault.cachedRead.bind(h.app.vault);
		const reads = vi.spyOn(h.app.vault, 'cachedRead').mockImplementation(async (file) => {
			await gate;
			return original(file);
		});
		const a = h.mount();
		a.owner.unload();
		const b = h.mount(),
			c = h.mount();
		expect(reads).toHaveBeenCalledTimes(1);
		release();
		await vi.waitFor(() => expect(b.button().disabled).toBe(false));
		b.owner.unload();
		c.owner.unload();
		const warm = h.mount();
		expect(warm.button().disabled).toBe(false);
		expect(reads).toHaveBeenCalledTimes(1);
	});
	it('retains uncertain state across remounts, renders only a small refresh icon, and rereads explicitly', async () => {
		const h = setup(),
			a = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		h.process.mockRejectedValueOnce(new Error('unconfirmed'));
		a.button().click();
		await vi.waitFor(() => expect(a.el.dataset.timekeepState).toBe('uncertain'));
		a.owner.unload();
		const b = h.mount();
		expect(b.button().disabled).toBe(true);
		const refresh = b.el.querySelector<HTMLButtonElement>('[data-action="timekeep-refresh"]')!;
		expect(refresh.textContent).toBe('');
		expect(refresh.dataset.icon).toBe('refresh-cw');
		expect(refresh.getAttribute('aria-label')).toBe('Refresh');
		refresh.click();
		await vi.waitFor(() => expect(b.button().disabled).toBe(false));
		expect(h.process).toHaveBeenCalledTimes(1);
	});
	it('renders total and current period separately without Running or clock-style notation', async () => {
		const h = setup(
				wrap({
					entries: [
						{
							name: 'Running',
							startTime: new Date(Date.now() - 60000).toISOString(),
							endTime: null,
							subEntries: null,
						},
					],
				}),
			),
			a = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		expect(a.el.querySelector('.jira-kanban-timekeep-total')?.textContent).toMatch(/^1m/);
		expect(a.el.querySelector('.jira-kanban-timekeep-current')?.textContent).toMatch(/^\(1m/);
		expect(a.el.textContent).not.toContain('Running');
		expect(a.el.textContent).not.toContain(':');
	});
	it('keeps read-error recovery clickable after a failed read completes', async () => {
		const h = setup();
		vi.spyOn(h.app.vault, 'cachedRead').mockRejectedValueOnce(new Error('read failure'));
		const a = h.mount();
		await vi.waitFor(() => expect(a.el.dataset.timekeepState).toBe('read-failed'));
		const refresh = a.el.querySelector<HTMLButtonElement>('[data-action="timekeep-refresh"]')!;
		expect(refresh.disabled).toBe(false);
		refresh.click();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
	});
	it('discards a stale in-flight read after an external edit and coalesces the replacement read', async () => {
		const h = setup();
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const original = h.app.vault.cachedRead.bind(h.app.vault);
		const reads = vi
			.spyOn(h.app.vault, 'cachedRead')
			.mockImplementationOnce(async () => {
				await gate;
				return wrap();
			})
			.mockImplementation(original);
		const a = h.mount(),
			b = h.mount();
		await h.app.vault.process(h.file, () => wrap() + '\n' + wrap());
		release();
		await vi.waitFor(() => expect(a.el.querySelectorAll('[data-action="timekeep-toggle"]')).toHaveLength(2));
		expect(b.el.querySelectorAll('[data-action="timekeep-toggle"]')).toHaveLength(2);
		expect(reads).toHaveBeenCalledTimes(2);
		expect(a.button().disabled).toBe(false);
	});
	it('bounds inactive cached notes without retaining their running clock', async () => {
		const h = setup();
		const mounts = Array.from({ length: 140 }, (_, index) => {
			const file = h.app.vault.seedFile(`${index}.md`, wrap(), index + 200);
			const owner = new Component();
			owner.load();
			owners.push(owner);
			const el = document.createElement('dd');
			h.service.mount(owner, el, file);
			return { owner, el };
		});
		await vi.waitFor(() =>
			expect(
				mounts.every(
					({ el }) =>
						el.querySelector<HTMLButtonElement>('[data-action="timekeep-toggle"]')?.disabled === false,
				),
			).toBe(true),
		);
		for (const { owner } of mounts) owner.unload();
		expect((h.service as any).states.size).toBeLessThanOrEqual(128);
		expect((h.service as any).clock).toBeNull();
	});
	it('omits the entire labeled layout cell, row and field group for a missing tracker, then reveals a real tracker', async () => {
		const h = fixture();
		Object.assign(h.app, { plugins: { plugins: { timekeep: {} } } });
		const service = new TimekeepCards(h.app as any);
		service.load();
		owners.push(service);
		const card = new KanbanCard(h.card, vi.fn(), {
			...h.context,
			noteFirst: true,
			timekeep: service,
			layout: {
				titleProperty: null,
				blocks: [{ id: 'timer', kind: 'integration', provider: 'timekeep', showLabel: true, empty: 'omit' }],
			},
		});
		card.load();
		owners.push(card);
		document.body.append(card.el);
		await vi.waitFor(() => expect((service as any).states.get(h.card.file).loaded).toBe(true));
		expect(card.el.querySelector<HTMLElement>('.jira-kanban-layout-cell')!.hidden).toBe(true);
		expect(card.el.querySelector<HTMLElement>('.jira-kanban-layout-row')!.hidden).toBe(true);
		expect(card.el.querySelector<HTMLElement>('.jira-kanban-fields')!.hidden).toBe(true);
		await h.app.vault.process(h.card.file, () => wrap());
		await vi.waitFor(() => expect(card.el.querySelector<HTMLElement>('.jira-kanban-fields')!.hidden).toBe(false));
		expect(card.el.querySelector('.jira-kanban-timekeep-total')?.textContent).toBe('0s');
	});
	it('revalidates file identity inside the transaction and cleans up the shared running clock', async () => {
		const h = setup(),
			a = h.mount();
		await vi.waitFor(() => expect(a.button().disabled).toBe(false));
		const original = Object.getPrototypeOf(h.app.vault).process.bind(h.app.vault);
		h.process.mockImplementationOnce(async (file: any, fn: any) => {
			h.app.vault.seedFile(file.path, 'Replacement note.', 999);
			return original(file, fn);
		});
		a.button().click();
		await vi.waitFor(() => expect(a.el.textContent).toContain('underlying note changed'));
		expect(h.app.vault.contents.get(h.file)).toBe(wrap());
		expect(await h.app.vault.read(h.app.vault.getFileByPath(h.file.path))).toBe('Replacement note.');
		a.owner.unload();
		expect((h.service as any).clock).toBeNull();
	});
});
