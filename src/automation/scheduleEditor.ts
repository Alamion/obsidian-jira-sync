import { Component, Setting, ToggleComponent } from 'obsidian';
import {
	buildSimpleSchedule,
	projectSimpleSchedule,
	nextSlots,
	parseSchedule,
	type SimpleSchedule,
} from './cronSchedule';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;
const pad = (value: number): string => String(value).padStart(2, '0');
const timeText = (hour: number, minute: number): string => `${pad(hour)}:${pad(minute)}`;

export function scheduleSummary(cron: string): string {
	const simple = projectSimpleSchedule(cron);
	if (!simple) return t('automation.schedule.complex');
	const one = simple.unit !== 'weeks' && simple.step === 1;
	return t(`automation.schedule.summary-${one ? 'one-' : ''}${simple.unit}`, {
		step: 'step' in simple ? simple.step : 1,
		time: 'hour' in simple ? timeText(simple.hour, simple.minute) : '',
		minute: 'minute' in simple ? pad(simple.minute) : '',
		day: 'day' in simple ? simple.day : '',
		days:
			simple.unit === 'weeks' ? simple.days.map((day) => t(`automation.schedule.weekday-${day}`)).join(', ') : '',
	});
}

/** Shared vertical preview for saved rules and isolated draft editors. */
export class SchedulePreview {
	readonly el = document.createElement('div');
	private signature = '';
	constructor() {
		this.el.className = 'jira-automation-preview';
	}
	update(cron: string, now = Date.now(), timezone = Intl.DateTimeFormat().resolvedOptions().timeZone): boolean {
		try {
			const schedule = parseSchedule(cron, timezone, now);
			const slots = nextSlots(schedule, now);
			const signature = JSON.stringify([cron, timezone, slots]);
			if (signature !== this.signature) {
				this.signature = signature;
				this.el.replaceChildren();
				const heading = document.createElement('p');
				heading.textContent = t('automation.schedule.next-three', { zone: timezone });
				const list = document.createElement('ol');
				for (const slot of slots) {
					const item = document.createElement('li'),
						time = document.createElement('time');
					time.dateTime = new Date(slot.atUtc).toISOString();
					time.textContent = new Date(slot.atUtc).toLocaleString();
					item.append(time);
					list.append(item);
				}
				this.el.append(heading, list);
				if (schedule.dayOr) {
					const note = document.createElement('p');
					note.textContent = t('automation.day-or');
					this.el.append(note);
				}
			}
			this.el.hidden = false;
			return true;
		} catch {
			this.el.hidden = true;
			return false;
		}
	}
}

