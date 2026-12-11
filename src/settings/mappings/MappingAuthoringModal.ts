import { Component, Modal, Notice, Platform, Setting, type ButtonComponent, type ExtraButtonComponent } from 'obsidian';
import type JiraPlugin from '../../main';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, drawSelection, keymap, placeholder, tooltips } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';
import {
	autocompletion,
	acceptCompletion,
	startCompletion,
	completionKeymap,
	closeCompletion,
	completionStatus,
	pickedCompletion,
} from '@codemirror/autocomplete';
import { inspectorLayout } from '../../kanban/inspectorLayout';
import { ConfirmModal } from '../../modals/ConfirmModal';
import { useTranslations } from '../../localization/translator';
import { JsonInspector } from '../inspection/JsonInspector';
import {
	mappingCompletionIndex,
	mappingCompletionMatches,
	mergeMappingCompletionIndexes as mergeIndexes,
	type MappingCompletionIndex,
} from './completions';
import { MappingTestInputs } from './MappingTestInputs';
import { TemporaryTests, type TemporaryTestInputs } from './temporaryTests';
import { MappingSampleController } from './sampleController';
import { sampleFailureMessage } from './sampleFailure';
import {
	MappingPreviewClient,
	approvedPreviewTarget,
	browserPreviewBinding,
	currentPreviewTarget,
} from './preview/client';
import { formatPreviewValue } from './preview/protocol';
import { mappingSettingsSnapshot, saveMappingRecord, type MappingRecord } from './mappingRecords';
import { mappingAssistanceDelayMs, previewPolicy } from './preview/policy';
import type { MappingDirection } from '../../tools/mappingSource';
import type { BuiltinMappingDraft } from './builtinCatalog';
import { BuiltinCatalogModal } from './BuiltinCatalogModal';

const t = useTranslations('settings.authoring').t;
interface EditorCell {
	editor: EditorView;
	client: MappingPreviewClient;
	result: HTMLElement;
	label: HTMLElement;
	completionHint: HTMLElement;
	revision: number;
	token: number;
	tested: boolean;
	timer?: number;
}
let sessions = 0;

/** One record; only Save persists. Assistance runs in disposable guests after a quiet input interval. */
export class MappingAuthoringModal extends Modal {
	private owner = new Component();
	private cells = new Map<MappingDirection, EditorCell>();
	private editable = new Compartment();
	private record: MappingRecord;
	private originalName: string | null;
	private initial: string;
	private expected: string;
	private sessionId = `mapping-authoring-${++sessions}`;
	private disposed = false;
	private forceClose = false;
	private saving = false;
	private confirmation?: ConfirmModal;
	private catalog?: BuiltinCatalogModal;
	private signature = '';
	private jsonRevision = -1;
	private manualIssueRevision = 0;
	private issueMode: 'jira' | 'json' = 'jira';
	private issueJsonText = '';
	private keyInput!: HTMLInputElement;
	private connectionInput!: HTMLSelectElement;
	private keySetting?: Setting;
	private connectionSetting?: Setting;
	private issueJsonSetting?: Setting;
	private fetchButton?: ExtraButtonComponent;
	private inputs!: MappingTestInputs;
	private tests!: TemporaryTests;
	private apiLabel!: HTMLElement;
	private sourceLabel!: HTMLElement;
	private json!: JsonInspector;
	private problem!: HTMLElement;
	private saveButton!: ButtonComponent;
	private timerWindow: Window = window;

	constructor(
		private plugin: JiraPlugin,
		private samples: MappingSampleController,
		private onDispose: () => void,
		record?: MappingRecord,
		seed?: BuiltinMappingDraft,
	) {
		super(plugin.app);
		this.originalName = seed ? seed.originalName : record?.fieldName ?? null;
		this.record = seed
			? { ...seed.record }
			: record
				? { ...record }
				: { fieldName: '', jiraFieldName: '', fromJira: 'issue.fields.summary', toJira: 'value' };
		this.initial = JSON.stringify(this.record);
		if (seed) this.initial = '';
		this.expected = seed?.expected ?? mappingSettingsSnapshot(plugin.settings.fieldMapping);
	}

