import { Modal, Setting, Component } from 'obsidian';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, tooltips } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';
import { autocompletion, completionKeymap, startCompletion, closeCompletion } from '@codemirror/autocomplete';
import { json } from '@codemirror/lang-json';
import { foldGutter, foldKeymap } from '@codemirror/language';
import { search, searchKeymap, openSearchPanel, closeSearchPanel } from '@codemirror/search';
import { inspectorLayout } from '../../../../src/kanban/inspectorLayout';
import { fetchIssue } from '../../../../src/api/issues';
import { captureRequestContext, resolveContextConnection } from '../../../../src/tools/kanbanConnection';
import { createPreview } from './transport.mjs';

declare const __WORKER_SOURCE__: string;
const words = {
	en: {
		title: 'Mapping editor',
		prototype: 'Interactive prototype · Changes stay in memory',
		sample: 'Issue sample',
		key: 'Issue key',
		load: 'Fetch sample',
		connection: 'Connection',
		empty: 'Fetch an issue to see suggestions and test your mapping.',
		template: 'Template',
		draft: 'Draft mapping',
		fieldName: 'Field name in Obsidian',
		fieldNameHint: 'Property or synchronized field in your note.',
		jiraFieldName: 'Jira field tag',
		jiraFieldNameHint: 'Optional; defaults to the Obsidian field name.',
		find: 'Find in issue data',
		jsonHint: 'Read-only JSON returned by Jira. Objects and arrays can be folded.',
		result: 'Test result',
		expression: 'From Jira',
		test: 'Test mapping',
		suggest: 'Show suggestions',
		notTested: 'Run the test to see the result here. Typing does not execute the expression.',
		stale: 'Context or expression changed. Run the test again for a current result.',
		loading: 'Fetching issue…',
		running: 'Testing…',
		inspector: 'Issue data',
		close: 'Close',
		dirty: 'Unapplied draft',
		clean: 'Draft ready',
		confirm: 'Keep your draft?',
		question: 'Nothing has been saved. Continue editing or discard the changes.',
		cancel: 'Continue editing',
		discard: 'Discard draft',
		apply: 'Apply is not available in this prototype.',
		unavailable: 'Safe preview is unavailable in this environment. Your draft is retained.',
		nodata: 'No current issue sample. Fetch a sample before testing.',
	},
	ru: {
		title: 'Редактор маппингов',
		prototype: 'Интерактивный прототип · Изменения только в памяти',
		sample: 'Пример задачи',
		key: 'Ключ задачи',
		load: 'Загрузить пример',
		connection: 'Подключение',
		empty: 'Загрузите задачу для подсказок и проверки маппинга.',
		template: 'Шаблон',
		draft: 'Черновик маппинга',
		fieldName: 'Имя поля в Obsidian',
		fieldNameHint: 'Свойство или синхронизируемое поле заметки.',
		jiraFieldName: 'Тег поля в Jira',
		jiraFieldNameHint: 'Необязательно; по умолчанию — имя поля в Obsidian.',
		find: 'Найти в данных задачи',
		jsonHint: 'JSON из Jira, только чтение. Объекты и массивы можно сворачивать.',
		result: 'Результат проверки',
		expression: 'Из Jira',
		test: 'Проверить маппинг',
		suggest: 'Показать подсказки',
		notTested: 'Запустите проверку, чтобы увидеть результат. Ввод текста не выполняет выражение.',
		stale: 'Контекст или выражение изменились. Повторите проверку для актуального результата.',
		loading: 'Загрузка задачи…',
		running: 'Проверка…',
		inspector: 'Данные задачи',
		close: 'Закрыть',
		dirty: 'Есть неприменённые правки',
		clean: 'Черновик готов',
		confirm: 'Сохранить черновик?',
		question: 'Ничего не сохранено. Продолжите редактирование или отбросьте изменения.',
		cancel: 'Продолжить редактирование',
		discard: 'Отбросить черновик',
		apply: 'Применение недоступно в этом прототипе.',
		unavailable: 'Безопасная проверка недоступна в этой среде. Черновик сохранён в памяти.',
		nodata: 'Нет актуального примера задачи. Загрузите пример перед проверкой.',
	},
};
const initialSource = '(issue) => issue.fields.summary';
export function open(app: any, plugin: any, locale: 'en' | 'ru' = 'en') {
	const w = words[locale];
	const preview = createPreview(__WORKER_SOURCE__);
	const owner = new Component();
	owner.load();
	let source = initialSource;
	let fieldName = 'summary',
		jiraFieldName = '';
	let revision = 0,
		generation = 0,
		disposed = false,
		dirty = false;
	let issue: any = null,
		sourceIdentity: any = null;
	let selectedConnection = plugin.settings.connections[0].connectionId;
	let key = 'MAP-1',
		template = 'example-a';
	let editor: EditorView,
		jsonView: EditorView | null = null;
	let sourceLabel: HTMLElement, resultLabel: HTMLElement, result: HTMLElement, draftBadge: HTMLElement;
	let sampleStatus: HTMLElement, jsonParent: HTMLElement;
	let draftHeader: Setting;
	const state = { result: null as any, runs: 0, loaded: false, lateIgnored: 0, fetches: 0 };
	const candidates = () => {
		const options: { label: string; type: string; detail: string; apply: string }[] = [];
		const walk = (value: any, path: string, depth: number) => {
			if (depth > 10 || options.length > 2000 || !value || typeof value !== 'object') return;
			for (const key of Object.keys(value)) {
				const child = value[key];
				const next = path + (/^[a-zA-Z_$][\w$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`);
				options.push({
					label: next,
					apply: next,
					type: typeof child === 'object' ? 'property' : 'variable',
					detail: child === null ? 'null' : Array.isArray(child) ? 'array' : typeof child,
				});
				walk(child, next, depth + 1);
			}
		};
		walk(issue, 'issue', 0);
		return options;
	};
	const stale = () => {
		preview.cancel();
		revision++;
		if (result && state.runs > 0) {
			result.dataset.status = 'stale';
			resultLabel.setText(w.stale);
		}
	};
	const setSource = (text: string) => {
		editor.dispatch({
			changes: { from: 0, to: editor.state.doc.length, insert: text },
			selection: { anchor: text.length },
		});
	};
	const updateDraft = () => {
		dirty = source !== initialSource || fieldName !== 'summary' || jiraFieldName !== '';
		draftBadge.setText(dirty ? w.dirty : w.clean);
		draftHeader.setDesc(`${fieldName || '—'} · fromJira`);
		stale();
	};
	const run = async () => {
		if (!issue || !state.loaded) {
			resultLabel.setText(w.nodata);
			return;
		}
		const capturedRevision = revision,
			capturedGeneration = generation;
		const capturedRun = ++state.runs;
		result.dataset.status = 'running';
		resultLabel.setText(w.running);
		const response = await preview.run({
			source,
			direction: 'fromJira',
			input: { issue: structuredClone(issue), data_source: {}, api_version: sourceIdentity.apiVersion },
		});
		if (
			disposed ||
			capturedRevision !== revision ||
			capturedGeneration !== generation ||
			capturedRun !== state.runs
		)
			return;
		state.result = response;
		result.dataset.status = response.status;
		resultLabel.setText(
			`${sourceIdentity.key} · ${sourceIdentity.label} · ${sourceIdentity.apiVersion === '3' ? 'API 3' : 'API 2'} · data_source: {}`,
		);
		if (response.status === 'success') {
			result.setText(
				response.output.kind === 'string'
					? JSON.stringify(response.output.value)
					: JSON.stringify(response.output, null, 2),
			);
		} else {
			const labels: Record<string, string> =
				locale === 'ru'
					? {
							'expression-error': 'Ошибка выражения',
							timeout: 'Превышено время проверки',
							'output-limit': 'Результат слишком большой',
							'memory-limit': 'Превышен лимит памяти',
						}
					: {
							'expression-error': 'Expression error',
							timeout: 'Test time limit exceeded',
							'output-limit': 'Result is too large',
							'memory-limit': 'Memory limit exceeded',
						};
			result.setText(
				response.status === 'unavailable'
					? w.unavailable
					: `${labels[response.status] ?? response.status}\n${response.message ?? ''}`,
			);
		}
	};
	const load = async (issueKey = key) => {
		const current = ++generation;
		stale();
		issue = null;
		state.loaded = false;
		state.fetches++;
		sampleStatus.setText(w.loading);
		const context = captureRequestContext(plugin.settings.connections, selectedConnection);
		try {
			const read = await fetchIssue(plugin, issueKey, context, ['*all'], () => {
				if (disposed || current !== generation) throw new Error('sample-superseded');
				resolveContextConnection(plugin.settings.connections, context);
			});
			if (disposed || current !== generation) {
				state.lateIgnored++;
				return;
			}
			resolveContextConnection(plugin.settings.connections, context);
			issue = read;
			state.loaded = true;
			const label =
				plugin.settings.connections.find((c: any) => c.connectionId === context.connectionId)?.name ??
				context.connectionId;
			sourceIdentity = {
				key: issueKey,
				label,
				apiVersion: context.apiVersion,
				fetchedAt: new Date().toISOString(),
			};
			sourceLabel.setText(
				`${issueKey} · ${label} · API ${context.apiVersion} · ${sourceIdentity.fetchedAt.slice(11, 19)} UTC`,
			);
			sampleStatus.setText(
				`${Object.keys(read.fields ?? {}).length} ${locale === 'ru' ? 'полей в примере' : 'fields in sample'}`,
			);
			jsonView?.destroy();
			jsonParent.empty();
			jsonView = new EditorView({
				parent: jsonParent,
				state: EditorState.create({
					doc: JSON.stringify(read, null, 2),
					extensions: [
						json(),
						foldGutter(),
						search({ top: true }),
						EditorView.lineWrapping,
						EditorState.phrases.of(
							locale === 'ru'
								? {
										Find: 'Найти',
										next: 'Далее',
										previous: 'Назад',
										all: 'Все',
										'match case': 'Учитывать регистр',
										regexp: 'Регулярное выражение',
										'by word': 'Слово целиком',
										close: 'Закрыть',
									}
								: {},
						),
						keymap.of([...searchKeymap, ...foldKeymap]),
						EditorState.readOnly.of(true),
						EditorView.editable.of(false),
						editorTheme,
					],
				}),
			});
		} catch (error) {
			if (disposed || current !== generation) {
				state.lateIgnored++;
				return;
			}
			state.loaded = false;
			sampleStatus.setText(
				`${locale === 'ru' ? 'Не удалось загрузить пример' : 'Sample fetch failed'}: ${(error as Error).message}`,
			);
			sourceLabel.setText(w.empty);
		}
	};
	const editorTheme = EditorView.theme({
		'&': {
			backgroundColor: 'var(--background-primary)',
			color: 'var(--text-normal)',
			fontSize: 'var(--font-ui-small)',
		},
		'.cm-content': { fontFamily: 'var(--font-monospace)', padding: '12px 0', minHeight: '100px' },
		'.cm-scroller': { overflow: 'auto' },
		'.cm-gutters': {
			backgroundColor: 'var(--background-secondary)',
			borderColor: 'var(--background-modifier-border)',
		},
		'.cm-focused': { outlineColor: 'var(--interactive-accent)' },
	});
	class Workspace extends Modal {
		forceClose = false;
		confirm: Modal | null = null;
		onOpen() {
			this.setTitle(w.title);
			this.modalEl.classList.add('jira-mapping-probe');
			this.containerEl.classList.add('mapping-probe-layer');
			this.contentEl.classList.add('jira-sync-settings');
			const { controls, list, footer } = inspectorLayout(this);
			controls.createEl('p', { text: w.prototype, cls: 'setting-item-description' });
			new Setting(controls)
				.setName(w.sample)
				.addText((t) => {
					t.setValue(key).setPlaceholder('MAP-1');
					t.inputEl.dataset.probe = 'issue-key';
					t.onChange((value) => {
						key = value;
						generation++;
						state.loaded = false;
						stale();
						sourceLabel.setText(w.empty);
					});
				})
				.addButton((b) => {
					b.setButtonText(w.load).onClick(() => {
						void load();
					});
					b.buttonEl.dataset.probe = 'fetch';
				});
			new Setting(controls).setName(w.connection).addDropdown((d) => {
				for (const c of plugin.settings.connections) d.addOption(c.connectionId, c.name);
				d.setValue(selectedConnection).onChange((value) => {
					selectedConnection = value;
					generation++;
					state.loaded = false;
					stale();
					sourceLabel.setText(w.empty);
				});
				d.selectEl.dataset.probe = 'connection';
			});
			sourceLabel = controls.createEl('p', { text: w.empty, cls: 'setting-item-description' });
			sourceLabel.dataset.probe = 'source';
			sampleStatus = controls.createEl('p', { cls: 'setting-item-description' });
			list.classList.add('mapping-probe-scroll');
			draftHeader = new Setting(list).setName(w.draft).setDesc(`${fieldName} · fromJira`);
			draftBadge = draftHeader.controlEl.createSpan({ text: w.clean, cls: 'setting-item-description' });
			new Setting(list)
				.setName(w.fieldName)
				.setDesc(w.fieldNameHint)
				.addText((t) => {
					t.setValue(fieldName).setPlaceholder('summary');
					t.inputEl.dataset.probe = 'field-name';
					t.inputEl.setAttribute('aria-label', w.fieldName);
					t.onChange((value) => {
						fieldName = value;
						updateDraft();
					});
				});
			new Setting(list)
				.setName(w.jiraFieldName)
				.setDesc(w.jiraFieldNameHint)
				.addText((t) => {
					t.setValue(jiraFieldName).setPlaceholder('summary / customfield_10001');
					t.inputEl.dataset.probe = 'jira-field-name';
					t.inputEl.setAttribute('aria-label', w.jiraFieldName);
					t.onChange((value) => {
						jiraFieldName = value;
						updateDraft();
					});
				});
			const grid = list.createDiv('mapping-probe-grid');
			const inputPanel = grid.createDiv('from-jira-container');
			new Setting(inputPanel).setName(w.expression).addExtraButton((b) => {
				b.setIcon('list')
					.setTooltip(w.suggest)
					.onClick(() => {
						editor.focus();
						startCompletion(editor);
					});
				b.extraSettingsEl.dataset.probe = 'suggest';
			});
			const editorParent = inputPanel.createDiv('mapping-probe-editor');
			editorParent.dataset.probe = 'editor';
			editor = new EditorView({
				parent: editorParent,
				state: EditorState.create({
					doc: source,
					extensions: [
						javascript(),
						editorTheme,
						keymap.of(completionKeymap),
						EditorView.lineWrapping,
						tooltips({ parent: this.containerEl, position: 'fixed' }),
						autocompletion({
							override: [
								(ctx) => {
									const word = ctx.matchBefore(/issue(?:[\w$.[\]"'-]*)/);
									if (!word || (!issue && !ctx.explicit)) return null;
									const options = candidates().filter((c) => c.label.startsWith(word.text));
									return options.length ? { from: word.from, options, filter: false } : null;
								},
							],
							activateOnTyping: true,
						}),
						EditorView.updateListener.of((update) => {
							if (!update.docChanged) return;
							source = update.state.doc.toString();
							updateDraft();
						}),
					],
				}),
			});
			new Setting(inputPanel).addButton((b) => {
				b.setButtonText(w.test)
					.setCta()
					.onClick(() => {
						void run();
					});
				b.buttonEl.dataset.probe = 'test';
			});
			const outputPanel = grid.createDiv('mapping-probe-output');
			new Setting(outputPanel).setName(w.result);
			result = outputPanel.createEl('pre', { text: w.notTested, cls: 'value-display' });
			result.dataset.probe = 'result';
			result.dataset.status = 'idle';
			result.setAttribute('role', 'status');
			resultLabel = outputPanel.createEl('p', { cls: 'setting-item-description' });
			new Setting(list)
				.setName(w.template)
				.setDesc(
					locale === 'ru'
						? 'Только примеры структуры, без выполнения шаблонов.'
						: 'Structure examples only; no template execution.',
				)
				.addDropdown((d) => {
					d.addOption('example-a', locale === 'ru' ? 'Пример: frontmatter' : 'Example: frontmatter');
					d.addOption('example-b', locale === 'ru' ? 'Пример: поля body' : 'Example: body fields');
					d.setValue(template).onChange((value) => {
						template = value;
						stale();
					});
					d.selectEl.dataset.probe = 'template';
				});
			const details = list.createEl('details');
			details.dataset.probe = 'issue-data';
			details.createEl('summary', { text: w.inspector }).dataset.probe = 'issue-data-toggle';
			new Setting(details).setDesc(w.jsonHint).addButton((button) => {
				button.setButtonText(w.find).onClick(() => {
					if (jsonView) openSearchPanel(jsonView);
				});
				button.buttonEl.dataset.probe = 'find-issue';
			});
			jsonParent = details.createDiv('mapping-probe-json');
			new Setting(footer).setDesc(w.apply).addButton((b) => {
				b.setButtonText(w.close).onClick(() => this.close());
				b.buttonEl.dataset.probe = 'close';
			});
		}
		close() {
			if (!this.forceClose && dirty) {
				if (this.confirm) return;
				const confirm = new Modal(app);
				this.confirm = confirm;
				confirm.setTitle(w.confirm);
				confirm.contentEl.createEl('p', { text: w.question });
				new Setting(confirm.contentEl)
					.addButton((b) => {
						b.setButtonText(w.discard)
							.setWarning()
							.onClick(() => {
								this.forceClose = true;
								confirm.close();
								super.close();
							});
						b.buttonEl.dataset.probe = 'discard';
					})
					.addButton((b) => {
						b.setButtonText(w.cancel)
							.setCta()
							.onClick(() => {
								confirm.close();
								editor.focus();
							});
						b.buttonEl.dataset.probe = 'cancel-close';
					});
				confirm.onClose = () => {
					this.confirm = null;
				};
				confirm.open();
				return;
			}
			super.close();
		}
		onClose() {
			disposed = true;
			generation++;
			preview.cancel();
			editor?.destroy();
			jsonView?.destroy();
			owner.unload();
			issue = null;
		}
	}
	const modal = new Workspace(app);
	modal.open();
	return {
		modal,
		state,
		load,
		run,
		setSource,
		source: () => source,
		suggest: () => {
			editor.focus();
			startCompletion(editor);
		},
		closeSuggestions: () => closeCompletion(editor),
		snapshot: () => ({
			source,
			fieldName,
			jiraFieldName,
			revision,
			generation,
			loaded: state.loaded,
			template,
			selectedConnection,
		}),
		issueText: () => jsonView?.state.doc.toString() ?? '',
		showIssueStart: () => {
			if (!jsonView) return;
			closeSearchPanel(jsonView);
			jsonView.dispatch({ selection: { anchor: 0 }, scrollIntoView: true });
		},
		securityRun: (text: string) =>
			preview.run({ source: text, input: { issue: { fields: { summary: 'Probe' } } } }),
		cancel: () => preview.cancel(),
		dispose: () => {
			modal.forceClose = true;
			modal.confirm?.close();
			modal.close();
		},
	};
}
