import { Component, Notice, Setting } from 'obsidian';
import type { ButtonComponent } from 'obsidian';
import type { BoardConfigV2, CardSnapshot } from '../../interfaces/kanban';
import {
	bindingKeyValid,
	bindingReviewRows,
	confirmReviewBinding,
	removeReviewBinding,
	suggestedReviewBindings,
	acceptSuggestedReviewBindings,
} from './bindingReview';
import { useTranslations } from '../../localization/translator';

const t = useTranslations('kanban').t;
const pageSize = 8;
export class JiraBindingsEditor extends Component {
	readonly el = document.createElement('div');
	private readonly list = document.createElement('div');
	private readonly status = document.createElement('div');
	private readonly message = document.createElement('div');
	private rowsOwner: Component | null = null;
	private page = 0;
	private query = '';
	private filter = 'all';
	private alive = true;
	private selected = new Map<string, string>();
	private pager!: Setting;
	private acceptAll!: ButtonComponent;
	constructor(
		private readonly draft: BoardConfigV2,
		private readonly cards: readonly CardSnapshot[],
		private readonly connections: readonly { connectionId: string; name: string }[],
		private readonly suggestions: ReadonlyMap<string, string> = new Map(),
		private readonly currentSuggestions?: () => ReadonlyMap<string, string>,
	) {
		super();
		this.el.className = 'jira-kanban-bindings-editor';
		this.list.className = 'jira-kanban-bindings-list';
		this.status.className = 'setting-item-description';
		this.status.setAttribute('role', 'status');
		this.message.setAttribute('role', 'status');
		this.message.className = 'jira-kanban-layout-message';
		this.register(() => {
			this.alive = false;
			this.el.remove();
		});
		new Setting(this.el).setName(t('v2.bindings.search')).addSearch((search) => {
			search.setPlaceholder(t('v2.bindings.search-placeholder'));
			search.inputEl.dataset.action = 'binding-search';
			search.inputEl.setAttribute('aria-label', t('v2.bindings.search'));
			search.onChange((value) => {
				if (!this.alive) return;
				this.query = value;
				this.page = 0;
				this.renderRows();
			});
		});
		new Setting(this.el).setName(t('v2.bindings.filter')).addDropdown((dropdown) => {
			for (const filter of ['all', 'confirmed', 'unbound', 'review'])
				dropdown.addOption(filter, t(`v2.bindings.filter-${filter}`));
			dropdown.selectEl.dataset.action = 'binding-filter';
			dropdown.selectEl.setAttribute('aria-label', t('v2.bindings.filter'));
			dropdown.onChange((value) => {
				if (!this.alive) return;
				this.filter = value;
				this.page = 0;
				this.renderRows();
			});
		});
		new Setting(this.el)
			.setName(t('v2.bindings.accept-suggestions'))
			.setDesc(t('v2.bindings.accept-all-help'))
			.addButton((button) => {
				this.acceptAll = button;
				button.setButtonText(t('v2.bindings.accept-all'));
				button.buttonEl.dataset.action = 'accept-all-bindings';
				button.onClick(() => {
					if (!this.alive) return;
					const count = acceptSuggestedReviewBindings(
						this.draft,
						this.cards,
						this.connections.map((connection) => connection.connectionId),
						this.currentSuggestions?.() ?? this.suggestions,
						this.selected,
					);
					this.message.textContent = '';
					this.renderRows();
					new Notice(t('v2.bindings.accepted-all', { count }));
				});
			});
		this.el.append(this.status, this.list, this.message);
		const controls = document.createElement('div');
		this.el.append(controls);
		this.pager = new Setting(controls);
		this.renderRows();
	}
	private renderRows(): void {
		if (this.rowsOwner) this.removeChild(this.rowsOwner);
		const owner = this.addChild(new Component());
		this.rowsOwner = owner;
		let active = true;
		owner.register(() => {
			active = false;
		});
		this.list.replaceChildren();
		const rows = bindingReviewRows(
			this.cards,
			this.draft.jira.connectionBindings,
			this.connections.map((connection) => connection.connectionId),
		);
		this.acceptAll.setDisabled(
			!suggestedReviewBindings(
				this.draft,
				this.cards,
				this.connections.map((connection) => connection.connectionId),
				this.currentSuggestions?.() ?? this.suggestions,
				this.selected,
			).length,
		);
		const query = this.query.trim().toLocaleLowerCase();
		const filtered = rows.filter(
			(row) =>
				(this.filter === 'all' ||
					row.status === this.filter ||
					(this.filter === 'review' && row.status === 'outside')) &&
				(!query ||
					[row.path, row.issueKey, row.card?.summary].some((value) =>
						value?.toLocaleLowerCase().includes(query),
					)),
		);
		this.page = Math.min(this.page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
		this.status.textContent = t('v2.bindings.counts', {
			total: rows.length,
			confirmed: rows.filter((row) => row.status === 'confirmed').length,
			review: rows.filter((row) => row.status === 'review' || row.status === 'outside').length,
		});
		const visible = filtered.slice(this.page * pageSize, (this.page + 1) * pageSize);
		if (!visible.length)
			new Setting(this.list).setName(t('v2.bindings.empty')).setDesc(t('v2.bindings.empty-help'));
		for (const row of visible) {
			const setting = new Setting(this.list).setName(row.card?.summary || row.card?.file.basename || row.path);
			setting.settingEl.dataset.bindingPath = row.path;
			const description = (): string =>
				`${row.issueKey || '—'} · ${row.path}\n${t(`v2.bindings.state-${row.status}`)}`;
			setting.setDesc(description());
			let confirm: ButtonComponent | undefined;
			const current =
				this.selected.get(row.path) ?? row.binding?.connectionId ?? this.suggestions.get(row.path) ?? '';
			let selected = this.connections.some((connection) => connection.connectionId === current) ? current : '';
			const update = (): void => {
				const unchanged = row.status === 'confirmed' && row.binding?.connectionId === selected;
				confirm?.setButtonText(t(unchanged ? 'v2.bindings.confirmed' : 'v2.bindings.confirm'));
				confirm?.setDisabled(!selected || unchanged || !row.card || !bindingKeyValid(row.card.issueKey));
				setting.setDesc(
					description() +
						(row.status === 'unbound' && selected && this.suggestions.get(row.path) === selected
							? `\n${t('v2.bindings.suggested')}`
							: '') +
						(row.binding && selected !== row.binding.connectionId
							? `\n${t('v2.bindings.selection-pending')}`
							: ''),
				);
			};
			if (row.card && bindingKeyValid(row.card.issueKey)) {
				setting.addDropdown((dropdown) => {
					dropdown.addOption('', t('v2.choose-connection'));
					for (const connection of this.connections)
						dropdown.addOption(connection.connectionId, connection.name || connection.connectionId);
					dropdown.setValue(selected);
					dropdown.selectEl.setAttribute('aria-label', t('v2.connection-for-note', { path: row.path }));
					dropdown.onChange((value) => {
						if (!active || !this.alive) return;
						selected = value;
						this.selected.set(row.path, value);
						this.acceptAll.setDisabled(
							!suggestedReviewBindings(
								this.draft,
								this.cards,
								this.connections.map((connection) => connection.connectionId),
								this.currentSuggestions?.() ?? this.suggestions,
								this.selected,
							).length,
						);
						update();
					});
				});
				setting.addButton((button) => {
					confirm = button;
					button.buttonEl.dataset.action = 'confirm-binding';
					button.buttonEl.setAttribute('aria-label', t('v2.bind-note', { path: row.path }));
					button.onClick(() => {
						if (!active || !this.alive) return;
						try {
							confirmReviewBinding(
								this.draft,
								row,
								selected,
								this.connections.map((connection) => connection.connectionId),
							);
							this.message.textContent = '';
							this.renderRows();
						} catch (error) {
							this.message.textContent = t(
								error instanceof Error && error.message === 'binding-duplicate'
									? 'v2.bindings.duplicate'
									: 'v2.bindings.unavailable',
							);
						}
					});
				});
			}
			if (this.draft.jira.connectionBindings.some((binding) => binding.path === row.path))
				setting.addExtraButton((button) => {
					button.setIcon('unlink').setTooltip(t('v2.bindings.remove'));
					button.extraSettingsEl.dataset.action = 'remove-binding';
					button.onClick(() => {
						if (!active || !this.alive) return;
						removeReviewBinding(this.draft, row.path);
						this.message.textContent = '';
						this.renderRows();
					});
				});
			update();
		}
		this.pager.setName(
			t('v2.bindings.page', {
				from: filtered.length ? this.page * pageSize + 1 : 0,
				to: Math.min(filtered.length, (this.page + 1) * pageSize),
				total: filtered.length,
			}),
		);
		this.pager.clear();
		for (const [direction, key] of [
			[-1, 'previous'],
			[1, 'next'],
		] as const)
			this.pager.addButton((button) => {
				button
					.setButtonText(t(`v2.bindings.${key}`))
					.setDisabled(direction < 0 ? this.page === 0 : (this.page + 1) * pageSize >= filtered.length);
				button.buttonEl.dataset.action = `bindings-${key}`;
				button.onClick(() => {
					if (!active || !this.alive) return;
					this.page += direction;
					this.renderRows();
				});
			});
	}
}