	onOpen(): void {
		this.timerWindow = this.modalEl.ownerDocument.defaultView ?? window;
		this.owner.load();
		this.modalEl.addClass('jira-mapping-authoring', 'jira-sync-settings', 'is-compact');
		this.setTitle(this.originalName ?? t('add'));
		const { list, footer } = inspectorLayout(this, { wide: true });
		new Setting(list).addButton((button) => {
			button.setButtonText(t('catalog_title')).onClick(() => {
				if (this.catalog || this.saving || this.disposed) return;
				this.catalog = new BuiltinCatalogModal(
					this.plugin,
					(draft) => this.importBuiltin(draft),
					() => {
						this.catalog = undefined;
					},
				);
				this.catalog.open();
			});
			button.buttonEl.dataset.mapping = 'editor-catalog';
		});
		this.owner.registerDomEvent(
			this.modalEl,
			'keydown',
			(event) => {
				if (event.key === 'Escape' && this.dismissCompletion()) {
					event.preventDefault();
					event.stopPropagation();
				}
			},
			{ capture: true },
		);

		const metadata = list.createDiv('mapping-authoring-metadata');
		new Setting(metadata).setName(t('field_name')).addText((text) => {
			text.setValue(this.record.fieldName)
				.setPlaceholder(t('field_name_placeholder'))
				.onChange((value) => {
					this.record.fieldName = value;
					this.inputs?.refresh();
					this.clearCompletionHint('toJira');
					this.queue('toJira');
				});
			text.inputEl.dataset.mapping = 'field-name';
			text.inputEl.setAttribute('aria-label', t('field_name'));
		});
		new Setting(metadata).setName(t('jira_field_tag')).addText((text) => {
			text.setValue(this.record.jiraFieldName)
				.setPlaceholder(t('tag_placeholder'))
				.onChange((value) => {
					this.record.jiraFieldName = value;
				});
			text.inputEl.dataset.mapping = 'jira-field-tag';
			text.inputEl.setAttribute('aria-label', t('jira_field_tag'));
		});

		const grid = list.createDiv('mapping-authoring-grid');
		const panels = new Map<MappingDirection, HTMLElement>();
		for (const direction of ['fromJira', 'toJira'] as const)
			panels.set(direction, this.createEditor(grid, direction));
		const fromPanel = panels.get('fromJira')!,
			toPanel = panels.get('toJira')!;

		this.inputs = new MappingTestInputs({
			app: this.plugin.app,
			vault: this.plugin.app.vault,
			templateDirectory: this.plugin.settings.global.templatePath,
			t,
			getFieldName: () => this.record.fieldName.trim(),
			onDataSource: () => {
				this.clearCompletionHint('fromJira');
				this.clearCompletionHint('toJira');
				this.queue('fromJira');
				this.queue('toJira');
			},
			onValue: () => {
				this.clearCompletionHint('toJira');
				this.queue('toJira');
			},
		});
		this.owner.register(() => this.inputs.dispose());

		const inputsDetails = fromPanel.createEl('details', { cls: 'mapping-authoring-spoiler' });
		inputsDetails.createEl('summary', { text: t('issue_inputs') });
		inputsDetails.createEl('p', { cls: 'setting-item-description', text: t('issue_inputs_hint') });
		const context = inputsDetails.createDiv('mapping-authoring-context');
		new Setting(context).setName(t('issue_source')).addDropdown((dropdown) => {
			dropdown
				.addOption('jira', t('issue_from_jira'))
				.addOption('json', t('issue_from_json'))
				.setValue(this.issueMode)
				.onChange((value) => {
					this.issueMode = value === 'json' ? 'json' : 'jira';
					this.renderIssueMode();
					this.renderSample();
					this.queue('fromJira');
				});
			dropdown.selectEl.dataset.mapping = 'issue-mode';
			dropdown.selectEl.setAttribute('aria-label', t('issue_source'));
		});
		this.keySetting = new Setting(context)
			.setName(t('issue_key'))
			.addText((text) => {
				this.keyInput = text.inputEl;
				text.setValue(this.samples.selection.issueKey)
					.setPlaceholder('PROJ-123')
					.onChange((value) => {
						this.samples.schedule(value, this.samples.selection.connectionId);
					});
				text.inputEl.dataset.mapping = 'issue-key';
				text.inputEl.setAttribute('aria-label', t('issue_key'));
			})
			.addExtraButton((button) => {
				this.fetchButton = button;
				button
					.setIcon('refresh-cw')
					.setTooltip(t('refresh_sample'))
					.onClick(() => {
						const { issueKey, connectionId } = this.samples.selection;
						void this.samples.load(issueKey, connectionId);
					});
				button.extraSettingsEl.dataset.mapping = 'fetch';
			});
		this.connectionSetting = new Setting(context).setName(t('connection')).addDropdown((dropdown) => {
			this.connectionInput = dropdown.selectEl;
			dropdown.addOption('', t('choose_connection'));
			for (const connection of this.plugin.settings.connections)
				dropdown.addOption(connection.connectionId, connection.name);
			dropdown.setValue(this.samples.selection.connectionId).onChange((value) => {
				this.samples.schedule(this.samples.selection.issueKey, value);
			});
			dropdown.selectEl.dataset.mapping = 'connection';
			dropdown.selectEl.setAttribute('aria-label', t('connection'));
		});
		this.issueJsonSetting = new Setting(context)
			.setName(t('issue_json'))
			.setDesc(t('issue_json_hint'))
			.addTextArea((text) => {
				text.setValue(this.issueJsonText)
					.setPlaceholder('{ "key": "PROJ-1", "fields": { "summary": "Example" } }')
					.onChange((value) => {
						this.issueJsonText = value;
						this.manualIssueRevision++;
						this.renderSample();
						this.queue('fromJira');
						this.queue('toJira');
					});
				text.inputEl.dataset.mapping = 'issue-json';
				text.inputEl.setAttribute('aria-label', t('issue_json'));
			});
		this.apiLabel = context.createEl('p', { cls: 'setting-item-description' });
		this.apiLabel.dataset.mapping = 'api-version';
		this.sourceLabel = context.createEl('p', { cls: 'setting-item-description' });
		this.sourceLabel.dataset.mapping = 'source';
		this.inputs.mountDataSource(context);
		this.renderIssueMode();

		const issueDetails = fromPanel.createEl('details', { cls: 'mapping-authoring-spoiler' });
		issueDetails.createEl('summary', { text: t('issue_data') });
		this.json = new JsonInspector(issueDetails.createDiv('jira-raw-issue-container'), this.app);
		this.owner.register(() => this.json.destroy());

		const toDetails = toPanel.createEl('details', { cls: 'mapping-authoring-spoiler' });
		toDetails.createEl('summary', { text: t('value_inputs') });
		toDetails.createEl('p', { cls: 'setting-item-description', text: t('value_inputs_hint') });
		this.inputs.mountValue(toDetails.createDiv('mapping-authoring-inputs'));

		this.tests = new TemporaryTests({
			doc: this.modalEl.ownerDocument,
			win: this.modalEl.ownerDocument.defaultView ?? window,
			t,
			sessionPrefix: this.sessionId,
			resolve: (direction) => this.directionInputs(direction),
			makeClient: () =>
				new MappingPreviewClient(
					currentPreviewTarget(this.modalEl.ownerDocument.defaultView ?? window),
					() => browserPreviewBinding(this.modalEl.ownerDocument.defaultView ?? window),
					this.timerWindow,
				),
		});
		this.owner.register(() => this.tests.dispose());
		this.tests.mount(fromPanel, 'fromJira');
		this.tests.mount(toPanel, 'toJira');
		this.problem = footer.createEl('p', { cls: 'mapping-authoring-problem' });
		this.problem.setAttribute('role', 'alert');
		new Setting(footer)
			.addButton((button) => {
				this.saveButton = button;
				button
					.setButtonText(t('save'))
					.setCta()
					.onClick(() => {
						void this.save();
					});
				button.buttonEl.dataset.mapping = 'save';
			})
			.addButton((button) => {
				button.setButtonText(t('close')).onClick(() => {
					this.dismissCompletion();
					this.json?.closeSearch();
					this.close();
				});
				button.buttonEl.dataset.mapping = 'close';
			});
		this.owner.registerEvent(
			this.plugin.app.vault.on('modify', (file) => this.inputs?.notifyVaultChange(file.path)),
		);
		this.owner.registerEvent(
			this.plugin.app.vault.on('delete', (file) => this.inputs?.notifyVaultChange(file.path)),
		);
		this.owner.registerEvent(
			this.plugin.app.vault.on('rename', (_file, oldPath) => this.inputs?.notifyVaultChange(oldPath)),
		);
		this.owner.register(this.samples.subscribe(() => this.renderSample()));
		this.renderSample();
		for (const [direction, cell] of this.cells) {
			void cell.client.check().then((available) => {
				if (this.disposed) return;
				if (!available) {
					const target = currentPreviewTarget(this.modalEl.ownerDocument.defaultView ?? window);
					cell.result.dataset.status = 'unavailable';
					cell.label.setText(
						approvedPreviewTarget(target)
							? t('engine_unavailable')
							: target.platform === 'android'
							? t('android_unavailable', { version: target.obsidian, android: target.android || '?', webview: target.webview || '?' })
							: t('host_unavailable', { version: target.obsidian, electron: target.electron || '?' }),
					);
				} else this.queue(direction);
			});
		}
		if (!['ready', 'loading'].includes(this.samples.state.status) && this.samples.selection.issueKey) {
			this.samples.schedule(this.samples.selection.issueKey, this.samples.selection.connectionId);
		}
	}

