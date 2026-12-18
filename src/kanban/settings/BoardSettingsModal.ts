import { Component, Modal, Notice, Setting } from 'obsidian';
import type { App } from 'obsidian';
import type { BoardConfigV2, CardSnapshot, Scalar, KanbanDefaultsV1 } from '../../interfaces/kanban';
import type { BoardDraftSaveResultV2 } from '../config/boardDraft';
import { createBoardDraft } from '../config/boardDraft';
import { CollapsibleSection } from '../../settings/CollapsibleSection';
import { ColumnEditor } from './ColumnEditor';
import { SettingsEditor } from './SettingsEditor';
import { PresentationDraftV2 } from '../config/settingsDraft';
import { CreationSettingsDraftV2 } from '../config/creationSettings';
import { CreationSettingsEditor } from './CreationSettingsEditor';
import { JiraBindingsEditor } from './JiraBindingsEditor';
import { RoutingEditor } from './RoutingEditor';
import { routingDraftError, type RoutingMetadataV2 } from './routingDraft';
import { routingReason } from '../moveMessages';
import { useTranslations } from '../../localization/translator';
import type { NativeFieldKind } from '../fieldPresentation';

const t = useTranslations('kanban').t;
export interface BoardSettingsContextV2 {
	config: BoardConfigV2;
	property: string;
	values: Scalar[];
	cards: readonly CardSnapshot[];
	connections: readonly { connectionId: string; name: string }[];
	connectionSuggestions?: ReadonlyMap<string, string>;
	currentConnectionSuggestions?: () => ReadonlyMap<string, string>;
	readRoutingMetadata?: (path: string, ctime: number, connectionId: string) => Promise<RoutingMetadataV2>;
	defaults?: KanbanDefaultsV1;
	issuesFolder?: string;
	templatePath?: string;
	nativePropertyOrder?: readonly string[];
	layout?: {
		properties: readonly string[];
		sample?: CardSnapshot;
		propertyKinds?: ReadonlyMap<string, NativeFieldKind>;
	};
	apply(draft: BoardConfigV2): Promise<BoardDraftSaveResultV2>;
	refresh(): Promise<BoardDraftSaveResultV2 | null>;
}
export class BoardSettingsModal extends Modal {
	private owner: Component | null = null;
	private saving = false;
	private alive = false;
	constructor(
		app: App,
		private readonly context: BoardSettingsContextV2,
	) {
		super(app);
	}
	onOpen(): void {
		this.alive = true;
		this.contentEl.replaceChildren();
		this.contentEl.classList.add('jira-kanban-settings-v2');
		this.modalEl?.classList.add('jira-kanban-settings-modal');
		const owner = new Component();
		owner.load();
		this.owner = owner;
		const draft = createBoardDraft(this.context.config);
		let columnsEditor: ColumnEditor | undefined;
		let routingEditor: RoutingEditor | undefined;
		let routingErrorShown = false;
		const presentationDraft = new PresentationDraftV2(
			draft,
			'view',
			this.context.defaults,
			this.context.nativePropertyOrder,
		);
		const presentationEditor = owner.addChild(
			new SettingsEditor(this.app, {
				draft: presentationDraft,
				properties: this.context.layout?.properties ?? [],
				sample: this.context.layout?.sample,
				propertyKinds: this.context.layout?.propertyKinds,
				renderViewAppearance: (container, active) => {
					new Setting(container).setName(t('v2.unlisted-policy')).addDropdown((dropdown) => {
						dropdown
							.addOption('column', t('v2.unlisted-column'))
							.addOption('hidden', t('v2.unlisted-hidden'))
							.setValue(draft.unlistedPolicy);
						dropdown.selectEl.dataset.viewUnlistedPolicy = '';
						dropdown.selectEl.setAttribute('aria-label', t('v2.unlisted-policy'));
						dropdown.onChange((value) => {
							if (this.alive && active()) draft.unlistedPolicy = value as BoardConfigV2['unlistedPolicy'];
						});
					});
					new Setting(container)
						.setName(t('v2.unbound.show'))
						.setDesc(t('v2.unbound.setting-help'))
						.addToggle((toggle) => {
							toggle.toggleEl.dataset.unboundJiraIndicator = '';
							toggle.setValue(draft.showUnboundJiraIndicator !== false).onChange((value) => {
								if (this.alive && active()) draft.showUnboundJiraIndicator = value;
							});
						});
				},
				onChange: () => columnsEditor?.refreshAppearance(),
			}),
		);
		this.setTitle(t('v2.settings'));
		new Setting(this.contentEl)
			.setName(t('v2.mode'))
			.setDesc(t('v2.native-grouping', { property: this.context.property }))
			.addDropdown((dropdown) => {
				for (const mode of ['unconfigured', 'local', 'jira']) dropdown.addOption(mode, t(`v2.mode-${mode}`));
				dropdown.setValue(draft.mode);
				dropdown.selectEl.setAttribute('aria-label', t('v2.mode'));
				dropdown.onChange((value) => {
					if (this.alive) draft.mode = value as BoardConfigV2['mode'];
				});
			});
		const section = (id: string, title: string, render: (container: HTMLElement) => void): CollapsibleSection => {
			const section = new CollapsibleSection(
				null,
				this.contentEl,
				{ render },
				title,
				false,
				undefined,
				owner,
				true,
			);
			section.getContainer().dataset.section = id;
			return section;
		};
		const columnsSection = section(
			'columns',
			t('v2.layout.columns', { count: draft.columnsByProperty[this.context.property]?.length ?? 0 }),
			(container) => {
				columnsEditor = owner.addChild(
					new ColumnEditor(
						draft,
						this.context.property,
						this.context.values,
						() => {
							columnsSection.setTitle(
								t('v2.layout.columns', {
									count: draft.columnsByProperty[this.context.property]?.length ?? 0,
								}),
							);
							routingEditor?.refresh();
						},
						() => presentationDraft.effective(),
						(columnId) => {
							if (routingSection.getHeader().getAttribute('aria-expanded') === 'false')
								routingSection.getHeader().click();
							routingEditor?.focusColumn(columnId);
							routingSection.getHeader().scrollIntoView({ block: 'nearest' });
						},
					),
				);
				container.append(columnsEditor.el);
			},
		);
		presentationEditor.render(this.contentEl);
		const creationEditor = owner.addChild(
			new CreationSettingsEditor(
				new CreationSettingsDraftV2(
					draft,
					'view',
					this.context.defaults,
					this.context.issuesFolder,
					this.context.templatePath,
				),
				this.app,
			),
		);
		creationEditor.render(this.contentEl);
		section('jira-bindings', t('v2.review-bindings'), (container) => {
			new Setting(container).setDesc(t('v2.binding-help'));
			container.append(
				owner.addChild(
					new JiraBindingsEditor(
						draft,
						this.context.cards,
						this.context.connections,
						this.context.connectionSuggestions,
						this.context.currentConnectionSuggestions,
					),
				).el,
			);
		});
		const routingSection = section('routing', t('v2.routing.title'), (container) => {
			routingEditor = owner.addChild(
				new RoutingEditor(draft, {
					cards: this.context.cards,
					connections: this.context.connections,
					read: this.context.readRoutingMetadata,
					changed: () => {
						if (routingErrorShown) {
							message.textContent = '';
							routingErrorShown = false;
						}
					},
				}),
			);
			container.append(routingEditor.el);
		});
		routingSection.setDescription(t('v2.routing.automatic'));
		const message = document.createElement('div');
		message.setAttribute('role', 'status');
		this.contentEl.append(message);
		const footer = new Setting(this.contentEl);
		footer.settingEl.classList.add('jira-kanban-settings-actions');
		footer.infoEl.hidden = true;
		const cancel = document.createElement('button');
		cancel.textContent = t('v2.cancel');
		cancel.dataset.action = 'cancel-board-settings';
		owner.registerDomEvent(cancel, 'click', () => this.close());
		const apply = document.createElement('button');
		apply.textContent = t('v2.apply');
		apply.className = 'mod-cta';
		apply.dataset.action = 'apply-board-settings';
		const refresh = document.createElement('button');
		refresh.textContent = t('refresh');
		refresh.hidden = true;
		refresh.hide();
		owner.registerDomEvent(refresh, 'click', () => {
			void this.context.refresh().then(
				(result) => {
					if (!this.alive) return;
					if (result?.kind === 'confirmed') this.close();
					else message.textContent = t('v2.save-unconfirmed');
				},
				() => {
					if (this.alive) message.textContent = t('v2.save-unconfirmed');
				},
			);
		});
		owner.registerDomEvent(apply, 'click', () => {
			if (this.saving) return;
			if (!creationEditor.valid) {
				message.textContent = t('v2.creation.invalid-path');
				return;
			}
			if (!presentationEditor.valid) {
				message.textContent = t('v2.appearance.invalid-width');
				return;
			}
			const routingError = routingDraftError(draft);
			if (routingError) {
				routingErrorShown = true;
				message.textContent = routingReason(routingError);
				if (routingSection.getHeader().getAttribute('aria-expanded') === 'false')
					routingSection.getHeader().click();
				return;
			}
			this.saving = true;
			apply.disabled = true;
			void this.context
				.apply(draft)
				.then(
					(result) => {
						if (!this.alive) return;
						if (result.kind === 'confirmed') this.close();
						else {
							message.textContent = t('v2.save-unconfirmed');
							refresh.hidden = false;
							refresh.show();
						}
					},
					() => {
						if (this.alive) {
							new Notice(t('v2.save-conflict'));
							apply.disabled = false;
						}
					},
				)
				.finally(() => {
					this.saving = false;
				});
		});
		footer.controlEl.append(cancel, apply, refresh);
	}
	onClose(): void {
		this.alive = false;
		this.owner?.unload();
		this.owner = null;
		this.contentEl.replaceChildren();
	}
}
