import { Component, Modal, Setting } from 'obsidian';
import type { App } from 'obsidian';
import { useTranslations } from '../localization/translator';
import { moveReason } from './moveMessages';
import { inspectorLayout } from './inspectorLayout';
import { inspectorActionRow } from './inspectorNoteRow';
import type { BoardActivityEventV1, BoardActivityStore } from './boardActivity';

const t = useTranslations('kanban').t;
export interface BoardActivityContext {
	store: BoardActivityStore;
	boardPath: string;
	viewId: string;
	open(event: BoardActivityEventV1): Promise<boolean>;
	issueUrl?(event: BoardActivityEventV1): string | undefined;
	account(id: string): string;
	outstanding(): number | null;
	unresolved(): BoardActivityEventV1[];
	refresh(): Promise<void>;
	diagnostics(): void;
}
export class BoardActivityModal extends Modal {
	private owner: Component | null = null;
	private rowsOwner: Component | null = null;
	private rows = document.createElement('div');
	private pages = document.createElement('div');
	private summary = document.createElement('p');
	private message = document.createElement('p');
	private query = '';
	private level = '';
	private kind = '';
	private result = '';
	private period = 'all';
	private page = 0;
	private alive = false;
	constructor(
		app: App,
		private readonly context: BoardActivityContext,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		this.setTitle(t('v2.activity.title'));
		this.modalEl.classList.add('jira-kanban-activity-modal');
		this.contentEl.classList.add('jira-kanban-activity');
		const owner = (this.owner = new Component());
		owner.load();
		const { controls, list, footer } = inspectorLayout(this);
		this.pages.className = 'jira-kanban-diagnostic-pages';
		this.message.className = 'jira-kanban-layout-message';
		controls.append(this.summary);
		this.summary.className = 'jira-kanban-inspector-summary';
		new Setting(controls).setName(t('v2.activity.level')).addDropdown((dropdown) => {
			dropdown.addOption('', t('v2.activity.all'));
			for (const value of ['debug', 'info', 'warning', 'error'])
				dropdown.addOption(value, t(`v2.activity.levels.${value}`));
			dropdown.selectEl.dataset.activityLevel = '';
			dropdown.onChange((value) => {
				this.level = value;
				this.page = 0;
				this.render();
			});
		});
		new Setting(controls).setName(t('v2.activity.kind')).addDropdown((dropdown) => {
			dropdown.addOption('', t('v2.activity.all'));
			for (const value of [
				'jira-move',
				'local-move',
				'ordinary-placement',
				'order',
				'refresh',
				'create',
				'settings',
			])
				dropdown.addOption(value, t(`v2.activity.kinds.${value}`));
			dropdown.selectEl.dataset.activityKind = '';
			dropdown.onChange((value) => {
				this.kind = value;
				this.page = 0;
				this.render();
			});
		});
		new Setting(controls).setName(t('v2.activity.period')).addDropdown((dropdown) => {
			for (const value of ['all', 'hour', 'today', 'week'])
				dropdown.addOption(value, t(`v2.activity.periods.${value}`));
			dropdown.onChange((value) => {
				this.period = value;
				this.page = 0;
				this.render();
			});
		});
		new Setting(controls).setName(t('v2.activity.result')).addDropdown((dropdown) => {
			dropdown.addOption('', t('v2.activity.all'));
			for (const value of ['success', 'failed', 'blocked', 'unconfirmed', 'cancelled', 'noop', 'observed'])
				dropdown.addOption(value, t(`v2.activity.results.${value}`));
			dropdown.selectEl.dataset.activityResult = '';
			dropdown.onChange((value) => {
				this.result = value;
				this.page = 0;
				this.render();
			});
		});
		new Setting(controls).setName(t('v2.activity.search')).addSearch((search) => {
			search.inputEl.dataset.activitySearch = '';
			search.onChange((value) => {
				this.query = value;
				this.page = 0;
				this.render();
			});
		});
		list.append(this.rows);
		footer.append(this.pages, this.message);
		const actions = new Setting(footer);
		actions.addButton((button) =>
			button.setButtonText(t('v2.activity.diagnostics')).onClick(() => {
				this.close();
				this.context.diagnostics();
			}),
		);
		actions.addButton((button) => {
			button.setButtonText(t('v2.activity.refresh-pending'));
			button.buttonEl.dataset.action = 'activity-refresh';
			button.onClick(async () => {
				button.setDisabled(true);
				let failed = false;
				try {
					await this.context.refresh();
				} catch {
					failed = true;
				} finally {
					if (this.alive) {
						button.setDisabled(false);
						this.render();
						if (failed) this.message.textContent = t('v2.activity.unavailable');
					}
				}
			});
		});
		owner.register(this.context.store.subscribe(() => this.render()));
		this.render();
	}
	private render(): void {
		if (!this.alive || !this.owner) return;
		const focused =
			document.activeElement instanceof HTMLElement
				? document.activeElement.closest<HTMLElement>('.jira-kanban-activity-event')?.dataset.activityId
				: undefined;
		if (this.rowsOwner) this.owner.removeChild(this.rowsOwner);
		const owner = (this.rowsOwner = this.owner.addChild(new Component()));
		this.rows.replaceChildren();
		this.pages.replaceChildren();
		const unresolved = this.context.unresolved();
		const operations = new Set(unresolved.map((event) => event.operationId).filter(Boolean));
		const all = [
			...unresolved,
			...this.context.store
				.read(this.context.boardPath, this.context.viewId)
				.filter(
					(event) =>
						event.result !== 'unconfirmed' || !event.operationId || !operations.has(event.operationId),
				),
		].sort((a, b) => b.at - a.at);
		const now = Date.now(),
			midnight = new Date();
		midnight.setHours(0, 0, 0, 0);
		const since =
			this.period === 'hour'
				? now - 3600000
				: this.period === 'today'
					? midnight.getTime()
					: this.period === 'week'
						? now - 7 * 86400000
						: 0;
		const query = this.query.trim().toLocaleLowerCase();
		const events = all.filter((event) => {
			if (
				(this.level && event.level !== this.level) ||
				(this.kind && event.kind !== this.kind) ||
				(this.result && event.result !== this.result) ||
				event.at < since
			)
				return false;
			return (
				!query ||
				[
					t(`v2.activity.levels.${event.level}`),
					t(`v2.activity.kinds.${event.kind}`),
					t(`v2.activity.results.${event.result}`),
					event.notePath,
					event.issueKey,
					event.connectionId ? this.context.account(event.connectionId) : '',
					event.operationId,
					event.reason ? moveReason(event.reason) : '',
				]
					.filter(Boolean)
					.join(' ')
					.toLocaleLowerCase()
					.includes(query)
			);
		});
		const pageCount = Math.max(1, Math.ceil(events.length / 8));
		this.page = Math.min(this.page, pageCount - 1);
		this.summary.textContent = t('v2.activity.scope', { count: events.length, total: all.length });
		const outstanding = this.context.outstanding();
		const warnings = [
			this.context.store.problem ? t(`v2.activity.${this.context.store.problem}`) : '',
			outstanding === null
				? t('v2.activity.unavailable')
				: outstanding
					? t('v2.activity.pending', { count: outstanding })
					: '',
		].filter(Boolean);
		this.message.textContent = warnings.join(' ');
		if (!events.length) {
			const empty = document.createElement('p');
			empty.textContent = t(
				query || this.level || this.kind || this.result || this.period !== 'all'
					? 'v2.activity.no-matches'
					: 'v2.activity.empty',
			);
			this.rows.append(empty);
		}
		for (const event of events.slice(this.page * 8, (this.page + 1) * 8)) {
			const details = [
				event.id.startsWith('live-') ? t('v2.activity.global-unresolved') : '',
				event.id.startsWith('live-') && event.boardPath ? event.boardPath + ' · ' + event.viewName : '',
				[event.issueKey, event.notePath].filter(Boolean).join(' · '),
				event.reason ? moveReason(event.reason) : '',
				[
					event.connectionId ? this.context.account(event.connectionId) : '',
					event.elapsedMs === undefined ? '' : t('v2.activity.duration', { ms: Math.round(event.elapsedMs) }),
					event.operationId,
				]
					.filter(Boolean)
					.join(' · '),
			].filter(Boolean);
			const row = inspectorActionRow(
				this.rows,
				owner,
				`${t(`v2.activity.kinds.${event.kind}`)} — ${t(`v2.activity.results.${event.result}`)}`,
				details,
				() => {
					void this.context.open(event).then((opened) => {
						if (!this.alive) return;
						if (opened) this.close();
						else this.message.textContent = t('v2.activity.note-unavailable');
					});
				},
				!event.notePath,
			);
			row.classList.add('jira-kanban-activity-event');
			row.dataset.level = event.level;
			row.dataset.activityId = event.id;
			const meta = document.createElement('span');
			meta.className = 'jira-kanban-activity-meta';
			const level = document.createElement('span');
			level.textContent = t(`v2.activity.levels.${event.level}`);
			level.className = 'jira-kanban-activity-level';
			const time = document.createElement('time');
			const date = new Date(event.at);
			if (Number.isFinite(date.getTime())) {
				time.dateTime = date.toISOString();
				try {
					time.textContent = date.toLocaleString(window.localStorage.getItem('language') || undefined);
				} catch {
					time.textContent = date.toLocaleString();
				}
			} else time.textContent = '—';
			meta.append(level, time);
			row.prepend(meta);
			const href = this.context.issueUrl?.(event);
			if (href) {
				const link = document.createElement('a');
				link.href = href;
				link.target = '_blank';
				link.rel = 'noopener noreferrer';
				link.textContent = t('open-in-jira');
				this.rows.append(link);
			}
		}
		const label = document.createElement('span');
		label.textContent = t('v2.diagnostics.page', { page: this.page + 1, pages: pageCount, count: events.length });
		this.pages.append(label);
		for (const [key, delta] of [
			['v2.diagnostics.previous', -1],
			['v2.diagnostics.next', 1],
		] as const) {
			const button = document.createElement('button');
			button.textContent = t(key);
			button.disabled = this.page + delta < 0 || this.page + delta >= pageCount;
			owner.registerDomEvent(button, 'click', () => {
				this.page += delta;
				this.render();
			});
			this.pages.append(button);
		}
		if (focused) {
			const row = [...this.rows.querySelectorAll<HTMLButtonElement>('button')].find(
				(item) => item.dataset.activityId === focused,
			);
			row?.focus({ preventScroll: true });
		}
	}
	onClose(): void {
		this.alive = false;
		this.owner?.unload();
		this.owner = null;
		this.rowsOwner = null;
		this.contentEl.empty();
	}
}
