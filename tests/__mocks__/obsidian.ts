export const Platform = { isDesktopApp: true, isMobileApp: false };

export function setTooltip(el: HTMLElement, tooltip: string): void {
	el.setAttribute('aria-label', tooltip);
}
export function displayTooltip(_el: HTMLElement, _tooltip: string): void {}

export class Plugin {
	basesViews = new Map<string, unknown>();
	basesRegistrationResult = true;
	registerBasesView(type: string, registration: unknown): boolean {
		if (this.basesRegistrationResult) this.basesViews.set(type, registration);
		return this.basesRegistrationResult;
	}
	app: App;
	settings: Record<string, any> = {};

	constructor() {
		this.app = new App();
	}

	async loadData(): Promise<any> {
		return {};
	}

	async saveData(data: any): Promise<void> {}

	addCommand(_cmd: any): void {}

	addSettingTab(_tab: any): void {}

	registerEvent(_event: any): void {}

	registerEditorExtension(_ext: any): void {}

	registerMarkdownPostProcessor(_proc: any): void {}

	registerInterval(_id: number): number {
		return 0;
	}
}

export class App {
	vault = new Vault();
	workspace = new Workspace();
	metadataCache = new MetadataCache();
	fileManager = new FileManager();
}

export class Vault {
	configDir = '.obsidian';
	files = new Map<string, TFile>();
	contents = new Map<TFile, string>();
	private listeners = new Map<string, Set<(...args: unknown[]) => void>>();
	seedFile(path: string, content = '', ctime = 1): TFile {
		const file = new TFile();
		Object.assign(file, {
			path,
			name: path.split('/').pop() ?? path,
			basename: (path.split('/').pop() ?? path).replace(/\.[^.]+$/, ''),
			extension: path.includes('.') ? path.split('.').pop() : '',
			vault: this,
			stat: { ctime, mtime: ctime, size: content.length },
		});
		this.files.set(path, file);
		this.contents.set(file, content);
		return file;
	}
	getAbstractFileByPath(path: string): TFile | null {
		return this.files.get(path) ?? null;
	}
	getFiles(): TFile[] {
		return [...this.files.values()];
	}
	getMarkdownFiles(): TFile[] {
		return [...this.files.values()].filter((file) => file.extension === 'md');
	}
	getRoot(): TFolder {
		const root = new TFolder();
		root.children = this.getFiles();
		return root;
	}
	on(name: string, callback: (...args: unknown[]) => void): { off: () => void } {
		const callbacks = this.listeners.get(name) ?? new Set();
		callbacks.add(callback);
		this.listeners.set(name, callbacks);
		return { off: () => callbacks.delete(callback) };
	}
	trigger(name: string, ...args: unknown[]): void {
		this.listeners.get(name)?.forEach((callback) => callback(...args));
	}
	async read(_file: TFile): Promise<string> {
		return this.contents.get(_file) ?? '';
	}
	async cachedRead(file: TFile): Promise<string> {
		return this.read(file);
	}
	async process(_file: TFile, _fn: (data: string) => string): Promise<string> {
		const next = _fn(await this.read(_file));
		this.contents.set(_file, next);
		this.trigger('modify', _file);
		return next;
	}
	async create(_path: string, _content: string): Promise<TFile> {
		const file = this.seedFile(_path, _content);
		this.trigger('create', file);
		return file;
	}
	async rename(_file: TFile, _newPath: string): Promise<void> {
		const oldPath = _file.path;
		this.files.delete(oldPath);
		_file.path = _newPath;
		_file.name = _newPath.split('/').pop() ?? _newPath;
		_file.basename = _file.name.replace(/\.[^.]+$/, '');
		this.files.set(_newPath, _file);
		this.trigger('rename', _file, oldPath);
	}
	async delete(file: TFile): Promise<void> {
		if (this.files.get(file.path) !== file) return;
		this.files.delete(file.path);
		this.contents.delete(file);
		this.trigger('delete', file);
	}
	getFileByPath(_path: string): TFile | null {
		return this.files.get(_path) ?? null;
	}
	getFolderByPath(_path: string): TFolder | null {
		return null;
	}
	async createFolder(_path: string): Promise<void> {}
}

export function getLanguage(): string {
	return 'en';
}

