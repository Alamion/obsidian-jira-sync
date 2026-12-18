import { Component } from 'obsidian';
import type { BasesView, QueryController, BasesEntry, TFile } from 'obsidian';
import type { KanbanRuntime, KanbanViewSource } from './kanbanRuntime';
import { sameCard } from './kanbanRuntime';
import { BoardDrag } from './boardDrag';
import { canRequestScopedMutation } from '../api/nodeMutationTransport';
import { resolveKanbanConnections } from '../tools/kanbanConnection';
import { isLocalCard } from '../tools/cacheUtils';
import { kanbanMappings } from '../tools/mapObsidianJiraFields';
import { isSupportedMoveField } from './movePermissions';
import { moveReason } from './moveMessages';
import { KanbanMoveModal } from '../modals/kanbanMove';
import type { TargetPermission, IssueRef } from '../interfaces/kanban';
import type { BoardConfigV1, CardSnapshot } from '../interfaces/kanban';
import {
	getGrouping,
	getPropertyOrder,
	parseBoardConfig,
	patchBoardConfig,
	resetLegacyGroupOrder,
	scalarId,
	normalizeProperty,
} from './boardConfig';
import type { BoardModel, BoardSnapshot } from './boardModel';
import { buildBoard, snapshotResults } from './boardModel';
import { KanbanCard } from './cardRenderer';
import { KanbanColumnsModal } from '../modals/kanbanColumns';
import { useTranslations } from '../localization/translator';
import { V2BoardSurface } from './V2BoardSurface';
import { decodeBoardConfig } from './config/boardCodec';
import { jiraOperationConfigV2 } from './config/operationConfig';

const t = useTranslations('kanban').t;
interface ColumnShell {
	component: Component;
	el: HTMLElement;
	body: HTMLElement;
	title: HTMLElement;
	count: HTMLElement;
	toggle: HTMLButtonElement;
	empty: HTMLElement;
}

