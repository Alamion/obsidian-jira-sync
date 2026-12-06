import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScheduleEditor } from '../../../src/automation/scheduleEditor';

vi.mock('../../../src/localization/translator', () => ({ useTranslations: () => ({ t: (key: string) => key }) }));
vi.mock('obsidian', async (original) => {
	const base = await original<typeof import('obsidian')>();
	class Text extends base.TextComponent {
		setValue(value: string) {
			this.inputEl.value = value;
			return this;
		}
		onChange(callback: (value: string) => void) {
			this.inputEl.addEventListener('input', () => callback(this.inputEl.value));
			return this;
		}
	}
	class Toggle {
		toggleEl = document.createElement('button');
		private value = false;
		constructor(container: HTMLElement) {
			container.append(this.toggleEl);
		}
		setValue(value: boolean) {
			this.value = value;
			return this;
		}
		onChange(callback: (value: boolean) => void) {
			this.toggleEl.addEventListener('click', () => {
				this.value = !this.value;
				callback(this.value);
			});
			return this;
		}
	}
	return {
		...base,
		ToggleComponent: Toggle,
		Setting: class extends base.Setting {
			addText(callback: (input: Text) => void) {
				const input = new Text();
				this.controlEl.append(input.inputEl);
				callback(input);
				return this;
			}
			addDropdown(callback: (input: InstanceType<typeof base.DropdownComponent>) => void) {
				callback(new base.DropdownComponent(this.controlEl));
				return this;
			}
			addButton(callback: (button: InstanceType<typeof base.ButtonComponent>) => void) {
				callback(new base.ButtonComponent(this.controlEl));
				return this;
			}
		},
	};
});
const editors: ScheduleEditor[] = [];
afterEach(() => {
	editors.splice(0).forEach((editor) => editor.unload());
	document.body.replaceChildren();
});
function setup(cron = '0 9 * * *') {
	const changed = vi.fn(),
		editor = new ScheduleEditor(cron, changed);
	editor.load();
	editors.push(editor);
	document.body.append(editor.el);
	const select = (selector: string, value: string) => {
		const input = editor.el.querySelector<HTMLSelectElement>(selector)!;
		input.value = value;
		input.dispatchEvent(new Event('change'));
	};
	const input = (selector: string, value: string) => {
		const control = editor.el.querySelector<HTMLInputElement>(selector)!;
		control.value = value;
		control.dispatchEvent(new Event('input'));
	};
	return { editor, changed, select, input };
}
describe('isolated simple/cron editor using the production calendar adapter', () => {
	it('shows simple controls by default and three vertical dates from the same cron on mode roundtrip', () => {
		const h = setup(),
			dates = [...h.editor.el.querySelectorAll('time')].map((time) => time.dateTime);
		expect(h.editor.el.querySelector('[data-schedule-unit]')).not.toBeNull();
		expect(h.editor.el.querySelectorAll('.jira-automation-preview ol > li')).toHaveLength(3);
		h.select('[data-schedule-mode]', 'cron');
		expect(h.editor.el.querySelector<HTMLInputElement>('[data-automation-cron]')!.value).toBe('0 9 * * *');
		h.select('[data-schedule-mode]', 'simple');
		expect([...h.editor.el.querySelectorAll('time')].map((time) => time.dateTime)).toEqual(dates);
		expect(h.editor.value).toBe('0 9 * * *');
	});

	it.each([
		['minutes', '*/15 * * * *'],
		['hours', '10 */2 * * *'],
		['days', '0 9 1-31/2 * *'],
		['months', '0 9 15 */2 *'],
	])('builds %s controls without another persisted schedule', (unit, expected) => {
		const h = setup();
		h.select('[data-schedule-unit]', unit);
		h.input('[data-schedule-field="step"]', unit === 'minutes' ? '15' : '2');
		if (unit === 'hours') h.input('[data-schedule-field="minute"]', '10');
		if (unit === 'months') h.input('[data-schedule-field="day"]', '15');
		expect(h.editor.value).toBe(expected);
		expect(h.editor.valid).toBe(true);
	});
	it('requires at least one weekday and does not offer multi-week intervals', () => {
		const h = setup();
		h.select('[data-schedule-unit]', 'weeks');
		expect(h.editor.el.querySelector('[data-schedule-weekday="1"]')!.getAttribute('aria-label')).toContain(
			'weekday-1',
		);
		h.editor.el.querySelector<HTMLButtonElement>('[data-schedule-weekday="1"]')!.click();
		expect(h.editor.valid).toBe(false);
		h.editor.el.querySelector<HTMLButtonElement>('[data-schedule-weekday="3"]')!.click();
		expect(h.editor.value).toBe('0 9 * * 3');
		expect(h.editor.valid).toBe(true);
		expect(h.editor.el.querySelector('[data-schedule-field="step"]')).toBeNull();
	});
	it('preserves invalid cron and refuses switching away instead of silently replacing it', () => {
		const h = setup();
		h.select('[data-schedule-mode]', 'cron');
		h.input('[data-automation-cron]', '0 9 31 FEB *');
		h.select('[data-schedule-mode]', 'simple');
		expect(h.editor.valid).toBe(false);
		expect(h.editor.value).toBe('0 9 31 FEB *');
		expect(h.editor.el.querySelector<HTMLSelectElement>('[data-schedule-mode]')!.value).toBe('cron');
	});
	it('preserves complex cron until explicit replacement, including cancellation', () => {
		const original = '0 9 15 * MON',
			h = setup(original);
		h.select('[data-schedule-mode]', 'simple');
		expect(h.editor.value).toBe(original);
		h.editor.el.querySelector<HTMLButtonElement>('[data-action="schedule-keep-cron"]')!.click();
		expect(h.editor.value).toBe(original);
		h.select('[data-schedule-mode]', 'simple');
		h.editor.el.querySelector<HTMLButtonElement>('[data-action="schedule-replace"]')!.click();
		expect(h.editor.value).toBe('0 9 * * *');
	});
	it('marks invalid simple input without falling back to a runnable valid draft', () => {
		const h = setup('*/15 * * * *');
		h.input('[data-schedule-field="step"]', '0');
		expect(h.editor.valid).toBe(false);
		expect(h.editor.el.querySelector('[aria-invalid="true"]')).not.toBeNull();
		expect((h.editor.el.querySelector('.jira-automation-preview') as HTMLElement).hidden).toBe(true);
	});
});
