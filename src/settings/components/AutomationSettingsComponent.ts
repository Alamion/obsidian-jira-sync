import { ButtonComponent, Component, Notice, SearchComponent, Setting } from 'obsidian';
import type { SettingsComponent, SettingsComponentProps } from '../../interfaces/settingsTypes';
import type { AutomationRule } from '../../automation/automationStore';
import { AutomationRuleModal } from '../../automation/AutomationRuleModal';
import { SchedulePreview, scheduleSummary } from '../../automation/scheduleEditor';
import { ConfirmModal } from '../../modals/ConfirmModal';
import { useTranslations } from '../../localization/translator';

const t = useTranslations('kanban').t;
export class AutomationSettingsComponent implements SettingsComponent {
	private owner: Component | null = null;
	constructor(private readonly props: SettingsComponentProps) {}
	private renderAddAction(container: HTMLElement, openEditor: () => void): void {
		const button = new ButtonComponent(container);
		button.setButtonText(t('automation.add'));
		button.buttonEl.dataset.action = 'automation-add';
		button.onClick(openEditor);
	}
	hide(): void {
		this.owner?.unload();
		this.owner = null;
	}
	render(container: HTMLElement): void {
		this.hide();
		const owner = new Component();
		owner.load();
		this.owner = owner;
		const root = document.createElement('div');
		root.className = 'jira-automation-settings';
		container.append(root);
		owner.register(() => root.remove());
		owner.registerDomEvent(root, 'keydown', (event) => {
			const target = event.target as HTMLElement;
			if (
				!event.defaultPrevented &&
				target.matches('[data-action="automation-edit"], [data-action="automation-remove"]') &&
				(event.key === 'Enter' || event.key === ' ')
			) {
				event.preventDefault();
				target.click();
			}
		});
		const { plugin, app } = this.props,
			store = plugin.automation.store;
		const data = store.read();
		if (!data) {
			new Setting(root).setDesc(t('automation.store-unavailable'));
			return;
		}
		const actions = document.createElement('div');
		actions.className = 'jira-settings-section-actions';
		root.append(actions);
		const openEditor = (rule?: AutomationRule): void => {
			const modal = new AutomationRuleModal(plugin, rule, () => {
				if (this.owner === owner) this.render(container);
			});
			owner.register(() => modal.close());
			modal.open();
		};
		this.renderAddAction(actions, () => openEditor());
		const list = document.createElement('div');
		list.className = 'jira-automation-rule-list';
		list.tabIndex = 0;
		list.setAttribute('role', 'region');
		list.setAttribute('aria-label', t('automation.title'));
		root.append(list);
		if (!data.rules.length) {
			const empty = document.createElement('p');
			empty.textContent = t('automation.empty');
			list.append(empty);
		}
		const refreshers: ((rule: AutomationRule) => void)[] = [];
		for (const rule of data.rules) {
			const card = document.createElement('section');
			card.className = 'jira-automation-rule';
			card.dataset.automationRule = rule.id;
			list.append(card);
			const row = new Setting(card)
				.setName(rule.folder || t('automation.root'))
				.setDesc(scheduleSummary(rule.cron));
			row.settingEl.classList.add('jira-automation-rule-heading');
			row.addToggle((toggle) => {
				toggle.setValue(rule.enabled);
				toggle.toggleEl.dataset.automationEnabled = rule.id;
				toggle.toggleEl.setAttribute('aria-label', t('automation.enabled'));
				toggle.toggleEl.querySelector('input')?.setAttribute('aria-label', t('automation.enabled'));
				toggle.onChange(async (enabled) => {
					toggle.setDisabled(true);
					try {
						await store.edit(
							rule.id,
							rule.revision,
							{ enabled },
							Date.now(),
							Intl.DateTimeFormat().resolvedOptions().timeZone,
						);
					} catch {
						if (this.owner === owner) new Notice(t('automation.save-failed'));
					} finally {
						if (this.owner === owner) this.render(container);
					}
				});
			})
				.addExtraButton((button) => {
					button.setIcon('pencil').setTooltip(t('automation.edit-title'));
					button.extraSettingsEl.dataset.action = 'automation-edit';
					button.extraSettingsEl.tabIndex = 0;
					button.extraSettingsEl.setAttribute('role', 'button');
					button.onClick(() => openEditor(rule));
				})
				.addExtraButton((button) => {
					button.setIcon('x').setTooltip(t('automation.remove'));
					button.extraSettingsEl.dataset.action = 'automation-remove';
					button.extraSettingsEl.tabIndex = 0;
					button.extraSettingsEl.setAttribute('role', 'button');
					button.onClick(() => {
						const confirm = new ConfirmModal(
							app,
							t('automation.remove-question', { folder: rule.folder || t('automation.root') }),
							() => {
								void store.remove(rule.id, rule.revision).then(
									() => {
										if (this.owner === owner) {
											new Notice(t('automation.removed'));
											this.render(container);
										}
									},
									() => {
										if (this.owner === owner) new Notice(t('automation.save-failed'));
									},
								);
							},
							() => {},
							{ confirm: t('automation.remove'), cancel: t('v2.cancel') },
						);
						owner.register(() => confirm.close());
						confirm.open();
					});
				});
			const status = document.createElement('p');
			status.className = 'jira-automation-rule-state';
			status.dataset.automationStatus = rule.id;
			status.setAttribute('role', 'status');
			card.append(status);
			const preview = new SchedulePreview();
			card.append(preview.el);
			const history = document.createElement('dl');
			history.className = 'jira-automation-history';
			card.append(history);
			const values = new Map<string, HTMLElement>();
			for (const key of ['last-attempt-label', 'last-success-label']) {
				const label = document.createElement('dt'),
					value = document.createElement('dd');
				label.textContent = t(`automation.${key}`);
				history.append(label, value);
				values.set(key, value);
			}
			const results = document.createElement('div');
			card.append(results);
			let signature: string | null = null;
			const refresh = (current: AutomationRule): void => {
				const progress = plugin.automation.scheduler.progress;
				status.textContent =
					progress?.ruleId === current.id
						? t('automation.progress', { done: progress.processed, total: progress.total })
						: plugin.automation.scheduler.problem
							? t('automation.runtime-problem')
							: t(current.enabled ? 'automation.waiting' : 'automation.disabled');
				preview.update(current.cron);
				const state = current.state,
					result = state?.lastResult;
				const date = (value: number | undefined): string =>
					value === undefined ? '—' : new Date(value).toLocaleString();
				values.get('last-attempt-label')!.textContent = date(state?.lastAttemptAt);
				values.get('last-success-label')!.textContent = date(state?.lastFullSuccessAt);
				const nextSignature = JSON.stringify(result) ?? '';
				if (signature === nextSignature) return;
				signature = nextSignature;
				results.replaceChildren();
				if (!result) {
					const empty = document.createElement('p');
					empty.textContent = t('automation.no-runs');
					results.append(empty);
					return;
				}
				const counts = document.createElement('p');
				counts.className = 'jira-automation-result-counts';
				counts.textContent = t('automation.result', {
					kind: t(`automation.kinds.${result.kind}`),
					...result.counts,
				});
				if (result.counts.created !== undefined)
					counts.textContent += ' · ' + t('automation.created', { count: result.counts.created });
				results.append(counts);
				if (!result.problems.length && !result.omittedProblems) return;
				const details = document.createElement('details'),
					summary = document.createElement('summary');
				summary.textContent = `${t('automation.details')} · ${date(result.finishedAtUtc)}`;
				details.append(summary);
				results.append(details);
				const searchRow = document.createElement('div');
				searchRow.className = 'jira-automation-details-search';
				details.append(searchRow);
				const search = new SearchComponent(searchRow);
				search.setPlaceholder(t('automation.search-details'));
				search.inputEl.setAttribute('aria-label', t('automation.search-details'));
				const viewport = document.createElement('div');
				viewport.className = 'jira-automation-details-list jira-copyable';
				viewport.tabIndex = 0;
				viewport.setAttribute('role', 'region');
				viewport.setAttribute('aria-label', t('automation.details'));
				details.append(viewport);
				const entries: HTMLLIElement[] = [];
				if (result.problems.length) {
					const list = document.createElement('ul');
					viewport.append(list);
					const known = [
						'initial-pull-required',
						'locally-modified',
						'note-being-edited',
						'note-scope-unproven',
						'account-cooldown',
						'mapping-failed',
						'related-read-failed',
						'automation-folder-missing',
						'jql-account-unavailable',
						'jql-addition-too-many',
						'jql-search-http-failed',
						'jql-import-unconfirmed',
						'jql-import-blocked',
					];
					for (const problem of result.problems) {
						const item = document.createElement('li');
						item.textContent =
							(problem.path ? problem.path + ': ' : '') +
							t(`automation.reasons.${known.includes(problem.reason) ? problem.reason : 'other'}`);
						list.append(item);
						entries.push(item);
					}
				}
				const noMatches = document.createElement('p');
				noMatches.textContent = t('automation.no-matches');
				noMatches.setAttribute('role', 'status');
				noMatches.hidden = true;
				viewport.append(noMatches);
				search.onChange((value) => {
					const query = value.trim().toLocaleLowerCase();
					let visible = 0;
					for (const item of entries) {
						item.hidden = !item.textContent?.toLocaleLowerCase().includes(query);
						if (!item.hidden) visible++;
					}
					noMatches.hidden = visible > 0 || !query;
					viewport.scrollTop = 0;
				});
				if (result.omittedProblems) {
					const note = document.createElement('p');
					note.textContent = t('automation.omitted', { count: result.omittedProblems });
					viewport.append(note);
				}
			};
			refresh(rule);
			refreshers.push(refresh);
		}
		const revisions = JSON.stringify(data.rules.map((rule) => [rule.id, rule.revision]));
		owner.registerInterval(
			window.setInterval(() => {
				const next = store.read();
				if (!next || JSON.stringify(next.rules.map((rule) => [rule.id, rule.revision])) !== revisions) {
					if (this.owner === owner) this.render(container);
					return;
				}
				next.rules.forEach((rule, index) => refreshers[index](rule));
			}, 1000),
		);
	}
}