export class ScheduleEditor extends Component {
	readonly el = document.createElement('div');
	private cron: string;
	private mode: 'simple' | 'cron';
	private replacement = false;
	private simple: {
		unit: SimpleSchedule['unit'];
		step: number;
		hour: number;
		minute: number;
		day: number;
		days: number[];
	};
	private readonly preview = new SchedulePreview();
	private error: HTMLElement | null = null;
	private inputsValid = true;
	valid = true;
	get value(): string {
		return this.cron;
	}
	constructor(
		value: string,
		private readonly changed: () => void = () => {},
	) {
		super();
		this.cron = value;
		const projected = projectSimpleSchedule(value);
		this.mode = projected ? 'simple' : 'cron';
		this.simple = { unit: 'days', step: 1, hour: 9, minute: 0, day: 1, days: [1], ...projected };
		this.el.className = 'jira-automation-schedule-editor';
	}
	onload(): void {
		this.render();
		this.registerInterval(window.setInterval(() => this.validate(), 1000));
	}
	private validate(): void {
		this.valid = this.inputsValid && this.preview.update(this.cron);
		if (!this.inputsValid) this.preview.el.hidden = true;
		if (this.error)
			this.error.textContent = this.valid
				? ''
				: t(this.mode === 'simple' ? 'automation.schedule.invalid-simple' : 'automation.invalid-cron');
		this.changed();
	}
	private updateSimple(): void {
		try {
			this.cron = buildSimpleSchedule(this.simple as SimpleSchedule);
			this.inputsValid = true;
		} catch {
			this.inputsValid = false;
		}
		this.validate();
	}
	private number(
		container: HTMLElement,
		key: 'step' | 'minute' | 'day',
		min: number,
		max: number,
		label: string,
	): void {
		new Setting(container).setName(label).addText((input) => {
			input.inputEl.type = 'number';
			input.inputEl.min = String(min);
			input.inputEl.max = String(max);
			input.inputEl.step = '1';
			input.inputEl.dataset.scheduleField = key;
			input.inputEl.setAttribute('aria-label', label);
			input.setValue(String(this.simple[key])).onChange((value) => {
				this.simple[key] = value.trim() === '' ? NaN : Number(value);
				input.inputEl.setAttribute(
					'aria-invalid',
					String(!Number.isInteger(this.simple[key]) || this.simple[key] < min || this.simple[key] > max),
				);
				this.updateSimple();
			});
		});
	}
	private render(): void {
		this.el.replaceChildren();
		new Setting(this.el).setName(t('automation.schedule.editor-mode')).addDropdown((dropdown) => {
			dropdown
				.addOption('simple', t('automation.schedule.simple'))
				.addOption('cron', t('automation.schedule.advanced'));
			dropdown.setValue(this.mode);
			dropdown.selectEl.dataset.scheduleMode = '';
			dropdown.selectEl.setAttribute('aria-label', t('automation.schedule.editor-mode'));
			dropdown.onChange((value) => {
				if (!this.valid) {
					dropdown.setValue(this.mode);
					return;
				}
				if (value === 'simple') {
					const projected = projectSimpleSchedule(this.cron);
					if (!projected) {
						this.replacement = true;
						this.render();
						return;
					}
					Object.assign(this.simple, projected);
				}
				this.mode = value as 'simple' | 'cron';
				this.replacement = false;
				this.render();
			});
		});
		if (this.replacement) {
			new Setting(this.el)
				.setName(t('automation.schedule.replace-title'))
				.setDesc(t('automation.schedule.replace-help'))
				.addButton((button) => {
					button.setButtonText(t('automation.schedule.replace'));
					button.buttonEl.dataset.action = 'schedule-replace';
					button.onClick(() => {
						this.simple = { unit: 'days', step: 1, hour: 9, minute: 0, day: 1, days: [1] };
						this.mode = 'simple';
						this.replacement = false;
						this.updateSimple();
						this.render();
					});
				})
				.addButton((button) => {
					button.setButtonText(t('automation.schedule.keep-cron'));
					button.buttonEl.dataset.action = 'schedule-keep-cron';
					button.onClick(() => {
						this.replacement = false;
						this.render();
					});
				});
		}
		if (this.mode === 'cron') {
			new Setting(this.el)
				.setName(t('automation.cron'))
				.setDesc(t('automation.cron-help'))
				.addText((input) => {
					input.setValue(this.cron);
					input.inputEl.dataset.automationCron = '';
					input.inputEl.setAttribute('aria-label', t('automation.cron'));
					input.onChange((value) => {
						this.cron = value;
						this.inputsValid = true;
						this.validate();
						input.inputEl.setAttribute('aria-invalid', String(!this.valid));
					});
				});
		} else {
			new Setting(this.el).setName(t('automation.schedule.frequency')).addDropdown((dropdown) => {
				for (const unit of ['minutes', 'hours', 'days', 'weeks', 'months'])
					dropdown.addOption(unit, t(`automation.schedule.unit-${unit}`));
				dropdown.setValue(this.simple.unit);
				dropdown.selectEl.dataset.scheduleUnit = '';
				dropdown.selectEl.setAttribute('aria-label', t('automation.schedule.frequency'));
				dropdown.onChange((unit) => {
					this.simple.unit = unit as SimpleSchedule['unit'];
					this.simple.step = 1;
					this.updateSimple();
					this.render();
				});
			});
			if (this.simple.unit !== 'weeks')
				this.number(
					this.el,
					'step',
					1,
					{ minutes: 60, hours: 24, days: 31, months: 12 }[this.simple.unit],
					t('automation.schedule.every'),
				);
			if (this.simple.unit === 'hours') this.number(this.el, 'minute', 0, 59, t('automation.schedule.minute'));
			if (['days', 'weeks', 'months'].includes(this.simple.unit)) {
				if (this.simple.unit === 'months')
					this.number(this.el, 'day', 1, 31, t('automation.schedule.month-day'));
				if (this.simple.unit === 'weeks') {
					const row = new Setting(this.el).setName(t('automation.schedule.weekdays'));
					row.controlEl.classList.add('jira-automation-weekdays');
					for (const day of [1, 2, 3, 4, 5, 6, 0]) {
						const pair = document.createElement('span'),
							label = document.createElement('span');
						pair.className = 'jira-automation-weekday';
						label.textContent = t(`automation.schedule.weekday-${day}`);
						pair.append(label);
						row.controlEl.append(pair);
						const toggle = new ToggleComponent(pair).setValue(this.simple.days.includes(day));
						toggle.toggleEl.dataset.scheduleWeekday = String(day);
						toggle.toggleEl.setAttribute('aria-label', label.textContent);
						toggle.toggleEl.querySelector('input')?.setAttribute('aria-label', label.textContent);
						toggle.onChange((on) => {
							this.simple.days = on
								? [...new Set([...this.simple.days, day])].sort((a, b) => a - b)
								: this.simple.days.filter((value) => value !== day);
							this.updateSimple();
						});
					}
				}
				new Setting(this.el).setName(t('automation.schedule.time')).addText((input) => {
					input.inputEl.type = 'time';
					input.inputEl.dataset.scheduleTime = '';
					input.inputEl.setAttribute('aria-label', t('automation.schedule.time'));
					input.setValue(timeText(this.simple.hour, this.simple.minute)).onChange((value) => {
						[this.simple.hour, this.simple.minute] = /^\d\d:\d\d$/.test(value)
							? value.split(':').map(Number)
							: [NaN, NaN];
						this.updateSimple();
					});
				});
			}
			const note = document.createElement('p');
			note.className = 'jira-automation-calendar-help';
			note.textContent = t(`automation.schedule.calendar-${this.simple.unit}`);
			this.el.append(note);
		}
		this.error = document.createElement('p');
		this.error.className = 'jira-automation-error';
		this.error.setAttribute('role', 'alert');
		this.el.append(this.error, this.preview.el);
		this.validate();
	}
}