/** Called by the capability wrapper; importing this module never evaluates a Bases subclass. */
export function createJiraKanbanViewClass(
	Base: typeof BasesView,
	resolveJiraBaseUrl: (card: CardSnapshot) => string | undefined = () => undefined,
	runtime?: KanbanRuntime,
): new (controller: QueryController, containerEl: HTMLElement) => BasesView {
	return class JiraKanbanView extends Base {
		type = 'jira-kanban';
		private root = document.createElement('div');
		private warning = document.createElement('div');
		private boardEl = document.createElement('div');
		private columnsButton = document.createElement('button');
		private columns = new Map<string, ColumnShell>();
		private cards = new Map<string, KanbanCard>();
		private latest: { snapshot: BoardSnapshot; config: BoardConfigV1; readOnly: boolean } | null = null;
		private frame: number | null = null;
		private frameWindow: Window | null = null;
		private generation = 0;
		private sourceSequence = 0;
		private sourceVersions = new Map<string, { file: CardSnapshot['file']; signature: string; version: number }>();
		private drag: BoardDrag | null = null;
		private notices = document.createElement('div');
		private noticeOwner: Component | null = null;
		private sourceView: KanbanViewSource;
		private refreshing = false;
		private moveModal: KanbanMoveModal | null = null;
		private disposed = false;
		private legacyReset = false;
		private v2: V2BoardSurface | null = null;
		private nativeEntries = new Map<TFile, BasesEntry>();

		constructor(controller: QueryController, containerEl: HTMLElement) {
			super(controller);
			// eslint-disable-next-line @typescript-eslint/no-this-alias -- QueryController subclasses need a stable self reference in the returned source view.
			const self = this;
			this.sourceView = {
				get name() {
					return self.config.name;
				},
				config: () => {
					const decoded = decodeBoardConfig(this.config.get('jiraKanban'));
					return decoded.kind === 'v2' || decoded.kind === 'absent'
						? jiraOperationConfigV2(decoded.config)
						: parseBoardConfig(this.config.get('jiraKanban')).config;
				},
				get rawConfig() {
					return decodeBoardConfig(self.config.get('jiraKanban')).kind === 'v2'
						? () => self.config.get('jiraKanban')
						: undefined;
				},
				source: (ref: IssueRef) => {
					if (this.v2) return this.v2.source(ref);
					const latest = this.latest;
					const card = latest?.snapshot.cards.get(ref.filePath);
					const parsed = parseBoardConfig(this.config.get('jiraKanban'));
					if (this.disposed || !latest || parsed.readOnly || !card || !sameCard(ref, card)) return null;
					return {
						file: card.file,
						config: parsed.config,
						groupingProperty: getGrouping(this.config, parsed.config).property,
						dataGeneration: this.sourceVersion(card),
						scopedIssueCount:
							latest.snapshot.scopedIssues.get(JSON.stringify([ref.connectionId, ref.issueKey]))
								?.length ?? 0,
					};
				},
			};
			if (runtime) {
				this.register(runtime.registerView(this.sourceView));
				this.register(runtime.subscribe(() => this.updateMoveState()));
				this.register(
					runtime.subscribePresentation(() => {
						if (this.v2) this.onDataUpdated();
					}),
				);
			}
			this.root.className = 'jira-kanban';
			this.warning.className = 'jira-kanban-warning';
			this.warning.setAttribute('role', 'status');
			this.boardEl.className = 'jira-kanban-board';
			this.columnsButton.textContent = t('columns');
			this.columnsButton.dataset.action = 'columns';
			const toolbar = document.createElement('div');
			toolbar.className = 'jira-kanban-toolbar';
			toolbar.append(this.columnsButton);
			this.notices.className = 'jira-kanban-notices';
			this.notices.setAttribute('role', 'status');
			this.root.append(toolbar, this.warning, this.notices, this.boardEl);
			containerEl.append(this.root);
			this.registerDomEvent(this.columnsButton, 'click', () => {
				if (this.v2) return;
				new KanbanColumnsModal(
					this.app,
					this.config,
					this.allProperties,
					() => this.onDataUpdated(),
					runtime?.plugin,
					() => [...(this.latest?.snapshot.cards.values() ?? [])],
				).open();
			});
			this.registerEvent(
				this.app.vault.on('rename', (file, oldPath) => {
					if (this.v2 && 'stat' in file) this.v2.followFileEvent(file as CardSnapshot['file'], oldPath);
					const parsed = parseBoardConfig(this.config.get('jiraKanban'));
					if (
						!parsed.readOnly &&
						parsed.config.connectionBindings.some((binding) => binding.path === oldPath)
					) {
						this.saveBindings((board) => {
							for (const binding of board.connectionBindings)
								if (binding.path === oldPath) binding.path = file.path;
						});
					}
				}),
			);
			this.registerEvent(
				this.app.vault.on('delete', (file) => {
					if (this.v2 && 'stat' in file)
						this.v2.followFileEvent(file as CardSnapshot['file'], file.path, true);
					const parsed = parseBoardConfig(this.config.get('jiraKanban'));
					if (
						!parsed.readOnly &&
						parsed.config.connectionBindings.some((binding) => binding.path === file.path)
					) {
						this.saveBindings((board) => {
							board.connectionBindings = board.connectionBindings.filter(
								(binding) => binding.path !== file.path,
							);
						});
					}
				}),
			);
			this.register(() => {
				this.disposed = true;
				this.drag?.destroy();
				this.moveModal?.close();
				if (this.frame !== null) this.frameWindow?.cancelAnimationFrame(this.frame);
				this.frame = null;
				this.frameWindow = null;
				this.latest = null;
				this.nativeEntries.clear();
				this.cards.clear();
				this.sourceVersions.clear();
				this.columns.clear();
				this.root.remove();
			});
			// Issue notices do not depend on query results, including a completely filtered board.
			this.updateMoveState();
		}
		/** An unrelated query update must not cancel another issue's in-flight intent. */
		private sourceVersion(card: CardSnapshot, configuration?: string): number {
			if (configuration === undefined) {
				const parsed = parseBoardConfig(this.config.get('jiraKanban'));
				configuration = JSON.stringify([
					getGrouping(this.config, parsed.config).property,
					parsed.config,
					parsed.readOnly,
				]);
			}
			const signature = JSON.stringify([
				card.issueRef,
				card.fileCtime,
				card.actualGroupValue,
				configuration,
				this.latest?.snapshot.scopedIssues.get(JSON.stringify([card.issueRef?.connectionId, card.issueKey]))
					?.length,
			]);
			const previous = this.sourceVersions.get(card.filePath);
			if (previous?.file === card.file && previous.signature === signature) return previous.version;
			const version = ++this.sourceSequence;
			this.sourceVersions.set(card.filePath, { file: card.file, signature, version });
			return version;
		}
		private saveBindings(patch: (board: BoardConfigV1) => void): void {
			try {
				patchBoardConfig(this.config, patch);
			} catch {
				this.warning.textContent = t('save-error');
			}
		}
		onDataUpdated(): void {
			if (this.disposed) return;
			this.nativeEntries = new Map(this.data.data.map((entry) => [entry.file, entry]));
			this.drag?.destroy();
			this.drag = null;
			this.generation++;
			try {
				const decoded = decodeBoardConfig(this.config.get('jiraKanban'));
				if (decoded.kind !== 'legacy') {
					this.latest = null;
					this.sourceVersions.clear();
					this.columnsButton.disabled = true;
					this.columnsButton.parentElement!.hidden = true;
					this.warning.hidden = true;
					this.boardEl.hidden = true;
					if (!this.v2) {
						for (const card of this.cards.values()) this.removeChild(card);
						this.cards.clear();
						this.boardEl.replaceChildren();
						this.v2 = this.addChild(
							new V2BoardSurface(
								this.app,
								this.config,
								this.sourceView,
								runtime,
								() => this.onDataUpdated(),
								(file, properties) => {
									if (this.disposed) return null;
									const entry = this.nativeEntries.get(file);
									if (!entry || entry.file.path !== file.path) return null;
									return new Map(
										properties.map((property) => {
											try {
												return [property, entry.getValue(normalizeProperty(property))] as const;
											} catch {
												return [property, null] as const;
											}
										}),
									);
								},
							),
						);
						this.root.append(this.v2.el);
					}
					this.v2.update(this.data, decoded);
					this.root.dataset.groupProperty = this.v2.groupingProperty;
					this.updateMoveState();
					return;
				}
				if (this.v2) {
					this.removeChild(this.v2);
					this.v2 = null;
				}
				this.columnsButton.parentElement!.hidden = false;
				this.warning.hidden = false;
				this.boardEl.hidden = false;
				if (resetLegacyGroupOrder(this.config)) {
					this.legacyReset = true;
					this.latest = null;
					this.sourceVersions.clear();
					this.warning.textContent = t('legacy-group-order');
					return;
				}
				const parsed = parseBoardConfig(this.config.get('jiraKanban'));
				const grouping = getGrouping(this.config, parsed.config);
				const snapshot = snapshotResults(
					this.data,
					parsed.config,
					grouping.property,
					getPropertyOrder(this.config, parsed.config),
				);
				if (runtime) {
					const resolved = resolveKanbanConnections(
						this.data.data
							.filter((entry) => !isLocalCard(runtime.plugin, entry.file))
							.map((entry) => ({
								filePath: entry.file.path,
								issueKey: snapshot.cards.get(entry.file.path)?.issueKey ?? '',
								urls: ['self', 'link', 'openLink'].map((name) => {
									try {
										return entry.getValue(normalizeProperty('note.' + name))?.toString();
									} catch {
										return undefined;
									}
								}),
							})),
						runtime.plugin.settings.connections,
						parsed.config.connectionBindings,
					);
					const mutationAvailable = canRequestScopedMutation();
					snapshot.scopedIssues.clear();
					for (const card of snapshot.cards.values()) {
						const resolution = resolved.get(card.filePath);
						card.issueRef = resolution?.kind === 'resolved' ? resolution.issueRef : null;
						card.readOnlyReason = resolution?.kind === 'blocked' ? resolution.reason : undefined;
						if (card.issueRef) {
							const key = JSON.stringify([card.issueRef.connectionId, card.issueKey]);
							const paths = snapshot.scopedIssues.get(key) ?? [];
							paths.push(card.filePath);
							snapshot.scopedIssues.set(key, paths);
						}
						const mapping = snapshot.property.startsWith('note.')
							? kanbanMappings(runtime.plugin)[snapshot.property.slice(5)]
							: undefined;
						const field = mapping?.jiraFieldName ?? snapshot.property.slice(5);
						if (
							parsed.readOnly ||
							card.actualGroupValue.kind === 'multi-value' ||
							!mapping ||
							(field !== 'status' && !isSupportedMoveField(field)) ||
							(snapshot.property === parsed.config.fields.status) !== (field === 'status')
						)
							card.readOnlyReason = 'field-read-only';
						if (!card.readOnlyReason && !mutationAvailable)
							card.readOnlyReason = 'mutation-transport-unavailable';
						this.restoreMarks(card);
						runtime.consume(card, snapshot.property);
					}
				}
				this.latest = { snapshot, config: parsed.config, readOnly: parsed.readOnly };
				for (const path of this.sourceVersions.keys())
					if (!snapshot.cards.has(path)) this.sourceVersions.delete(path);
				const configuration = JSON.stringify([grouping.property, parsed.config, parsed.readOnly]);
				for (const card of snapshot.cards.values()) this.sourceVersion(card, configuration);
				// Render Values synchronously; neither this view nor the card retains the native entries.
				for (const entry of this.data.data) {
					const card = snapshot.cards.get(entry.file.path);
					if (!card) continue;
					const context = {
						app: this.app,
						values: new Map(
							card.properties.map(({ property }) => {
								try {
									return [property, entry.getValue(normalizeProperty(property))] as const;
								} catch {
									return [property, null] as const;
								}
							}),
						),
						jiraBaseUrl: resolveJiraBaseUrl(card),
						canMove: !!runtime && !!card.issueRef && !card.readOnlyReason && !card.pending,
						moveTo: (path: string) => this.moveTo(path),
						refreshPending: () => {
							void this.refreshPending();
						},
					};
					const rendered = this.cards.get(card.cardId);
					if (rendered) rendered.update(card, context);
					else
						this.cards.set(
							card.cardId,
							this.addChild(new KanbanCard(card, (path) => this.openNote(path), context)),
						);
				}

				this.warning.textContent = parsed.warning
					? t(parsed.warning)
					: this.legacyReset
						? t('legacy-group-order')
						: '';
				this.columnsButton.disabled = parsed.readOnly;
				this.scheduleRender();
			} catch {
				// A failed query cannot keep authorizing a previously captured source intent.
				this.latest = null;
				this.sourceVersions.clear();
				this.warning.textContent = t('save-error');
			}
		}
		private restoreMarks(card: CardSnapshot): void {
			if (!runtime) return;
			try {
				card.pending =
					runtime.store
						.pending()
						.find(
							(entry) =>
								entry.issueKey === card.issueKey &&
								(card.issueRef
									? entry.connectionId === card.issueRef.connectionId
									: entry.filePath === card.filePath && entry.fileCtime === card.fileCtime),
						) ?? null;
				card.outdatedStatus = runtime.store
					.outdated()
					.find(
						(entry) =>
							(card.issueRef ? entry.connectionId === card.issueRef.connectionId : true) &&
							entry.issueKey === card.issueKey &&
							entry.filePath === card.filePath &&
							entry.fileCtime === card.fileCtime,
					);
			} catch {
				card.readOnlyReason = 'unsupported-kanban-store';
			}
		}
		private updateMoveState(): void {
			if (!runtime || this.disposed) return;
			this.v2?.updateOperationState();
			if (this.v2) {
				if (this.noticeOwner) this.removeChild(this.noticeOwner);
				this.noticeOwner = null;
				this.notices.replaceChildren();
				this.notices.hidden = true;
				return;
			}
			this.notices.hidden = false;
			for (const card of this.latest?.snapshot.cards.values() ?? []) {
				this.restoreMarks(card);
				this.cards.get(card.cardId)?.setMoveState(
					card,
					() => {
						void this.refreshPending();
					},
					!card.issueRef || runtime.isBusy(card.issueRef),
				);
			}
			if (this.noticeOwner) this.removeChild(this.noticeOwner);
			const noticeOwner = this.addChild(new Component());
			this.noticeOwner = noticeOwner;
			this.notices.replaceChildren();
			const add = (key: string, message: string, pending = false): void => {
				const notice = document.createElement('div');
				notice.className = 'jira-kanban-issue-notice';
				notice.dataset.key = key;
				notice.textContent = key ? key + ': ' + message : message;
				if (pending) {
					const button = document.createElement('button');
					button.textContent = t('refresh');
					button.dataset.action = 'refresh-pending';
					button.disabled = this.refreshing;
					noticeOwner.registerDomEvent(button, 'click', () => {
						void this.refreshPending();
					});
					notice.append(button);
				}
				this.notices.append(notice);
			};
			try {
				const pending = runtime.store.pending();
				for (const entry of pending) {
					add(
						entry.issueKey,
						t('pending-sync') +
							'. ' +
							moveReason(entry.reason) +
							' ' +
							(entry.lastProblem ? moveReason(entry.lastProblem) : ''),
						true,
					);
				}
				for (const [key, notice] of runtime.notices) {
					if (pending.some((entry) => key === JSON.stringify([entry.connectionId, entry.issueKey]))) continue;
					const result = notice.result;
					add(
						notice.issueKey,
						notice.waiting
							? t('move-updating')
							: 'reason' in result
								? moveReason(result.reason)
								: t(result.kind === 'success' ? 'move-success' : 'move-no-op'),
					);
				}
			} catch {
				if (!this.v2) add('', moveReason('unsupported-kanban-store'));
			}
			if (runtime.problem && !this.v2) add('', moveReason(runtime.problem));
		}
		private async refreshPending(): Promise<void> {
			if (!runtime || this.refreshing) return;
			this.refreshing = true;
			this.updateMoveState();
			try {
				await runtime.service.refreshPending('explicit');
			} catch {
				runtime.problem = 'kanban-operation-failed';
			} finally {
				this.refreshing = false;
				this.updateMoveState();
			}
		}
		private targets(): Array<{ id: string; label: string }> {
			const latest = this.latest;
			return latest
				? buildBoard(latest.snapshot, latest.config).columns.map((column) => ({
						id: column.id,
						label: column.kind === 'configured' ? column.label : t(column.kind),
					}))
				: [];
		}
		private async preflight(
			path: string,
			publish: (permissions: TargetPermission[]) => void,
		): Promise<TargetPermission[]> {
			const card = this.latest?.snapshot.cards.get(path);
			if (!runtime || !card?.issueRef || card.readOnlyReason || card.pending) return [];
			const generation = this.sourceVersion(card);
			const result = await runtime.run(this.sourceView, card.issueRef, (service) =>
				service.preflight(
					card.issueRef!,
					this.targets().map((target) => target.id),
					(permissions) => {
						if (this.isCurrentSource(path, generation)) publish(permissions);
					},
				),
			);
			const permissions =
				result ??
				this.targets().map(
					(target): TargetPermission => ({
						columnId: target.id,
						state: 'blocked',
						actionIds: [],
						reason: 'source-membership-changed',
					}),
				);
			if (this.isCurrentSource(path, generation)) publish(permissions);
			return permissions;
		}
		private moveTo(path: string): void {
			const card = this.latest?.snapshot.cards.get(path);
			if (!runtime || !card?.issueRef || card.pending || card.readOnlyReason) return;
			const generation = this.sourceVersion(card);
			this.moveModal?.close();
			this.moveModal = new KanbanMoveModal(
				this.app,
				card.issueKey,
				this.targets(),
				(publish) => this.preflight(path, publish),
				(id, action) => {
					void this.submit(path, id, generation, action);
				},
				this.jiraUrl(card),
			);
			this.moveModal.open();
		}
		private jiraUrl(card: CardSnapshot): string | undefined {
			const base = resolveJiraBaseUrl(card);
			return base ? base.replace(/\/$/, '') + '/browse/' + encodeURIComponent(card.issueKey) : undefined;
		}
		private isCurrentSource(path: string, version: number): boolean {
			const card = this.latest?.snapshot.cards.get(path);
			return !this.disposed && !!card && this.sourceVersion(card) === version;
		}
		private async submit(path: string, target: string, generation: number, action?: string): Promise<void> {
			const latest = this.latest,
				card = latest?.snapshot.cards.get(path);
			if (
				!runtime ||
				!latest ||
				!card?.issueRef ||
				!this.isCurrentSource(path, generation) ||
				this.disposed ||
				card.pending ||
				card.readOnlyReason
			)
				return;
			const result = await runtime.run(this.sourceView, card.issueRef, (service) =>
				service.move({
					operationId: 'move-' + crypto.randomUUID(),
					source: card.issueRef!,
					groupingProperty: latest.snapshot.property,
					sourceValue: card.actualGroupValue.kind === 'scalar' ? card.actualGroupValue.value : null,
					targetColumnId: target,
					dataGeneration: generation,
					chosenTransitionId: action,
				}),
			);
			if (
				result?.kind === 'blocked' &&
				result.reason === 'action-choice-required' &&
				!this.disposed &&
				this.isCurrentSource(path, generation)
			) {
				this.moveTo(path);
				return;
			}
			runtime.report(
				card.issueRef,
				result ?? { kind: 'blocked', operationId: '', reason: 'source-membership-changed' },
				{ view: this.sourceView, file: card.file, property: latest.snapshot.property },
			);
			const current = this.latest?.snapshot.cards.get(path);
			if (current) runtime.consume(current, this.latest!.snapshot.property);
		}
		private installDrag(): void {
			if (!runtime || this.disposed) return;
			this.drag = new BoardDrag(this.boardEl, {
				generation: () => this.generation,
				canDrag: (path) => {
					const card = this.latest?.snapshot.cards.get(path);
					return !!card?.issueRef && !card.readOnlyReason && !card.pending && !runtime.isBusy(card.issueRef);
				},
				preflight: (path, publish) => this.preflight(path, publish),
				drop: (path, target, generation) => {
					const card = this.latest?.snapshot.cards.get(path);
					if (generation === this.generation && card)
						void this.submit(path, target, this.sourceVersion(card));
				},
				permissions: (permissions) => this.showPermissions(permissions),
			});
		}
		private showPermissions(permissions: TargetPermission[]): void {
			for (const column of this.columns.values()) {
				const permission = permissions.find((item) => item.columnId === column.el.dataset.columnId);
				column.el.dataset.permission = permission?.state ?? 'idle';
				for (const state of ['checking', 'allowed', 'blocked'])
					column.el.classList.toggle('is-' + state, permission?.state === state);
				const reason = column.el.querySelector<HTMLElement>('.jira-kanban-target-reason');
				if (reason)
					reason.textContent = permission
						? permission.state === 'blocked'
							? '⊘ ' + moveReason(permission.reason ?? 'transition-unavailable')
							: t(permission.state)
						: '';
			}
		}

		private openNote(path: string): void {
			const current = this.latest?.snapshot.cards.get(path);
			if (
				!this.disposed &&
				current &&
				this.cards.has(path) &&
				this.app.vault.getFileByPath(path) === current.file
			)
				void this.app.workspace.openLinkText(path, '', false);
		}
		private scheduleRender(): void {
			if (this.frame !== null) return;
			// A Bases container can be adopted by a popout after construction.
			this.frameWindow = this.root.ownerDocument.defaultView ?? window;
			this.frame = this.frameWindow.requestAnimationFrame(() => {
				this.frame = null;
				this.frameWindow = null;
				if (this.disposed || !this.latest) return;
				const { snapshot, readOnly } = this.latest;
				let { config } = this.latest;
				try {
					if (
						!readOnly &&
						!Object.prototype.hasOwnProperty.call(config.columnsByProperty, snapshot.property)
					) {
						const values = new Map<string, string | number | boolean>();
						for (const card of snapshot.cards.values())
							if (card.actualGroupValue.kind === 'scalar')
								values.set(scalarId(card.actualGroupValue.value), card.actualGroupValue.value);
						config = patchBoardConfig(this.config, (board) => {
							if (!Object.prototype.hasOwnProperty.call(board.columnsByProperty, snapshot.property))
								board.columnsByProperty[snapshot.property] = [...values.values()].map(
									(value, index) => ({
										id: `column-${index}`,
										value,
										label: String(value),
										collapsed: false,
										wipLimit: null,
									}),
								);
						});
					}
				} catch {
					this.warning.textContent = t('save-error');
				}
				this.root.dataset.groupProperty = snapshot.property;
				this.latest = { snapshot, config, readOnly };
				this.render(buildBoard(snapshot, config), snapshot.property, readOnly);
				this.updateMoveState();
				this.installDrag();
			});
		}
		private render(model: BoardModel, property: string, readOnly: boolean): void {
			this.drag?.destroy();
			this.drag = null;
			const liveCards = new Set(model.cards.keys());
			for (const [id, card] of model.cards) this.cards.get(id)?.setRelations(card);
			const placeCard = (id: string, container: HTMLElement): void => {
				const pending = [{ id, container }];
				while (pending.length) {
					const next = pending.pop()!;
					const rendered = this.cards.get(next.id),
						card = model.cards.get(next.id);
					if (!rendered || !card) continue;
					next.container.append(rendered.el);
					for (let index = card.displayedChildren.length - 1; index >= 0; index--)
						pending.push({ id: card.displayedChildren[index], container: rendered.childrenEl });
				}
			};
			for (const [id, shell] of this.cards)
				if (!liveCards.has(id)) {
					this.removeChild(shell);
					this.cards.delete(id);
				}
			const liveColumns = new Set(model.columns.map((column) => JSON.stringify([property, column.id])));
			for (const [id, shell] of this.columns)
				if (!liveColumns.has(id)) {
					this.removeChild(shell.component);
					this.columns.delete(id);
				}
			for (const column of model.columns) {
				const columnKey = JSON.stringify([property, column.id]);
				let shell = this.columns.get(columnKey);
				if (!shell) {
					const component = this.addChild(new Component());
					const el = document.createElement('section');
					el.className = 'jira-kanban-column';
					el.dataset.columnId = column.id;
					const header = document.createElement('header');
					const title = document.createElement('span');
					title.className = 'jira-kanban-column-title';
					const count = document.createElement('span');
					count.className = 'jira-kanban-count';
					const toggle = document.createElement('button');
					toggle.dataset.action = 'toggle';
					const body = document.createElement('div');
					body.className = 'jira-kanban-column-body';
					body.dataset.dropZone = column.id;
					const empty = document.createElement('div');
					empty.className = 'jira-kanban-empty';
					empty.textContent = t('empty-column');
					body.append(empty);
					header.append(title, count, toggle);
					el.append(header, body);
					component.registerDomEvent(toggle, 'click', () => {
						try {
							patchBoardConfig(this.config, (board) => {
								const definition = board.columnsByProperty[property]?.find(
									(item) => item.id === column.id,
								);
								if (definition) definition.collapsed = !definition.collapsed;
							});
							this.onDataUpdated();
						} catch {
							this.warning.textContent = t('save-error');
						}
					});
					component.register(() => el.remove());
					shell = { component, el, body, title, count, toggle, empty };
					this.columns.set(columnKey, shell);
				}
				const label =
					column.kind === 'configured'
						? column.label
						: column.kind === 'unlisted'
							? t('unlisted')
							: t('no-value');
				if (!shell.el.querySelector('.jira-kanban-target-reason')) {
					const reason = document.createElement('div');
					reason.className = 'jira-kanban-target-reason';
					reason.setAttribute('role', 'status');
					shell.el.append(reason);
				}
				shell.el.dataset.label = label;
				shell.el.dataset.kind = column.kind;
				shell.title.textContent = label;
				shell.count.textContent = String(column.totalCount);
				shell.toggle.textContent = column.collapsed ? t('expand') : t('collapse');
				shell.toggle.hidden = column.kind !== 'configured';
				shell.toggle.disabled = readOnly;
				shell.toggle.setAttribute('aria-expanded', String(!column.collapsed));
				shell.el.classList.toggle('is-collapsed', column.collapsed);
				shell.body.hidden = column.collapsed;
				shell.empty.hidden = column.totalCount !== 0;
				shell.el.style.setProperty('--jira-kanban-accent', column.color ?? 'var(--text-muted)');
				this.boardEl.append(shell.el);
				for (const id of column.cardIds) placeCard(id, shell.body);
			}
		}
	};
}
