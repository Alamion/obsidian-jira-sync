import { ButtonComponent, Component, Notice, TFile, setTooltip, displayTooltip } from 'obsidian';
import type { App } from 'obsidian';
import { timerBlocks, timerState, timerDuration, toggleTimer, type TimerBlock } from './timekeepFormat';
import { useTranslations } from '../../localization/translator';

const t = useTranslations('kanban').t;
interface State {
	blocks: TimerBlock[];
	busy: boolean;
	uncertain: boolean;
	error?: string;
	revision: number;
	running: boolean;
	loaded: boolean;
	ctime: number;
	mtime: number;
	size: number;
	reading?: Promise<void>;
}
interface Mount {
	file: TFile;
	ctime: number;
	paint(): void;
}
export interface TimekeepCardProvider {
	mount(owner: Component, el: HTMLElement, file: TFile, visibility?: (visible: boolean) => void): void;
}

export class TimekeepCards extends Component implements TimekeepCardProvider {
	private readonly states = new Map<TFile, State>();
	private readonly mounts = new Set<Mount>();
	private readonly fileMounts = new Map<TFile, Set<Mount>>();
	private readonly inactiveCacheLimit = 128;
	private clock: number | null = null;
	private disposed = false;
	constructor(private readonly app: App) {
		super();
	}
	onload(): void {
		this.registerEvent(
			this.app.vault.on('modify', (file) => {
				if (!(file instanceof TFile)) return;
				const state = this.states.get(file);
				if (!state) return;
				state.loaded = false;
				state.revision++;
				if (this.fileMounts.has(file) && !state.busy && !state.uncertain) void this.refresh(file);
			}),
		);
		this.registerEvent(
			this.app.vault.on('delete', (file) => {
				if (file instanceof TFile && this.states.has(file)) this.emit(file);
			}),
		);
		this.register(() => {
			this.disposed = true;
			if (this.clock !== null) window.clearInterval(this.clock);
			this.clock = null;
			this.mounts.clear();
			this.fileMounts.clear();
			this.states.clear();
		});
	}
	private available(): boolean {
		const registry = (
			this.app as App & { plugins?: { plugins?: Record<string, { manifest?: { version?: string } }> } }
		).plugins;
		return !!registry?.plugins?.timekeep;
	}
	private state(file: TFile): State {
		let state = this.states.get(file);
		if (!state || state.ctime !== file.stat.ctime) {
			state = {
				blocks: [],
				busy: false,
				uncertain: false,
				error: 'loading',
				revision: 0,
				running: false,
				loaded: false,
				ctime: file.stat.ctime,
				mtime: -1,
				size: -1,
			};
			this.states.set(file, state);
		}
		return state;
	}
	private valid(mount: Mount): boolean {
		return (
			!this.disposed &&
			this.mounts.has(mount) &&
			mount.file.stat.ctime === mount.ctime &&
			this.app.vault.getFileByPath(mount.file.path) === mount.file
		);
	}
	private emit(file: TFile): void {
		for (const mount of this.fileMounts.get(file) ?? []) mount.paint();
		this.updateClock();
	}
	private prune(): void {
		if (this.states.size - this.fileMounts.size <= this.inactiveCacheLimit) return;
		for (const [file, state] of this.states) {
			if (!this.fileMounts.has(file) && !state.busy && !state.uncertain && !state.reading)
				this.states.delete(file);
			if (this.states.size - this.fileMounts.size <= this.inactiveCacheLimit) break;
		}
	}
	private publish(file: TFile, state: State, content: string): void {
		state.blocks = timerBlocks(content);
		state.running = state.blocks.some((block) => block.data && timerState(block.data).running);
		state.loaded = true;
		state.mtime = file.stat.mtime;
		state.size = file.stat.size;
		delete state.error;
	}
	private updateClock(): void {
		if (this.mounts.size && this.clock === null) {
			let supported = this.available();
			this.clock = window.setInterval(() => {
				const next = this.available(),
					changed = next !== supported;
				supported = next;
				for (const mount of this.mounts) if (changed || this.states.get(mount.file)?.running) mount.paint();
			}, 1000);
		} else if (!this.mounts.size && this.clock !== null) {
			window.clearInterval(this.clock);
			this.clock = null;
		}
	}
	private async refresh(file: TFile, explicit = false): Promise<void> {
		if (this.disposed || !this.states.has(file)) return;
		const state = this.state(file);
		if (state.reading) {
			await state.reading;
			if (explicit) await this.refresh(file, true);
			return;
		}
		const read = async (): Promise<void> => {
			while (!this.disposed && this.states.get(file) === state) {
				const revision = state.revision,
					mtime = file.stat.mtime,
					size = file.stat.size;
				try {
					const content = explicit ? await this.app.vault.read(file) : await this.app.vault.cachedRead(file);
					if (this.disposed || this.states.get(file) !== state) return;
					if (revision !== state.revision || mtime !== file.stat.mtime || size !== file.stat.size) {
						if (!this.fileMounts.has(file) || state.busy || (state.uncertain && !explicit)) return;
						continue;
					}
					this.publish(file, state, content);
					if (explicit) state.uncertain = false;
				} catch {
					state.error = 'read-failed';
				}
				return;
			}
		};
		const reading = read();
		state.reading = reading;
		try {
			await reading;
		} finally {
			if (state.reading === reading) delete state.reading;
			if (!this.disposed && this.states.get(file) === state) this.emit(file);
			this.prune();
		}
	}
	mount(owner: Component, el: HTMLElement, file: TFile, visibility?: (visible: boolean) => void): void {
		const mount: Mount = { file, ctime: file.stat.ctime, paint: () => {} };
		const initial = this.state(file);
		if (initial.mtime !== file.stat.mtime || initial.size !== file.stat.size) initial.loaded = false;
		el.classList.add('jira-kanban-timekeep');
		el.dataset.timekeep = '';
		const feedback = document.createElement('span');
		feedback.className = 'jira-kanban-timekeep-status';
		feedback.setAttribute('role', 'status');
		const statusLine = document.createElement('div');
		statusLine.className = 'jira-kanban-timekeep-feedback';
		statusLine.append(feedback);
		const rows = document.createElement('div');
		rows.className = 'jira-kanban-timekeep-rows';
		const refresh = new ButtonComponent(statusLine).setIcon('refresh-cw');
		refresh.buttonEl.classList.add('clickable-icon', 'jira-kanban-timekeep-refresh');
		refresh.buttonEl.dataset.action = 'timekeep-refresh';
		refresh.buttonEl.setAttribute('aria-label', t('v2.timekeep.refresh'));
		refresh.buttonEl.title = t('v2.timekeep.refresh');
		owner.registerDomEvent(refresh.buttonEl, 'click', () => {
			void this.refresh(file, true);
		});
		el.append(statusLine, rows);
		let renderedBlocks: TimerBlock[] | null = null;
		let paints: Array<() => void> = [];
		let rowsOwner: Component | null = null;
		mount.paint = () => {
			if (this.disposed) return;
			const state = this.state(file),
				valid = this.valid(mount),
				supported = this.available();
			const reason = !valid
				? 'file-changed'
				: state.uncertain
					? 'uncertain'
					: state.error === 'loading'
						? null
						: (state.error ?? (!supported ? 'unavailable' : null));
			el.hidden =
				(state.error === 'loading' && !state.blocks.length) ||
				(state.loaded && !state.blocks.length && !state.error && !state.uncertain);
			visibility?.(!el.hidden);
			el.dataset.timekeepState = reason ?? (state.running ? 'running' : 'stopped');
			feedback.hidden = !reason;
			statusLine.hidden = !reason;
			feedback.textContent = reason ? t(`v2.timekeep.${reason}`) : '';
			refresh.buttonEl.hidden = !reason || reason === 'unavailable' || reason === 'file-changed';
			refresh.setDisabled(state.busy || !!state.reading);
			if (renderedBlocks !== state.blocks) {
				if (rowsOwner) owner.removeChild(rowsOwner);
				rowsOwner = owner.addChild(new Component());
				renderedBlocks = state.blocks;
				rows.replaceChildren();
				const rowBlocks = state.blocks;
				paints = state.blocks.map((block, index) => {
					const row = document.createElement('div');
					row.className = 'jira-kanban-timekeep-row';
					row.dataset.timekeepIndex = String(index);
					row.setAttribute('aria-label', t('v2.timekeep.tracker-number', { number: index + 1 }));
					const total = document.createElement('span'),
						current = document.createElement('span');
					total.className = 'jira-kanban-timekeep-total';
					total.setAttribute('role', block.data ? 'timer' : 'status');
					current.className = 'jira-kanban-timekeep-current';
					row.append(total, current);
					const action = new ButtonComponent(row);
					action.buttonEl.dataset.action = 'timekeep-toggle';
					action.buttonEl.classList.add('clickable-icon', 'jira-kanban-timekeep-toggle');
					const expected = block.raw,
						count = state.blocks.length;
					let wasRunning = false,
						icon = '';
					rowsOwner!.registerDomEvent(action.buttonEl, 'click', () => {
						if (
							state.blocks !== rowBlocks ||
							action.buttonEl.disabled ||
							!this.valid(mount) ||
							!this.available()
						)
							return;
						void this.activate(mount, { index, expected, count, wasRunning });
					});
					const excluded = block.warnings?.length ?? 0;
					if (excluded) {
						const message = t('v2.timekeep.history-warning', { count: excluded });
						const warning = new ButtonComponent(row).setIcon('triangle-alert');
						warning.buttonEl.classList.add('clickable-icon', 'jira-kanban-timekeep-warning');
						warning.buttonEl.dataset.action = 'timekeep-warning';
						warning.buttonEl.append(document.createTextNode(String(excluded)));
						const tooltip = { placement: 'top' as const, classes: ['jira-timekeep-history-tooltip'] };
						setTooltip(warning.buttonEl, message, tooltip);
						for (const event of ['focus', 'click'] as const)
							rowsOwner!.registerDomEvent(warning.buttonEl, event, () =>
								displayTooltip(warning.buttonEl, message, tooltip),
							);
					}
					rows.append(row);
					return () => {
						const snapshot = block.data ? timerState(block.data) : null;
						wasRunning = snapshot?.running ?? false;
						row.dataset.timekeepState = block.data ? (wasRunning ? 'running' : 'stopped') : 'malformed';
						total.textContent = snapshot
							? timerDuration(snapshot.milliseconds)
							: t('v2.timekeep.malformed');
						current.hidden = snapshot?.currentMilliseconds === null || !snapshot;
						current.textContent =
							snapshot?.currentMilliseconds != null
								? `(${timerDuration(snapshot.currentMilliseconds)})`
								: '';
						const label = t(wasRunning ? 'v2.timekeep.stop' : 'v2.timekeep.start');
						action.buttonEl.setAttribute(
							'aria-label',
							count === 1
								? label
								: `${label} · ${t('v2.timekeep.tracker-number', { number: index + 1 })}`,
						);
						action.buttonEl.title = action.buttonEl.getAttribute('aria-label')!;
						const nextIcon = wasRunning ? 'square' : 'play';
						if (icon !== nextIcon) {
							action.setIcon(nextIcon);
							icon = nextIcon;
						}
						action.setDisabled(
							!this.valid(mount) ||
								!this.available() ||
								state.busy ||
								state.uncertain ||
								!state.loaded ||
								!!state.error ||
								!block.data,
						);
					};
				});
			}
			for (const paint of paints) paint();
		};
		this.mounts.add(mount);
		const siblings = this.fileMounts.get(file) ?? new Set<Mount>();
		siblings.add(mount);
		this.fileMounts.set(file, siblings);
		owner.register(() => {
			this.mounts.delete(mount);
			siblings.delete(mount);
			if (!siblings.size) this.fileMounts.delete(file);
			this.updateClock();
			this.prune();
		});
		mount.paint();
		if (!initial.loaded) void this.refresh(file);
		this.updateClock();
	}
	private async activate(
		mount: Mount,
		request: { index: number; expected: string; count: number; wasRunning: boolean },
	): Promise<void> {
		const { file } = mount,
			state = this.state(file);
		if (state.busy || state.uncertain) return;
		state.busy = true;
		this.emit(file);
		try {
			const saved = await this.app.vault.process(file, (content) => {
				if (!this.valid(mount) || !this.available() || timerBlocks(content).length !== request.count)
					throw new Error('timekeep-conflict');
				return toggleTimer(content, request.index, request.expected, request.wasRunning, file.basename);
			});
			this.publish(file, state, saved);
		} catch {
			state.uncertain = true;
			new Notice(t('v2.timekeep.uncertain'));
		} finally {
			state.busy = false;
			if (!this.disposed) this.emit(file);
			this.prune();
		}
	}
}