	private createEditor(parent: HTMLElement, direction: MappingDirection): HTMLElement {
		const panel = parent.createDiv('mapping-authoring-direction');
		panel.createEl('h3', { text: t(direction === 'fromJira' ? 'from_jira' : 'to_jira') });
		const shell = panel.createDiv('mapping-authoring-editor');
		shell.dataset.mapping = direction === 'fromJira' ? 'expression' : 'to-expression';
		const completionHint = panel.createEl('p', { cls: 'setting-item-description' });
		completionHint.id = `${this.sessionId}-${direction}-completion-limits`;
		completionHint.dataset.mapping = 'completion-limits';
		completionHint.dataset.direction = direction;
		completionHint.setAttribute('role', 'status');
		completionHint.hidden = true;
		const label = panel.createEl('p', { cls: 'setting-item-description', text: t('checking') });
		label.dataset.mapping = direction === 'fromJira' ? 'result-source' : 'to-result-source';
		const result = panel.createEl('pre', { cls: 'value-display' });
		result.dataset.mapping = direction === 'fromJira' ? 'result' : 'to-result';
		result.dataset.status = 'idle';
		const view = this.modalEl.ownerDocument.defaultView ?? window;
		const client = new MappingPreviewClient(currentPreviewTarget(view), () => browserPreviewBinding(view), view);
		let indexKey: string | undefined;
		let index: MappingCompletionIndex = { options: [], partial: false, partialRoots: [] };
		let pointerCompletion = false;
		let pointerReset: number | undefined;
		const editor = new EditorView({
			parent: shell,
			state: EditorState.create({
				doc: this.record[direction],
				extensions: [
					javascript(),
					drawSelection({ cursorBlinkRate: 0 }),
					EditorView.lineWrapping,
					EditorView.scrollHandler.of(() => {
						revealFocusedEditor();
						return false;
					}),
					placeholder(
						direction === 'fromJira'
							? '(issue, api_version, data_source) => …'
							: '(value, api_version, data_source) => …',
					),
					this.editable.of(EditorView.editable.of(true)),
					EditorView.contentAttributes.of({
						'aria-label': t(direction === 'fromJira' ? 'from_jira' : 'to_jira'),
						'aria-describedby': completionHint.id,
					}),
					tooltips({ parent: this.modalEl }),
					autocompletion({
						activateOnTyping: true,
						defaultKeymap: false,
						override: [
							(context) => {
								if (this.disposed) return null;
								const prefix =
									context.matchBefore(/(?:issue|value|data_source|api_version)[\w$.[\]"' -]*/) ??
									context.matchBefore(/[\w$]+/);
								if (!prefix) return null;
								const sampleState = this.samples.state;
								const ready = sampleState.status === 'ready';
								const issue = this.currentIssue();
								const root = direction === 'fromJira' ? 'issue' : 'value';
								const key =
									direction === 'fromJira'
										? `${sampleState.generation}:${this.issueMode}:${this.manualIssueRevision}:${ready}:${this.inputs.dataSourceToken}`
										: `${this.inputs.valueToken}:${this.inputs.dataSourceToken}:${this.issueMode}:${this.manualIssueRevision}`;
								if (key !== indexKey) {
									const started = view.performance.now();
									indexKey = key;
									const resolved = direction === 'toJira' ? this.inputs.toJiraValue() : undefined;
									const value = resolved?.status === 'ready' ? resolved.value : undefined;
									const source = this.inputs.dataSource;
									const sourceIndex =
										source.status === 'ready'
											? mappingCompletionIndex(source.value, 'data_source')
											: { options: [], partial: false, partialRoots: [] };
									index =
										direction === 'fromJira'
											? mergeIndexes(
													mappingCompletionIndex(
														issue.status === 'ready' ? issue.issue : undefined,
														root,
													),
													sourceIndex,
												)
											: mergeIndexes(mappingCompletionIndex(value, root), sourceIndex);
									index.options.unshift({
										label: root,
										type: 'variable',
										detail:
											direction === 'fromJira'
												? t(issue.status === 'ready' ? 'sample_suggestions' : 'need_sample')
												: t(this.inputs.usesNoteValue ? 'note_value_source' : 'manual_input'),
									});
									index.options.push(
										...[
											'api_version',
											'data_source',
											'jiraToMarkdown',
											'markdownToJira',
											'markdownToAdf',
											'adfToMarkdown',
										].map((name) => ({ label: name, type: 'variable' })),
									);
									shell.dataset.indexBuildMs = String(view.performance.now() - started);
								}
								completionHint.setText(index.partial ? t('completion_partial', { sources: index.partialRoots.join(', ') }) : '');
								completionHint.hidden = !index.partial;
								return {
									from: prefix.from,
									options: mappingCompletionMatches(index, prefix.text),
									filter: false,
								};
							},
						],
					}),
					Prec.highest(
						keymap.of([
							{
								key: 'Tab',
								run: (view) => {
									if (!acceptCompletion(view)) return false;
									startCompletion(view);
									return true;
								},
							},
							{
								key: 'Enter',
								run: (view) => {
									if (!acceptCompletion(view)) return false;
									view.contentDOM.blur();
									return true;
								},
							},
							...completionKeymap,
						]),
					),
					EditorView.updateListener.of((update) => {
						if (pointerCompletion && update.transactions.some((transaction) => transaction.annotation(pickedCompletion))) {
							pointerCompletion = false;
							view.clearTimeout(pointerReset);
							view.queueMicrotask(() => {
								if (!this.disposed && !this.saving && this.cells.get(direction)?.editor === editor && editor.hasFocus)
									startCompletion(editor);
							});
						}
						if (!update.docChanged) return;
						this.record[direction] = update.state.doc.toString();
						this.queue(direction);
						revealFocusedEditor();
					}),
				],
			}),
		});
		this.owner.registerDomEvent(this.modalEl, 'mousedown', (event) => {
			if (!Platform.isMobileApp) return;
			pointerCompletion = false;
			view.clearTimeout(pointerReset);
			const target = event.target as Element | null;
			const option = target?.closest('.cm-tooltip-autocomplete [role="option"]');
			if (!option || option.parentElement?.id !== editor.contentDOM.getAttribute('aria-controls')) return;
			pointerCompletion = true;
			pointerReset = view.setTimeout(() => { pointerCompletion = false; }, 0);
		}, { capture: true });
		let focusFrame: number | undefined;
		let revealAfterScroll = true;
		const revealFocusedEditor = (): void => {
			if (!Platform.isMobileApp || view.innerHeight > 500 || !editor.hasFocus) return;
			revealAfterScroll = true;
			view.cancelAnimationFrame(focusFrame ?? 0);
			focusFrame = view.requestAnimationFrame(() => {
				// Let CM's selection/caret scroll finish before aligning the outer list.
				focusFrame = view.requestAnimationFrame(() => {
					if (this.disposed || !editor.hasFocus) return;
					const list = panel.closest<HTMLElement>('.jira-kanban-inspector-list');
					const heading = panel.querySelector('h3');
					if (list && heading) list.scrollTop += heading.getBoundingClientRect().top - list.getBoundingClientRect().top - 1;
				});
			});
		};
		this.owner.registerDomEvent(editor.contentDOM, 'focus', revealFocusedEditor);
		const scrollList = panel.closest<HTMLElement>('.jira-kanban-inspector-list');
		if (scrollList) {
			// Android's animated focus scroll may finish after CM's measurement frame.
			this.owner.registerDomEvent(scrollList, 'scrollend', () => {
				if (revealAfterScroll && (panel.querySelector('h3')?.getBoundingClientRect().top ?? Infinity) < scrollList.getBoundingClientRect().top)
					revealFocusedEditor();
			});
			// Never pull a deliberate touch scroll back to the focused source.
			this.owner.registerDomEvent(scrollList, 'pointerdown', () => { revealAfterScroll = false; });
		}
		this.owner.registerDomEvent(view, 'resize', revealFocusedEditor);
		// Earlier previews can resize above the focused direction after initial focus.
		if (typeof ResizeObserver !== 'undefined' && panel.parentElement) {
			const observer = new ResizeObserver(revealFocusedEditor);
			observer.observe(panel.parentElement);
			for (const sibling of panel.parentElement.children) observer.observe(sibling);
			this.owner.register(() => observer.disconnect());
		}
		const viewport = view.visualViewport;
		if (viewport) {
			viewport.addEventListener('resize', revealFocusedEditor);
			this.owner.register(() => viewport.removeEventListener('resize', revealFocusedEditor));
		}
		this.cells.set(direction, { editor, client, result, label, completionHint, revision: 0, token: 0, tested: false });
		this.owner.register(() => {
			view.clearTimeout(pointerReset);
			view.cancelAnimationFrame(focusFrame ?? 0);
			this.timerWindow.clearTimeout(this.cells.get(direction)?.timer);
			client.dispose();
			editor.destroy();
		});
		return panel;
	}

	private clearCompletionHint(direction: MappingDirection): void {
		const hint = this.cells.get(direction)?.completionHint;
		if (!hint) return;
		hint.hidden = true;
		hint.setText('');
	}

	private queue(direction: MappingDirection): void {
		this.tests?.refresh();
		const cell = this.cells.get(direction);
		if (!cell || this.disposed) return;
		this.timerWindow.clearTimeout(cell.timer);
		if (cell.client.capability === 'available') cell.client.cancel();
		cell.revision++;
		cell.token++;
		if (this.saving) return;
		if (cell.client.capability === 'unavailable') return;
		cell.result.dataset.status = cell.tested ? 'stale' : 'waiting';
		cell.label.setText(t(cell.tested ? 'auto_stale' : 'auto_waiting'));
		if (cell.client.capability !== 'available') return;
		cell.timer = this.timerWindow.setTimeout(() => {
			void this.preview(direction);
		}, mappingAssistanceDelayMs);
	}

	private async preview(direction: MappingDirection): Promise<void> {
		const cell = this.cells.get(direction)!;
		const connection = this.plugin.settings.connections.find(
			(row) => row.connectionId === this.samples.selection.connectionId,
		);
		if (!connection) {
			cell.result.dataset.status = 'waiting';
			cell.result.setText('');
			cell.label.setText(t('need_sample'));
			return;
		}
		const inputs = this.directionInputs(direction);
		if (inputs.status !== 'ready') {
			cell.result.dataset.status = inputs.result;
			cell.result.setText('');
			cell.label.setText(inputs.label);
			return;
		}
		const token = ++cell.token,
			revision = cell.revision,
			signature = this.signature;
		cell.tested = true;
		cell.result.dataset.status = 'running';
		cell.label.setText(t('running'));
		const response = await cell.client.run({
			source: this.record[direction],
			direction,
			apiVersion: inputs.apiVersion,
			issue: inputs.issue,
			dataSource: inputs.dataSource,
			value: inputs.value,
			intent: {
				sessionId: this.sessionId + direction,
				generation: inputs.generation,
				expressionRevision: revision,
				sourceRevision: inputs.sourceRevision,
			},
		});
		this.renderSample();
		if (
			this.disposed ||
			cell.token !== token ||
			revision !== cell.revision ||
			signature !== this.signature ||
			response.status === 'cancelled'
		)
			return;
		cell.result.dataset.status = response.status;
		cell.label.setText(
			`${inputs.label} · ${connection.name} · API ${inputs.apiVersion} · data_source: ${this.inputs.dataSourceLabel}`,
		);
		cell.result.setText(
			response.status === 'success' && response.output
				? formatPreviewValue(response.output)
				: `${t(response.status)}${response.diagnostic ? `\n${response.diagnostic}` : ''}`,
		);
	}

	/**
	 * Shared resolution for the record preview and temporary tests. It never runs
	 * code; invalid or unavailable inputs stay visible as a blocked status.
	 */
	private directionInputs(direction: MappingDirection): TemporaryTestInputs {
		const connection = this.plugin.settings.connections.find(
			(row) => row.connectionId === this.samples.selection.connectionId,
		);
		if (!connection) return { status: 'blocked', label: t('need_sample'), result: 'waiting' };
		const issue = this.currentIssue();
		if (issue.status === 'invalid') return { status: 'blocked', label: t('invalid_json'), result: 'invalid-input' };
		const dataSource = this.inputs.dataSource;
		if (dataSource.status === 'invalid' || dataSource.status === 'too-large')
			return {
				status: 'blocked',
				label: t(dataSource.status === 'invalid' ? 'data_source_invalid' : 'data_source_too_large'),
				result: 'unsupported-input',
			};
		let value: unknown;
		if (direction === 'toJira') {
			const resolved = this.inputs.toJiraValue();
			if (resolved.status !== 'ready')
				return {
					status: 'blocked',
					label: resolved.status === 'note-unavailable'
						? resolved.label
						: t(resolved.status === 'invalid-json' ? 'invalid_json' : 'unsupported-input'),
					result: resolved.status === 'invalid-json' ? 'invalid-input' : 'unsupported-input',
				};
			value = resolved.value;
		}
		if (direction === 'fromJira' && issue.status !== 'ready')
			return { status: 'blocked', label: t('need_sample'), result: 'waiting' };
		return {
			status: 'ready',
			apiVersion: issue.status === 'ready' ? issue.apiVersion : connection.apiVersion,
			issue: issue.status === 'ready' ? issue.issue : undefined,
			value,
			dataSource: dataSource.status === 'ready' || dataSource.status === 'empty' ? dataSource.value : {},
			sourceRevision: issue.status === 'ready' ? issue.revision : 0,
			generation: this.samples.state.generation,
			label:
				direction === 'fromJira'
					? issue.status === 'ready'
						? issue.label
						: ''
					: this.inputs.usesNoteValue
						? t('note_value_source')
						: t('manual_input'),
		};
	}

	/** Manual issue JSON replaces the fetched sample without touching Jira. */
	private currentIssue():
		| { status: 'ready'; issue: unknown; apiVersion: '2' | '3'; label: string; revision: number }
		| { status: 'empty' | 'invalid' } {
		const connection = this.plugin.settings.connections.find(
			(row) => row.connectionId === this.samples.selection.connectionId,
		);
		if (this.issueMode === 'json') {
			const text = this.issueJsonText.trim();
			if (!text) return { status: 'empty' };
			if (text.length > previewPolicy.inputBytes) return { status: 'invalid' };
			let parsed: unknown;
			try {
				parsed = JSON.parse(text);
			} catch {
				return { status: 'invalid' };
			}
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { status: 'invalid' };
			return {
				status: 'ready',
				issue: parsed,
				apiVersion: connection?.apiVersion ?? '3',
				label: t('issue_from_json'),
				// Manual revisions must stay non-negative and distinct from fetched samples.
				revision: 1_000_000 + this.manualIssueRevision,
			};
		}
		const state = this.samples.state;
		if (state.status !== 'ready' || !state.sample) return { status: 'empty' };
		const sample = state.sample;
		return {
			status: 'ready',
			issue: sample.issue,
			apiVersion: sample.apiVersion,
			label: sample.issueKey,
			revision: sample.sourceRevision,
		};
	}

	private renderIssueMode(): void {
		const manual = this.issueMode === 'json';
		if (this.keySetting) this.keySetting.settingEl.hidden = manual;
		if (this.connectionSetting) this.connectionSetting.settingEl.hidden = manual;
		if (this.issueJsonSetting) this.issueJsonSetting.settingEl.hidden = !manual;
		if (this.fetchButton) this.fetchButton.extraSettingsEl.hidden = manual;
	}

	private renderSample(): void {
		if (this.disposed) return;
		const state = this.samples.state,
			selection = this.samples.selection;
		this.keyInput.value = selection.issueKey;
		this.connectionInput.value = selection.connectionId;
		const connection = this.plugin.settings.connections.find((row) => row.connectionId === selection.connectionId);
		const issue = this.currentIssue();
		const apiVersion =
			issue.status === 'ready'
				? issue.apiVersion
				: ((this.samples.state.status === 'ready' ? this.samples.state.sample?.apiVersion : undefined) ??
					connection?.apiVersion);
		this.apiLabel.setText(`${t('api_version')}: API ${apiVersion ?? '?'}`);
		const signature = JSON.stringify([
			state.status,
			state.generation,
			selection,
			connection?.apiVersion,
			this.issueMode,
			this.issueMode === 'json' ? this.manualIssueRevision : 0,
			this.plugin.settings.global.templatePath,
		]);
		if (signature !== this.signature) {
			this.signature = signature;
			for (const direction of this.cells.keys()) {
				this.clearCompletionHint(direction);
				this.queue(direction);
			}
		}
		if (this.issueMode === 'json') {
			this.sourceLabel.setText(
				issue.status === 'ready'
					? `${t('issue_from_json')} · ${t('api_version')}: API ${apiVersion} · ${this.issueJsonText.length} B`
					: t(issue.status === 'invalid' ? 'invalid_json' : 'issue_json_empty'),
			);
			const revision = 1_000_000 + this.manualIssueRevision;
			if (issue.status === 'ready') {
				if (revision !== this.jsonRevision) {
					this.jsonRevision = revision;
					this.json.setValue(issue.issue);
				}
			} else {
				this.json.clear();
				this.jsonRevision = -1;
			}
			return;
		}
		const ready = state.status === 'ready',
			sample = state.sample;
		this.sourceLabel.setText(
			ready && sample
				? `${t('sample_suggestions')}: ${sample.issueKey} · ${sample.connectionLabel} · API ${sample.apiVersion} · ${new Date(sample.fetchedAt).toLocaleTimeString()}`
				: state.status === 'error'
					? sampleFailureMessage(state)
					: t(state.status === 'empty' ? 'need_sample' : state.status),
		);
		if (ready && sample && sample.sourceRevision !== this.jsonRevision) {
			this.jsonRevision = sample.sourceRevision;
			this.json.setValue(sample.issue);
		} else if (!ready) {
			this.json.clear();
			this.jsonRevision = -1;
		}
	}

	private importBuiltin(draft: BuiltinMappingDraft): void {
		if (this.disposed || this.saving) return;
		const apply = (): void => {
			this.confirmation = undefined;
			if (this.disposed || this.saving) return;
			this.record = { ...draft.record };
			this.originalName = draft.originalName;
			this.expected = draft.expected;
			this.initial = '';
			this.setTitle(this.originalName ?? t('add'));
			for (const [key, value] of [
				['field-name', this.record.fieldName],
				['jira-field-tag', this.record.jiraFieldName],
			])
				this.contentEl.querySelector<HTMLInputElement>(`[data-mapping="${key}"]`)!.value = value;
			this.problem.setText('');
			this.inputs.refresh();
			for (const [direction, cell] of this.cells) {
				cell.editor.dispatch({
					changes: { from: 0, to: cell.editor.state.doc.length, insert: this.record[direction] },
				});
				this.queue(direction);
			}
		};
		if (JSON.stringify(this.record) === this.initial) apply();
		else {
			if (this.confirmation) return;
			this.confirmation = new ConfirmModal(
				this.app,
				t('catalog_discard_question'),
				apply,
				() => {
					this.confirmation = undefined;
				},
				{
					title: t('discard'),
					confirm: t('discard'),
					cancel: t('continue'),
					onDismiss: () => {
						this.confirmation = undefined;
					},
				},
			);
			this.confirmation.open();
		}
	}

	private async save(): Promise<void> {
		if (this.saving || this.disposed) return;
		this.setSaving(true);
		this.problem.setText('');
		try {
			await saveMappingRecord(this.plugin, this.expected, this.originalName, { ...this.record }, () => {
				if (this.disposed) throw new Error('mapping-session-closed');
			});
			if (this.disposed) return;
			new Notice(t('saved'));
			this.forceClose = true;
			this.close();
		} catch (error) {
			if (!this.disposed) {
				const code = error instanceof Error ? error.message : '';
				this.problem.setText(
					t(
						[
							'mapping-settings-conflict',
							'mapping-duplicate',
							'mapping-invalid-source',
							'mapping-invalid-name',
							'property-mapping-conflict',
							'field-read-only',
						].includes(code)
							? code
							: 'save_failed',
					),
				);
				new Notice(t('save_failed'));
				this.setSaving(false);
			}
		}
	}

	private setSaving(saving: boolean): void {
		this.saving = saving;
		this.saveButton.setDisabled(saving);
		for (const input of this.contentEl.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
			'input,select,textarea',
		))
			input.disabled = saving;
		for (const [direction, cell] of this.cells) {
			cell.editor.dispatch({ effects: this.editable.reconfigure(EditorView.editable.of(!saving)) });
			if (saving) {
				this.timerWindow.clearTimeout(cell.timer);
				if (cell.client.capability === 'available') cell.client.cancel();
				cell.token++;
			} else this.queue(direction);
		}
	}

	private dismissCompletion(): boolean {
		for (const cell of this.cells.values())
			if (completionStatus(cell.editor.state)) {
				closeCompletion(cell.editor);
				cell.editor.focus();
				return true;
			}
		return false;
	}
	close(): void {
		if (this.disposed || (this.saving && !this.forceClose)) return;
		if (!this.forceClose && this.dismissCompletion()) return;
		if (!this.forceClose && JSON.stringify(this.record) !== this.initial) {
			if (this.confirmation) return;
			this.confirmation = new ConfirmModal(
				this.app,
				t('discard_question'),
				() => {
					this.confirmation = undefined;
					this.forceClose = true;
					this.close();
				},
				() => {
					this.confirmation = undefined;
				},
				{
					title: t('discard'),
					confirm: t('discard'),
					cancel: t('continue'),
					onDismiss: () => {
						this.confirmation = undefined;
					},
				},
			);
			this.confirmation.open();
			return;
		}
		super.close();
	}
	dispose(): void {
		this.forceClose = true;
		this.close();
	}
	onClose(): void {
		this.disposed = true;
		this.confirmation?.close();
		this.confirmation = undefined;
		this.catalog?.close();
		this.catalog = undefined;
		this.owner.unload();
		this.contentEl.empty();
		this.onDispose();
	}
}
