import { App, Setting } from 'obsidian';
import { beforeEach, describe, expect, it } from 'vitest';
import { IssueWorkLogModal } from '../../../src/modals/IssueWorkLogModal';
import { useTranslations } from '../../../src/localization/translator';

describe('manual worklog entered date', () => {
	beforeEach(() => {
		localStorage.setItem('language', 'en');
		Object.assign(HTMLElement.prototype, {
			addClass(this: HTMLElement, name: string) {
				this.classList.add(name);
			},
			removeClass(this: HTMLElement, name: string) {
				this.classList.remove(name);
			},
		});
		Object.assign(Setting.prototype, {
			setClass(this: Setting, name: string) {
				this.settingEl.classList.add(name);
				return this;
			},
		});
	});
	function form(value: string) {
		const modal = new IssueWorkLogModal(new App(), () => {});
		const state = modal as unknown as {
			timeSpent: string;
			displayDate: string;
			startDate: string;
			timeSpentSetting: Setting;
			dateSetting: Setting;
			validateInputs(): boolean;
		};
		state.timeSpent = '1h';
		state.displayDate = value;
		state.timeSpentSetting = new Setting(document.createElement('div'));
		state.dateSetting = new Setting(document.createElement('div'));
		return state;
	}
	it('converts the entered local date, not modal-open time, to API UTC', () => {
		const month = (useTranslations('modals.worklog').t('months') as unknown as string[])[0];
		const state = form(`02/${month}/20 09:30 AM`);
		expect(state.validateInputs()).toBe(true);
		expect(state.startDate).toBe(new Date(2020, 0, 2, 9, 30).toISOString().split('.')[0] + '.000+0000');
	});
	it.each(['en', 'ru'])('validates actual locale calendar dates and AM/PM boundaries (%s)', (locale) => {
		localStorage.setItem('language', locale);
		const months = useTranslations('modals.worklog').t('months') as unknown as string[];
		const leap = form(`29/${months[1]}/20 12:00 AM`);
		expect(leap.validateInputs()).toBe(true);
		expect(leap.startDate).toBe(new Date(2020, 1, 29, 0, 0).toISOString().split('.')[0] + '.000+0000');
		const noon = form(`29/${months[1]}/20 12:00 PM`);
		expect(noon.validateInputs()).toBe(true);
		expect(noon.startDate).toBe(new Date(2020, 1, 29, 12, 0).toISOString().split('.')[0] + '.000+0000');
		expect(form(`29/${months[1]}/21 12:00 AM`).validateInputs()).toBe(false);
		expect(form(`31/${months[1]}/20 09:00 AM`).validateInputs()).toBe(false);
	});
	it.each([
		'31/Feb/20 09:00 AM',
		'02/Jan/20 00:30 AM',
		'02/Jan/20 13:30 PM',
		'02/Jan/20 09:60 AM',
		'02/Jan/20 09:30 WHAT',
	])('rejects malformed or rolled calendar dates: %s', (value) => {
		expect(form(value).validateInputs()).toBe(false);
	});
});