export class TFile {
	basename = '';
	stat = { ctime: 1, mtime: 1, size: 0 };
	path: string = '';
	extension: string = 'md';
	name: string = '';
	parent: TFolder | null = null;
	vault: Vault = new Vault();
}

export class TFolder {
	path: string = '';
	name: string = '';
	children: (TFile | TFolder)[] = [];
	isRoot(): boolean {
		return false;
	}
}

export class AbstractInputSuggest<T> {
	constructor(
		protected app: App,
		protected inputEl: HTMLInputElement,
	) {}
	setValue(value: string): void {
		this.inputEl.value = value;
	}
	close(): void {}
	getSuggestions(_query: string): T[] {
		return [];
	}
}

export class Workspace {
	on(_name: string, _cb: (...args: any[]) => any): void {}
	openLinkText(_path: string, _sourcePath?: string): Promise<void> {
		return Promise.resolve();
	}
}

export class MetadataCache {
	getFileCache(_file: TFile): any {
		return null;
	}
}

export class FileManager {
	frontmatter = new Map<TFile, Record<string, unknown>>();
	writes: { file: TFile; frontmatter: Record<string, unknown> }[] = [];
	failNext: Error | null = null;
	async processFrontMatter(file: TFile, fn: (frontmatter: Record<string, unknown>) => void): Promise<void> {
		if (this.failNext) {
			const error = this.failNext;
			this.failNext = null;
			throw error;
		}
		const next = structuredClone(this.frontmatter.get(file) ?? {});
		fn(next);
		this.frontmatter.set(file, next);
		this.writes.push({ file, frontmatter: structuredClone(next) });
	}
}

export class MenuItem {
	setTitle(_title: string): this {
		return this;
	}
	setDisabled(_value?: boolean): this {
		return this;
	}
	onClick(_callback: () => void): this {
		return this;
	}
}
export class Menu {
	addItem(callback: (item: MenuItem) => void): this {
		callback(new MenuItem());
		return this;
	}
	showAtPosition(_position: { x: number; y: number }): void {}
}

export class Modal {
	app: App;
	contentEl: HTMLElement;

	constructor(app: App) {
		this.app = app;
		this.contentEl = document.createElement('div');
	}

	open(): void {}
	close(): void {}
}

export class Setting {
	settingEl = document.createElement('div');
	infoEl = document.createElement('div');
	nameEl = document.createElement('div');
	descEl = document.createElement('div');
	controlEl = document.createElement('div');
	constructor(_containerEl: HTMLElement) {
		this.settingEl.className = 'setting-item';
		this.infoEl.className = 'setting-item-info';
		this.nameEl.className = 'setting-item-name';
		this.descEl.className = 'setting-item-description';
		this.controlEl.className = 'setting-item-control';
		this.infoEl.append(this.nameEl, this.descEl);
		this.settingEl.append(this.infoEl, this.controlEl);
		_containerEl.append(this.settingEl);
		this.setName('');
		this.setDesc('');
	}
	setName(_name: string): this {
		this.nameEl.textContent = _name;
		return this;
	}
	setDesc(_desc: string): this {
		this.descEl.textContent = _desc;
		return this;
	}
	addText(_cb: (text: TextComponent) => any): this {
		return this;
	}
	addTextArea(_cb: (text: TextComponent) => any): this {
		return this;
	}
	addButton(_cb: (btn: ButtonComponent) => any): this {
		return this;
	}
	addDropdown(_cb: (dropdown: DropdownComponent) => any): this {
		return this;
	}
	addColorPicker(cb: (picker: any) => unknown): this {
		const input = document.createElement('input');
		input.type = 'color';
		this.controlEl.append(input);
		const picker = {
			setValue(value: string) {
				input.value = value;
				return picker;
			},
			onChange(callback: (value: string) => void) {
				input.addEventListener('input', () => callback(input.value));
				return picker;
			},
		};
		cb(picker);
		return this;
	}
	addExtraButton(cb: (button: any) => unknown): this {
		const input = document.createElement('button');
		this.controlEl.append(input);
		const button = {
			extraSettingsEl: input,
			setIcon(_value: string) {
				return button;
			},
			setTooltip(value: string) {
				input.setAttribute('aria-label', value);
				return button;
			},
			onClick(callback: () => void) {
				input.addEventListener('click', callback);
				return button;
			},
		};
		cb(button);
		return this;
	}
}

