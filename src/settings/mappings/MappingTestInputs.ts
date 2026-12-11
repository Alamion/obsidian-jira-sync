import { Setting, type App, type Vault } from 'obsidian';
import { TemplateSuggest } from '../components/TemplateSuggest';
import { previewPolicy } from './preview/policy';
import { MappingNoteInput, type MappingNoteData, type MappingNoteState } from './noteInputs';

export type MappingDataSourceState =
	| { readonly status: 'empty'; readonly value: Record<string, unknown> }
	| { readonly status: 'ready'; readonly value: Record<string, unknown> }
	| { readonly status: 'invalid' }
	| { readonly status: 'too-large' };

export interface MappingNoteField {
	readonly namespace: 'frontmatter' | 'body';
	readonly name: string;
}

export type MappingValueMode = 'json' | 'note';

export type MappingNoteFieldValue =
	| { readonly status: 'missing' }
	| { readonly status: 'ready'; readonly value: unknown; readonly text: string };

export type MappingValueInput =
	| { readonly status: 'ready'; readonly value: unknown }
	| { readonly status: 'invalid-json' | 'unsupported-input' }
	| { readonly status: 'note-unavailable'; readonly label: string };

const encoder = new TextEncoder();
const bytes = (text: string): number => encoder.encode(text).length;

