import { Setting } from 'obsidian';
import { EditorState } from '@codemirror/state';
import { EditorView, drawSelection, placeholder, tooltips } from '@codemirror/view';
import { javascript } from '@codemirror/lang-javascript';
import { MappingPreviewClient } from './preview/client';
import { formatPreviewResult } from './preview/protocol';
import { mappingAssistanceDelayMs } from './preview/policy';
import type { MappingDirection } from '../../tools/mappingSource';
import type { RelatedSnapshotV1 } from '../../interfaces/relatedIssueMapping';

/** Inputs are resolved by the modal so temporary tests share its sample and inputs. */
export type TemporaryTestInputs =
	| {
			readonly status: 'ready';
			readonly apiVersion: '2' | '3';
			readonly issue?: unknown;
			readonly related?: RelatedSnapshotV1;
			readonly value?: unknown;
			readonly dataSource: Record<string, unknown>;
			readonly sourceRevision: number;
			readonly generation: number;
			readonly label: string;
	  }
	| {
			readonly status: 'blocked';
			readonly label: string;
			readonly result: 'waiting' | 'invalid-input' | 'unsupported-input';
	  };

export interface TemporaryTestHost {
	readonly doc: Document;
	readonly win: Window;
	readonly t: (key: string) => string;
	readonly sessionPrefix: string;
	resolve(direction: MappingDirection): TemporaryTestInputs;
	makeClient(): MappingPreviewClient;
}

/**
 * Independent temporary expressions for both directions. Each row owns its own
 * editor, client, revision and result, and nothing is written to settings.
 */
export class TemporaryTests {
	private readonly rows = new Set<TemporaryTestRow>();
	private testId = 0;

	constructor(private readonly host: TemporaryTestHost) {}

	mount(panel: HTMLElement, direction: MappingDirection): void {
		const t = this.host.t;
		const details = panel.createEl('details', { cls: 'mapping-authoring-spoiler mapping-authoring-tests' });
		details.createEl('summary', { text: t('temporary_tests') });
		details.createEl('p', { cls: 'setting-item-description', text: t('temporary_tests_hint') });
		const list = details.createDiv('mapping-authoring-test-list');
		new Setting(details)
			.addButton((button) => {
				button
					.setButtonText(t('test_add'))
					.setClass('mapping-authoring-test-add')
					.onClick(() => this.add(list, direction));
				button.buttonEl.dataset.mapping = 'test-add';
			})
			.addButton((button) => {
				button
					.setButtonText(t('test_reset'))
					.setClass('mapping-authoring-test-reset')
					.onClick(() => this.reset(direction));
				button.buttonEl.dataset.mapping = 'test-reset';
			});
		details.dataset.direction = direction;
	}

	/** Inputs, the sample or the note changed: retest rows without touching sources. */
	refresh(direction?: MappingDirection): void {
		for (const row of this.rows) if (!direction || row.direction === direction) row.schedule();
	}

	dispose(): void {
		for (const row of this.rows) row.dispose();
		this.rows.clear();
	}

	private add(list: HTMLElement, direction: MappingDirection): void {
		const row = new TemporaryTestRow(this.host, direction, `test-${++this.testId}`, list, () => {
			this.rows.delete(row);
		});
		this.rows.add(row);
	}

	private reset(direction: MappingDirection): void {
		for (const row of [...this.rows]) if (row.direction === direction) row.remove();
	}
}

class TemporaryTestRow {
	readonly direction: MappingDirection;
	private readonly client: MappingPreviewClient;
	private readonly editorShell: HTMLElement;
	private readonly label: HTMLElement;
	private readonly result: HTMLElement;
	private readonly editor: EditorView;
	private revision = 1;
	private token = 0;
	private timer?: number;
	private disposed = false;