export class TextComponent {
	inputEl: HTMLInputElement;
	constructor() {
		this.inputEl = document.createElement('input');
	}
	setPlaceholder(_placeholder: string): this {
		return this;
	}
	setValue(_value: string): this {
		return this;
	}
	onChange(_cb: (value: string) => void): this {
		return this;
	}
}

export class ButtonComponent {
	buttonEl: HTMLButtonElement;
	constructor(container?: HTMLElement) {
		this.buttonEl = document.createElement('button');
		container?.append(this.buttonEl);
	}
	setButtonText(text: string): this {
		this.buttonEl.textContent = text;
		return this;
	}
	setDisabled(disabled: boolean): this {
		this.buttonEl.disabled = disabled;
		return this;
	}
	setIcon(icon: string): this {
		this.buttonEl.dataset.icon = icon;
		return this;
	}
	setCta(): this {
		return this;
	}
	onClick(cb: () => void): this {
		this.buttonEl.addEventListener('click', cb);
		return this;
	}
}

export class DropdownComponent {
	selectEl: HTMLSelectElement;
	constructor(container?: HTMLElement) {
		this.selectEl = document.createElement('select');
		container?.append(this.selectEl);
	}
	addOption(value: string, display: string): this {
		const option = document.createElement('option');
		option.value = value;
		option.textContent = display;
		this.selectEl.append(option);
		return this;
	}
	setValue(value: string): this {
		this.selectEl.value = value;
		return this;
	}
	setDisabled(disabled: boolean): this {
		this.selectEl.disabled = disabled;
		return this;
	}
	onChange(cb: (value: string) => void): this {
		this.selectEl.addEventListener('change', () => cb(this.selectEl.value));
		return this;
	}
}

export class Notice {
	constructor(_message: string) {}
}

export class Scope {
	handlers: Array<{ key: string; func: () => boolean | void }> = [];
	constructor(public parent?: Scope) {}
	register(_modifiers: string[] | null, key: string, func: () => boolean | void) {
		const handler = { key, func };
		this.handlers.push(handler);
		return handler;
	}
}

export function setIcon(element: HTMLElement, icon: string): void {
	element.dataset.icon = icon;
}

export function requestUrl(params: any): Promise<any> {
	return Promise.resolve({ status: 200, json: {}, text: '' });
}

export class Component {
	children = new Set<Component>();
	private disposers: (() => void)[] = [];
	loaded = false;
	load(): void {
		if (this.loaded) return;
		this.loaded = true;
		this.onload();
		this.children.forEach((child) => child.load());
	}
	onload(): void {}
	onunload(): void {}
	unload(): void {
		this.children.forEach((child) => child.unload());
		this.children.clear();
		this.disposers
			.splice(0)
			.reverse()
			.forEach((dispose) => dispose());
		this.onunload();
		this.loaded = false;
	}
	addChild<T extends Component>(child: T): T {
		this.children.add(child);
		if (this.loaded) child.load();
		return child;
	}
	removeChild<T extends Component>(child: T): T {
		if (this.children.delete(child)) child.unload();
		return child;
	}
	register(dispose: () => void): void {
		this.disposers.push(dispose);
	}
	registerEvent(event: { off: () => void }): void {
		this.register(() => event.off());
	}
	registerDomEvent(el: EventTarget, name: string, callback: EventListener, options?: boolean): void {
		el.addEventListener(name, callback, options);
		this.register(() => el.removeEventListener(name, callback, options));
	}
	registerInterval(id: number): number {
		this.register(() => window.clearInterval(id));
		return id;
	}
}

export type BasesPropertyId = `note.${string}` | `file.${string}` | `formula.${string}`;
export function parsePropertyId(id: string): { type: string; name: string } {
	const match = /^(note|file|formula)\.(.+)$/.exec(id);
	if (!match) return { type: 'note', name: id };
	return { type: match[1], name: match[2] };
}
function propertyId(id: string): BasesPropertyId {
	const { type, name } = parsePropertyId(id);
	return `${type}.${name}` as BasesPropertyId;
}