/** Only an explicit own JSON object is accepted; expressions never run here. */
export function parseDataSource(text: string): MappingDataSourceState {
	const trimmed = text.trim();
	if (!trimmed) return { status: 'empty', value: {} };
	if (bytes(trimmed) > previewPolicy.inputBytes) return { status: 'too-large' };
	let parsed: unknown;
	try {
		parsed = JSON.parse(trimmed);
	} catch {
		return { status: 'invalid' };
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { status: 'invalid' };
	const prototype = Object.getPrototypeOf(parsed);
	if (prototype !== Object.prototype && prototype !== null) return { status: 'invalid' };
	return { status: 'ready', value: parsed as Record<string, unknown> };
}

function readField(data: MappingNoteData, field: MappingNoteField): MappingNoteFieldValue {
	const namespace = field.namespace === 'frontmatter' ? data.frontmatter : data.body;
	if (!Object.prototype.hasOwnProperty.call(namespace, field.name)) return { status: 'missing' };
	const raw: unknown = namespace[field.name];
	return { status: 'ready', value: raw, text: JSON.stringify(raw) ?? 'null' };
}

/** Note values retain their original types, just as in the sync path. */
export function noteFieldValue(data: MappingNoteData, field: MappingNoteField): MappingNoteFieldValue {
	return readField(data, field);
}

/**
 * Sync reads To Jira values only from the note frontmatter (`localToJiraFields` is
 * called with frontmatter; body sections are From Jira projections), so the preview
 * resolves the authored field name there and nowhere else.
 */
export function resolveNoteField(data: MappingNoteData, name: string): MappingNoteFieldValue {
	if (!name) return { status: 'missing' };
	return readField(data, { namespace: 'frontmatter', name });
}

export function parseManualValue(text: string): MappingValueInput {
	if (text.length > previewPolicy.inputBytes) return { status: 'unsupported-input' };
	try {
		return { status: 'ready', value: JSON.parse(text) };
	} catch {
		return { status: 'invalid-json' };
	}
}

export interface MappingTestInputsOptions {
	readonly app: App;
	readonly vault: Pick<Vault, 'getFileByPath' | 'read'>;
	readonly templateDirectory: string | null;
	readonly t: (key: string, dict?: Record<string, unknown>) => string;
	/** The mapping's Obsidian field name resolves the note field; there is no separate picker. */
	readonly getFieldName: () => string;
	readonly onDataSource: () => void;
	readonly onValue: () => void;
}

/**
 * Ephemeral preview inputs owned by the authoring modal: a bounded JSON data_source
 * shared by both directions, and a To Jira value authored as JSON or read from one
 * field of a note/template. Nothing here saves settings, writes notes or evaluates.
 */
export class MappingTestInputs {
	readonly note: MappingNoteInput;
	private dataSourceText = '';
	private dataSourceRevision = 0;
	private mode: MappingValueMode = 'json';
	private manualText = '"Example"';
	private notePath = '';
	private suggest?: TemplateSuggest;
	private modeSelect?: HTMLSelectElement;
	private noteInput?: HTMLInputElement;
	private valueSetting?: Setting;
	private noteSetting?: Setting;
	private valueLabel?: HTMLElement;
	private statusLabel?: HTMLElement;

	constructor(private readonly options: MappingTestInputsOptions) {
		this.note = new MappingNoteInput(options.vault, () => {
			this.renderNote();
			this.options.onValue();
		});
	}

	get dataSource(): MappingDataSourceState {
		return parseDataSource(this.dataSourceText);
	}

	/** Cheap completion/signature token: changes only when the authored JSON text changes. */
	get dataSourceToken(): number {
		return this.dataSourceRevision;
	}

	get dataSourceLabel(): string {
		const state = this.dataSource;
		if (state.status === 'empty') return '{}';
		if (state.status === 'ready') return `{${Object.keys(state.value).length}}`;
		return this.options.t(state.status === 'invalid' ? 'data_source_invalid' : 'unsupported-input');
	}

	get valueMode(): MappingValueMode {
		return this.mode;
	}

	get usesNoteValue(): boolean {
		return this.mode === 'note';
	}

	get manualValueText(): string {
		return this.manualText;
	}

	/** Changes whenever the To Jira input resolution could change. */
	get valueToken(): string {
		if (this.mode === 'json') return `json:${this.manualText}`;
		const state = this.note.state;
		const stamp = state.status === 'ready' ? state.snapshot?.stamp : undefined;
		return `note:${this.options.getFieldName()}:${this.notePath}:${stamp?.mtime}:${stamp?.size}:${state.status}`;
	}

	/** Manual JSON, or one field of the selected note/template, supplies the To Jira value. */
	toJiraValue(): MappingValueInput {
		if (this.mode === 'json') return parseManualValue(this.manualText);
		const fieldName = this.options.getFieldName();
		if (!fieldName) return { status: 'note-unavailable', label: this.options.t('note_field_missing') };
		const state = this.note.state;
		if (state.status !== 'ready' || !state.snapshot) return { status: 'note-unavailable', label: this.describe(state) };
		const value = resolveNoteField(state.snapshot.data, fieldName);
		return value.status === 'ready'
			? { status: 'ready', value: value.value }
			: { status: 'note-unavailable', label: this.describe(state) };
	}

	/** Extra values are read by both directions as `data_source`. */
	mountDataSource(host: HTMLElement): void {
		const t = this.options.t;
		new Setting(host)
			.setName(t('data_source'))
			.setDesc(t('data_source_hint'))
			.addTextArea((text) => {
				text.setPlaceholder('{}')
					.setValue(this.dataSourceText)
					.onChange((value) => {
						this.dataSourceText = value;
						this.dataSourceRevision++;
						this.renderStatus();
						this.options.onDataSource();
					});
				text.inputEl.rows = 2;
				text.inputEl.dataset.mapping = 'data-source';
				text.inputEl.setAttribute('aria-label', t('data_source'));
			});
		this.statusLabel = host.createEl('p', { cls: 'setting-item-description' });
		this.statusLabel.dataset.mapping = 'data-source-status';
		this.renderStatus();
	}

	mountValue(host: HTMLElement): void {
		const t = this.options.t;
		new Setting(host).setName(t('value_mode')).addDropdown((dropdown) => {
			this.modeSelect = dropdown.selectEl;
			dropdown.selectEl.dataset.mapping = 'value-mode';
			dropdown.selectEl.setAttribute('aria-label', t('value_mode'));
			dropdown
				.addOption('json', t('value_from_json'))
				.addOption('note', t('value_from_note'))
				.setValue(this.mode)
				.onChange((value) => {
					this.mode = value === 'note' ? 'note' : 'json';
					if (this.mode === 'note' && this.notePath) void this.note.load(this.notePath);
					else this.note.clear();
					this.renderMode();
				});
		});
		this.valueSetting = new Setting(host).setName(t('input_value')).addTextArea((text) => {
			text.setValue(this.manualText)
				.setPlaceholder('"Example"')
				.onChange((value) => {
					this.manualText = value;
					this.options.onValue();
				});
			text.inputEl.dataset.mapping = 'value';
			text.inputEl.setAttribute('aria-label', t('input_value'));
		});
		this.noteSetting = new Setting(host).setName(t('note_context')).addText((text) => {
			this.noteInput = text.inputEl;
			text.setPlaceholder(t('note_placeholder'))
				.setValue(this.notePath)
				.onChange((value) => {
					this.notePath = value.trim();
					if (this.notePath) void this.note.load(this.notePath);
					else this.note.clear();
				});
			text.inputEl.dataset.mapping = 'note-path';
			text.inputEl.setAttribute('aria-label', t('note_context'));
			this.suggest = new TemplateSuggest(
				this.options.app,
				text.inputEl,
				this.options.templateDirectory,
				(path) => {
					this.notePath = path;
					if (this.noteInput) this.noteInput.value = path;
					void this.note.load(path);
				},
				false,
			);
		});
		this.noteSetting.addButton(button => {
			button.setIcon('refresh-cw').setTooltip(t('refresh_note')).onClick(() => this.reloadNote());
			button.buttonEl.dataset.mapping = 'reload-note';
		});
		this.valueLabel = host.createEl('p', { cls: 'setting-item-description' });
		this.valueLabel.dataset.mapping = 'note-value';
		this.renderMode();
	}

	/** The authored field name changed outside the note lifecycle. */
	refresh(): void {
		this.renderNote();
	}

	notifyVaultChange(path: string | undefined): void {
		if (!this.notePath || (path && path !== this.notePath)) return;
		this.note.invalidate();
	}

	reloadNote(): void {
		if (this.mode === 'note' && this.notePath) void this.note.load(this.notePath);
	}

	dispose(): void {
		this.suggest?.close();
		this.note.dispose();
	}

	private renderMode(): void {
		if (this.modeSelect) this.modeSelect.value = this.mode;
		const noteMode = this.mode === 'note';
		if (this.valueSetting) this.valueSetting.settingEl.hidden = noteMode;
		if (this.noteSetting) this.noteSetting.settingEl.hidden = !noteMode;
		this.renderNote();
	}

	private renderStatus(): void {
		if (!this.statusLabel) return;
		const state = this.dataSource;
		this.statusLabel.setText(
			state.status === 'invalid'
				? this.options.t('data_source_invalid')
				: state.status === 'too-large'
					? this.options.t('data_source_too_large')
					: '',
		);
	}

	private renderNote(): void {
		if (!this.valueLabel) return;
		const state = this.note.state;
		this.valueLabel.dataset.status = this.mode === 'json' ? 'ready' : state.status;
		this.valueLabel.setText(this.mode === 'json' ? this.options.t('manual_input') : this.describe(state));
	}

	private describe(state: MappingNoteState): string {
		const t = this.options.t;
		if (state.status !== 'ready' || !state.snapshot) return t(`note_${state.status}`);
		const stamp = state.snapshot.stamp;
		const fieldName = this.options.getFieldName();
		if (!fieldName) return `${stamp.path} · ${t('note_field_missing')}`;
		const value = resolveNoteField(state.snapshot.data, fieldName);
		const source = `frontmatter.${fieldName}`;
		return value.status === 'ready'
			? `${source} = ${truncate(value.text)} · ${new Date(stamp.mtime).toLocaleString()}`
			: `${source} · ${t('note_field_missing')}`;
	}
}

function truncate(text: string): string {
	return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}
