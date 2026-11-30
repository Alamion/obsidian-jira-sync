import { Modal, Setting } from 'obsidian';
import type { App, ButtonComponent, DropdownComponent } from 'obsidian';
import { inspectorLayout } from './inspectorLayout';
import type { StatusRefreshResult, StatusRefreshTarget } from './statusRefresh';
import { useTranslations } from '../localization/translator';
import { moveReason } from './moveMessages';

const t = useTranslations('kanban').t;

/** A separate modal survives the native result updates caused by its own writes. */
export class StatusRefreshModal extends Modal {
	private alive = false;
	private started = false;
	constructor(
		app: App,
		private readonly targets: readonly StatusRefreshTarget[],
		private readonly refresh: (
			target: StatusRefreshTarget,
			active: () => boolean,
			onlyChanged: boolean,
			prepareOnly?: boolean,
		) => Promise<StatusRefreshResult>,
		private readonly closed: () => void,
		private readonly refreshScope: 'status' | 'all' = 'status',
		private readonly finished?: (active: () => boolean) => Promise<void>,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		const copy = (
			key:
				| 'title'
				| 'changes-title'
				| 'changes'
				| 'preserved-title'
				| 'preserved'
				| 'caution'
				| 'start'
				| 'updated'
				| 'current'
				| 'failed',
		): string => t(`v2.${this.refreshScope === 'all' ? 'board-refresh' : 'status-refresh'}.${key}`);
		this.setTitle(copy('title'));
		this.modalEl.classList.add('jira-kanban-status-refresh-modal', 'is-confirming');
		this.contentEl.classList.add('jira-kanban-status-refresh');
		const { controls, list, footer } = inspectorLayout(this);
		const summary = controls.createEl('p', {
			text: t('v2.status-refresh.confirm', { count: this.targets.length }),
		});
		summary.setAttribute('role', 'status');
		for (const section of ['changes', 'preserved', 'skips'] as const)
			new Setting(list)
				.setName(section === 'skips' ? t('v2.status-refresh.skips-title') : copy(`${section}-title`))
				.setDesc(section === 'skips' ? t('v2.status-refresh.skips') : copy(section));
		const caution = list.createEl('p', {
			text: copy('caution'),
			cls: 'jira-kanban-status-refresh-caution',
		});
		caution.setAttribute('role', 'note');
		let onlyChanged = false;
		if (this.refreshScope === 'all') {
			const mode = new Setting(list)
				.setName(t('v2.board-refresh.only-changed'))
				.setDesc(t('v2.board-refresh.only-changed-description'))
				.addToggle((toggle) => {
					toggle.setValue(false).onChange((value) => {
						onlyChanged = value;
						toggle.toggleEl.setAttribute('aria-checked', String(value));
					});
					toggle.toggleEl.dataset.action = 'only-changed-refresh';
					toggle.toggleEl.setAttribute('role', 'switch');
					toggle.toggleEl.setAttribute('aria-label', t('v2.board-refresh.only-changed'));
					toggle.toggleEl.setAttribute('aria-checked', 'false');
				});
			list.prepend(mode.settingEl);
		}
		const actions = new Setting(footer);
		let closeButton: ButtonComponent;
		actions.addButton((button) => {
			closeButton = button;
			button.setButtonText(t('v2.cancel'));
			button.buttonEl.dataset.action = 'close-status-refresh';
			button.onClick(() => this.close());
		});
		actions.addButton((button) => {
			button.setButtonText(copy('start'));
			button.setCta();
			button.buttonEl.dataset.action = 'confirm-status-refresh';
			button.onClick(async () => {
				if (!this.alive || this.started) return;
				this.started = true;
				button.buttonEl.remove();
				closeButton.setButtonText(t('v2.status-refresh.stop'));
				this.modalEl.classList.remove('is-confirming');
				list.replaceChildren();
				const results: StatusRefreshResult[] = [];
				let processed = 0;
				const entries: { row: HTMLElement; kind: StatusRefreshResult['kind']; text: string }[] = [];
				let query = '';
				let selected = '';
				let shown = 0;
				const counts = { updated: 0, current: 0, skipped: 0, failed: 0 };
				const filters = controls.createDiv();
				let select: HTMLSelectElement;
				let outcomeControl: DropdownComponent;
				const matches = (entry: (typeof entries)[number]): boolean =>
					(!selected || selected === entry.kind) && (!query || entry.text.includes(query));
				const updateOptions = (): void => {
					for (const option of Array.from(select.options))
						option.textContent =
							t(`v2.result-list.${option.value || 'all'}`) +
							` (${option.value ? counts[option.value as StatusRefreshResult['kind']] : results.length})`;
					outcomeControl.setValue(selected);
				};
				const applyFilters = (): void => {
					shown = 0;
					for (const entry of entries) {
						entry.row.hidden = !matches(entry);
						if (!entry.row.hidden) shown++;
					}
					list.scrollTop = 0;
					updateScope();
				};
				new Setting(filters).setName(t('v2.result-list.filter')).addDropdown((dropdown) => {
					select = dropdown.selectEl;
					outcomeControl = dropdown;
					dropdown.selectEl.dataset.refreshResultFilter = '';
					dropdown.selectEl.setAttribute('aria-label', t('v2.result-list.filter'));
					for (const value of ['', 'failed', 'updated', 'current', 'skipped']) dropdown.addOption(value, '');
					dropdown.onChange((value) => {
						selected = value;
						applyFilters();
					});
				});
				new Setting(filters).setName(t('v2.result-list.search')).addSearch((search) => {
					search.inputEl.dataset.refreshResultSearch = '';
					search.inputEl.setAttribute('aria-label', t('v2.result-list.search'));
					search.setPlaceholder(t('v2.result-list.search-placeholder'));
					search.onChange((value) => {
						query = value.trim().toLocaleLowerCase();
						applyFilters();
					});
				});
				const scope = controls.createEl('p');
				scope.dataset.refreshResultScope = '';
				scope.setAttribute('role', 'status');
				const empty = list.createEl('p', { text: t('v2.result-list.empty') });
				empty.dataset.refreshResultEmpty = '';
				const updateScope = (): void => {
					scope.textContent = t('v2.result-list.shown', { shown, total: results.length });
					empty.hidden = shown !== 0;
				};
				updateOptions();
				updateScope();
				const showResult = (target: StatusRefreshTarget, result: StatusRefreshResult): void => {
					if (
						onlyChanged &&
						(result.kind === 'current' ||
							(result.kind === 'skipped' && result.reason === 'note-not-jira-bound'))
					)
						return;
					results.push(result);
					counts[result.kind]++;
					const previousTop = list.scrollTop,
						previousHeight = list.scrollHeight;
					const row = new Setting(list)
						.setName(result.path)
						.setDesc(
							[
								result.kind === 'skipped' ? t('v2.status-refresh.skipped') : copy(result.kind),
								result.reason ? moveReason(result.reason) : '',
							]
								.filter(Boolean)
								.join(' · '),
						);
					row.settingEl.dataset.statusRefreshResult = result.kind;
					const entry = {
						row: row.settingEl,
						kind: result.kind,
						text: [result.path, target.ref?.issueKey, row.descEl.textContent, result.reason]
							.filter(Boolean)
							.join('\n')
							.toLocaleLowerCase(),
					};
					entries.push(entry);
					row.settingEl.hidden = !matches(entry);
					if (!row.settingEl.hidden) shown++;
					list.prepend(row.settingEl);
					updateOptions();
					updateScope();
					list.scrollTop = previousTop <= 1 ? 0 : previousTop + list.scrollHeight - previousHeight;
				};
				let runTargets = this.targets;
				if (onlyChanged) {
					summary.textContent = t('v2.result-list.preparing');
					filters.hidden = true;
					scope.hidden = true;
					empty.textContent = t('v2.result-list.preparing-description');
					const required: StatusRefreshTarget[] = [];
					const prepared: { target: StatusRefreshTarget; result: StatusRefreshResult }[] = [];
					for (const target of this.targets) {
						if (!this.alive) break;
						let result: StatusRefreshResult;
						try {
							result = await this.refresh(target, () => this.alive, true, true);
						} catch {
							result = { path: target.path, kind: 'failed', reason: 'kanban-operation-failed' };
						}
						if (result.requiresRefresh) required.push(target);
						else if (!result.unchangedInJira) prepared.push({ target, result });
					}
					runTargets = required;
					if (this.alive) {
						filters.hidden = false;
						scope.hidden = false;
						empty.textContent = t('v2.result-list.empty');
						for (const { target, result } of prepared) showResult(target, result);
					}
				}
				for (const target of runTargets) {
					if (!this.alive) break;
					summary.textContent = t('v2.status-refresh.progress', {
						done: processed,
						count: runTargets.length,
					});
					let result: StatusRefreshResult;
					try {
						result = await this.refresh(target, () => this.alive, onlyChanged);
					} catch {
						result = { path: target.path, kind: 'failed', reason: 'kanban-operation-failed' };
					}
					processed++;
					if (!this.alive) break;
					if (onlyChanged && result.unchangedInJira) continue;
					showResult(target, result);
				}
				// Optional cache checkpoint failure only loses optimization, not committed notes.
				try {
					await this.finished?.(() => this.alive);
				} catch {
					/* Next invocation performs full reads. */
				}
				if (this.alive) {
					summary.textContent = t('v2.status-refresh.done', {
						updated: results.filter((result) => result.kind === 'updated').length,
						current: results.filter((result) => result.kind === 'current').length,
						skipped: results.filter((result) => result.kind === 'skipped').length,
						failed: results.filter((result) => result.kind === 'failed').length,
					});
					this.contentEl.dataset.complete = 'true';
					if (onlyChanged && !results.length) empty.textContent = t('v2.result-list.no-changes');
					closeButton.setButtonText(t('v2.status-refresh.close'));
				}
			});
		});
	}
	onClose(): void {
		this.alive = false;
		this.contentEl.replaceChildren();
		this.closed();
	}
}
