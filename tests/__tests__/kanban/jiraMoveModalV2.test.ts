import { App } from 'obsidian';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KanbanMoveModal } from '../../../src/modals/kanbanMove';
import type { TargetPermission } from '../../../src/interfaces/kanban';
vi.mock('../../../src/localization/translator', () => ({
	useTranslations: () => ({
		t: (key: string, values: Record<string, unknown> = {}) => key + ' ' + Object.values(values).join(' '),
	}),
}));
vi.mock('obsidian', async (original) => {
	const host = await original<typeof import('obsidian')>();
	const nativeElement = (el: HTMLElement): HTMLElement =>
		Object.assign(el, {
			createEl(tag: string, options: { text?: string; cls?: string; href?: string } = {}) {
				const child = nativeElement(document.createElement(tag));
				if (options.text) child.textContent = options.text;
				if (options.cls) child.className = options.cls;
				if (options.href) child.setAttribute('href', options.href);
				el.append(child);
				return child;
			},
			createDiv(cls: string) {
				return this.createEl('div', { cls });
			},
		});
	return {
		...host,
		Modal: class extends host.Modal {
			constructor(app: App) {
				super(app);
				nativeElement(this.contentEl);
			}
			modalEl = document.createElement('div');
			titleEl = document.createElement('h2');
			setTitle(title: string): void {
				this.titleEl.textContent = title;
			}
		},
		Setting: class extends host.Setting {
			addButton(callback: (button: import('obsidian').ButtonComponent) => unknown): this {
				const buttonEl = document.createElement('button');
				this.controlEl.append(buttonEl);
				const button = {
					buttonEl,
					setButtonText(text: string) {
						buttonEl.textContent = text;
						return this;
					},
					onClick(click: () => void) {
						buttonEl.addEventListener('click', click);
						return this;
					},
				};
				callback(button as unknown as import('obsidian').ButtonComponent);
				return this;
			}
		},
	};
});
const candidates = [
	{ connectionId: 'a', statusId: '3', transitionId: 'review', label: 'Review — Review' },
	{ connectionId: 'a', statusId: '4', transitionId: 'finish', label: 'Done — Finish' },
];
const permission = (): TargetPermission => ({
	columnId: 'finished',
	state: 'blocked',
	reason: 'action-choice-required',
	actionIds: ['review', 'finish'],
	candidates: structuredClone(candidates),
});
const modals: KanbanMoveModal[] = [];
afterEach(() => {
	modals.splice(0).forEach((modal) => modal.close());
	document.body.replaceChildren();
	vi.restoreAllMocks();
});
async function setup(initial?: TargetPermission, permissions = [permission()]) {
	const selected = vi.fn(),
		preflight = vi.fn(async () => permissions);
	const modal = new KanbanMoveModal(
		new App(),
		'BOARD-1',
		[{ id: 'finished', label: 'Finished' }],
		preflight,
		selected,
		'https://jira.invalid/browse/BOARD-1',
		initial,
		{ title: 'Exact note', path: 'issues/one.md' },
		true,
	);
	modals.push(modal);
	vi.spyOn(modal, 'close').mockImplementation(() => modal.onClose());
	modal.onOpen();
	await vi.waitFor(() =>
		expect(
			!!modal.contentEl.querySelector('[data-action="choose-transition"]') ||
				modal.contentEl.querySelector<HTMLButtonElement>('[data-action="select-target"]')?.disabled === false,
		).toBe(true),
	);
	return { modal, selected, preflight };
}
describe('named canonical Jira choice modal', () => {
	it('names all actions under a full-menu target instead of hiding multiple choices', async () => {
		const h = await setup();
		expect(h.modal.contentEl.querySelector('[data-action="select-target"]')).not.toBeNull();
		expect(h.modal.contentEl.textContent).toContain('Done — Finish');
		expect(h.modal.contentEl.textContent).toContain('Review — Review');
		expect(h.selected).not.toHaveBeenCalled();
	});
	it('opens an exact dropped target directly at its action choices without selecting or submitting', async () => {
		const h = await setup({ columnId: 'finished', state: 'checking', actionIds: [] });
		expect(h.modal.contentEl.querySelector('[data-action="select-target"]')).toBeNull();
		expect(h.modal.contentEl.querySelectorAll('[data-action="choose-transition"]')).toHaveLength(2);
		expect(h.selected).not.toHaveBeenCalled();
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="cancel-local-move"]')!.click();
		expect(h.selected).not.toHaveBeenCalled();
	});
	it('does not automatically submit a singleton action just because a drag target is preselected', async () => {
		const h = await setup({ columnId: 'finished', state: 'checking', actionIds: [] }, [
			{
				...permission(),
				state: 'allowed',
				reason: undefined,
				actionIds: ['finish'],
				candidates: [candidates[1]],
			},
		]);
		expect(h.modal.contentEl.querySelector('[data-action="select-target"]')).not.toBeNull();
		expect(h.selected).not.toHaveBeenCalled();
	});
	it('revalidates a direct action and never substitutes the remaining action after workflow change', async () => {
		const h = await setup({ columnId: 'finished', state: 'checking', actionIds: [] });
		h.preflight.mockResolvedValue([
			{ ...permission(), state: 'allowed', actionIds: ['review'], candidates: [candidates[0]] },
		]);
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-transition-id="finish"]')!.click();
		await vi.waitFor(() => expect(h.modal.contentEl.querySelector('[role="alert"]')).not.toBeNull());
		expect(h.selected).not.toHaveBeenCalled();
	});
	it('shows named destinations/actions and returns only the explicitly selected canonical pair after fresh validation', async () => {
		const h = await setup();
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="select-target"]')!.click();
		expect(h.modal.contentEl.textContent).toContain('Done — Finish');
		expect(h.modal.contentEl.textContent).toContain('4');
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-transition-id="finish"]')!.click();
		await vi.waitFor(() => expect(h.selected).toHaveBeenCalledExactlyOnceWith('finished', 'finish', '4'));
		expect(h.preflight).toHaveBeenCalledTimes(2);
	});
	it('does not substitute another available action when the selected one disappears', async () => {
		const h = await setup();
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="select-target"]')!.click();
		h.preflight.mockResolvedValue([
			{ ...permission(), state: 'allowed', actionIds: ['review'], candidates: [candidates[0]] },
		]);
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-transition-id="finish"]')!.click();
		await vi.waitFor(() => expect(h.modal.contentEl.querySelector('[role="alert"]')).not.toBeNull());
		expect(h.selected).not.toHaveBeenCalled();
		expect(h.modal.contentEl.querySelector('[data-action="select-target"]')).not.toBeNull();
	});
	it('allows cancel while revalidation is waiting and ignores the late response', async () => {
		const h = await setup();
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="select-target"]')!.click();
		let release!: (value: TargetPermission[]) => void;
		h.preflight.mockImplementation(
			() =>
				new Promise((resolve) => {
					release = resolve;
				}),
		);
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-transition-id="finish"]')!.click();
		const cancel = h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="cancel-local-move"]')!;
		expect(cancel.disabled).toBe(false);
		cancel.click();
		release([permission()]);
		await Promise.resolve();
		await Promise.resolve();
		expect(h.selected).not.toHaveBeenCalled();
	});
	it('keeps required-input targets disabled and provides the existing safe Jira link', async () => {
		const h = await setup();
		h.preflight.mockResolvedValue([
			{ columnId: 'finished', state: 'blocked', actionIds: [], reason: 'required-input' },
		]);
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="select-target"]')!.click();
		h.modal.contentEl.querySelector<HTMLButtonElement>('[data-transition-id="finish"]')!.click();
		await vi.waitFor(() =>
			expect(h.modal.contentEl.querySelector<HTMLButtonElement>('[data-action="select-target"]')?.disabled).toBe(
				true,
			),
		);
		expect(h.modal.contentEl.querySelector<HTMLAnchorElement>('[data-action="open-in-jira"]')?.href).toContain(
			'/browse/BOARD-1',
		);
		expect(h.selected).not.toHaveBeenCalled();
	});
});