	constructor(
		private readonly host: TemporaryTestHost,
		direction: MappingDirection,
		private readonly id: string,
		list: HTMLElement,
		private readonly onRemove: () => void,
	) {
		this.direction = direction;
		const t = host.t;
		const box = list.createDiv('mapping-authoring-test');
		box.dataset.mapping = id;
		box.dataset.direction = direction;
		const header = box.createDiv('mapping-authoring-test-header');
		header.createEl('span', { cls: 'mapping-authoring-test-title', text: t('test_expression') });
		const remove = header.createEl('button', { cls: 'mapping-authoring-test-remove', text: '✕' });
		remove.dataset.mapping = 'test-remove';
		remove.setAttribute('aria-label', t('test_remove'));
		remove.addEventListener('click', () => this.remove());
		this.editorShell = box.createDiv('mapping-authoring-editor mapping-authoring-test-editor');
		this.label = box.createEl('p', { cls: 'setting-item-description', text: t('checking') });
		this.result = box.createEl('pre', { cls: 'value-display' });
		this.result.dataset.status = 'idle';
		this.client = host.makeClient();
		this.editor = new EditorView({
			parent: this.editorShell,
			state: EditorState.create({
				doc: direction === 'toJira' ? 'value' : 'issue.fields.summary',
				extensions: [
					javascript(),
					drawSelection({ cursorBlinkRate: 0 }),
					EditorView.lineWrapping,
					placeholder(
						direction === 'fromJira'
							? '(issue, api_version, data_source, related) => …'
							: '(value, api_version, data_source) => …',
					),
					EditorView.contentAttributes.of({ 'aria-label': t('test_expression') }),
					tooltips({ parent: host.doc.defaultView?.document.body ?? document.body }),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) this.schedule();
					}),
				],
			}),
		});
		void this.client.check().then((available) => {
			if (this.disposed) return;
			if (available) this.schedule();
			else {
				this.result.dataset.status = 'unavailable';
				this.label.setText(t('engine_unavailable'));
			}
		});
	}

	remove(): void {
		this.dispose();
		this.onRemove();
	}

	schedule(): void {
		if (this.disposed) return;
		this.host.win.clearTimeout(this.timer);
		this.revision++;
		this.token++;
		if (this.client.capability === 'available') this.client.cancel();
		if (this.client.capability !== 'available') return;
		this.result.dataset.status = 'waiting';
		this.result.setText('');
		this.label.setText(this.host.t('auto_waiting'));
		this.timer = this.host.win.setTimeout(() => void this.run(), mappingAssistanceDelayMs);
	}

	dispose(): void {
		this.disposed = true;
		this.host.win.clearTimeout(this.timer);
		this.editor.destroy();
		this.client.dispose();
		for (const element of [this.editorShell, this.label, this.result]) element.parentElement?.remove();
	}

	private async run(): Promise<void> {
		if (this.disposed) return;
		const t = this.host.t;
		const inputs = this.host.resolve(this.direction);
		if (inputs.status !== 'ready') {
			this.result.dataset.status = inputs.result;
			this.result.setText('');
			this.label.setText(inputs.label);
			return;
		}
		const source = this.editor.state.doc.toString();
		if (!source.trim()) {
			this.result.dataset.status = 'idle';
			this.result.setText('');
			this.label.setText(t('checking'));
			return;
		}
		const token = ++this.token;
		this.result.dataset.status = 'running';
		this.label.setText(t('running'));
		const response = await this.client.run({
			source,
			direction: this.direction,
			apiVersion: inputs.apiVersion,
			issue: inputs.issue,
			dataSource: inputs.dataSource,
			value: inputs.value,
			related: this.direction === 'fromJira' ? inputs.related : undefined,
			intent: {
				sessionId: `${this.host.sessionPrefix}:${this.id}`,
				generation: inputs.generation,
				expressionRevision: this.revision,
				sourceRevision: inputs.sourceRevision,
			},
		});
		if (this.disposed || token !== this.token || response.status === 'cancelled') return;
		this.result.dataset.status = response.status;
		this.label.setText(`${inputs.label} · ${t(this.direction === 'fromJira' ? 'from_jira' : 'to_jira')}`);
		this.result.setText(formatPreviewResult(response, t));
	}
}