export class Value {
	constructor(public value: unknown = null) {}
	toString(): string {
		return this.value == null ? '' : String(this.value);
	}
	isTruthy(): boolean {
		return Boolean(this.value);
	}
	static equals(a: Value | null, b: Value | null): boolean {
		return Object.is(a?.value ?? null, b?.value ?? null);
	}
	equals(other: Value): boolean {
		return Value.equals(this, other);
	}
	renderTo(el: HTMLElement, _context?: unknown): void {
		el.append(document.createTextNode(this.toString()));
	}
}
export class NullValue extends Value {
	static value = new NullValue();
}
export class StringValue extends Value {
	constructor(value: string) {
		super(value);
	}
}
export class NumberValue extends Value {
	constructor(value: number) {
		super(value);
	}
}
export class BooleanValue extends Value {
	constructor(value: boolean) {
		super(value);
	}
}
export class DateValue extends Value {
	dateOnly(): DateValue {
		return new DateValue(this.toString().slice(0, 10));
	}
	static parseFromString(input: string): DateValue | null {
		return Number.isNaN(Date.parse(input)) ? null : new DateValue(input);
	}
}
export class ListValue extends Value {
	constructor(public values: Value[]) {
		super(values);
	}
	toString(): string {
		return this.values.map((value) => value.toString()).join(', ');
	}
	length(): number {
		return this.values.length;
	}
	get(index: number): Value {
		return this.values[index] ?? new NullValue();
	}
}
export class BasesEntry {
	constructor(
		public file: TFile,
		public values: Record<string, Value> = {},
	) {}
	getValue(id: BasesPropertyId): Value | null {
		return this.values[id] ?? this.values[parsePropertyId(id).name] ?? null;
	}
}
export class BasesEntryGroup {
	constructor(
		public key: Value | undefined = undefined,
		public entries: BasesEntry[] = [],
	) {}
	hasKey(): boolean {
		return this.key !== undefined && !(this.key instanceof NullValue);
	}
}
export class BasesQueryResult {
	constructor(
		public data: BasesEntry[] = [],
		public groupedData: BasesEntryGroup[] = [new BasesEntryGroup(undefined, data)],
		public properties: BasesPropertyId[] = [],
	) {}
}
export class BasesViewConfig {
	constructor(public values: Record<string, unknown> = {}) {}
	get groupBy(): unknown {
		return this.values.groupBy;
	}
	setGroupBy(value: unknown): void {
		this.values.groupBy = value;
	}
	get name(): string {
		return String(this.values.name ?? 'Board');
	}
	get(key: string): unknown {
		return key === 'groupBy' ? undefined : this.values[key];
	}
	set(key: string, value: unknown): void {
		if (value === null) delete this.values[key];
		else this.values[key] = value;
	}
	getAsPropertyId(key: string): BasesPropertyId | null {
		const value = this.get(key);
		return typeof value === 'string' && value.length > 0 ? propertyId(value) : null;
	}
	getOrder(): BasesPropertyId[] {
		const order = this.get('order');
		return Array.isArray(order) ? order.filter((id): id is string => typeof id === 'string').map(propertyId) : [];
	}
	getSort(): { property: BasesPropertyId; direction: 'ASC' | 'DESC' }[] {
		const sort = this.get('sort');
		if (!Array.isArray(sort)) return [];
		return sort.flatMap((item: unknown) => {
			if (!item || typeof item !== 'object') return [];
			const { property, direction } = item as Record<string, unknown>;
			if (typeof property !== 'string' || (direction !== 'ASC' && direction !== 'DESC')) return [];
			return [{ property: propertyId(property), direction }];
		});
	}
	getDisplayName(id: BasesPropertyId): string {
		return parsePropertyId(id).name;
	}
}
export class QueryController {
	views = new Set<BasesView>();
	constructor(
		public app = new App(),
		public config = new BasesViewConfig(),
		public data = new BasesQueryResult(),
	) {}
	replaceResults(result: BasesQueryResult): void {
		this.data = result;
		this.views.forEach((view) => view.onDataUpdated());
	}
}
export abstract class BasesView extends Component {
	abstract type: string;
	constructor(public controller: QueryController) {
		super();
		controller.views.add(this);
		this.register(() => controller.views.delete(this));
	}
	get app(): App {
		return this.controller.app;
	}
	get config(): BasesViewConfig {
		return this.controller.config;
	}
	get data(): BasesQueryResult {
		return this.controller.data;
	}
	get allProperties(): BasesPropertyId[] {
		return this.data.properties;
	}
	abstract onDataUpdated(): void;
}
