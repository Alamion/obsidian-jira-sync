import { App, Setting } from 'obsidian';
import { afterEach, expect, it, vi } from 'vitest';
import { TimekeepSettingsComponent } from '../../../src/settings/components/TimekeepSettingsComponent';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';
import type JiraPlugin from '../../../src/main';

vi.mock('../../../src/commands', () => ({ processWorkLogBatch: vi.fn() }));
afterEach(() => vi.restoreAllMocks());
it('persists every statistics control through its existing callback and survives reload', async () => {
	Object.assign(HTMLElement.prototype, {
		createDiv(this: HTMLElement, cls: string) {
			const el = document.createElement('div');
			el.className = cls;
			this.append(el);
			return el;
		},
	});
	let disk = structuredClone(DEFAULT_SETTINGS);
	const plugin = {
		settings: structuredClone(DEFAULT_SETTINGS),
		saveSettings: vi.fn(async () => {
			disk = structuredClone(plugin.settings);
		}),
	} as unknown as JiraPlugin;
	const callbacks: Array<(value: never) => Promise<void>> = [];
	const control = () => {
		const c = {
			addOption: () => c,
			setValue: () => c,
			setPlaceholder: () => c,
			setLimits: () => c,
			setDynamicTooltip: () => c,
			setDisabled: () => c,
			setButtonText: () => c,
			onClick: () => c,
			setClass: () => c,
			onChange: (cb: (value: never) => Promise<void>) => {
				callbacks.push(cb);
				return c;
			},
		};
		return c;
	};
	Object.assign(Setting.prototype, {
		addSlider() {
			return this;
		},
	});
	for (const method of ['addDropdown', 'addText', 'addSlider', 'addButton'] as const)
		vi.spyOn(Setting.prototype, method as 'addText').mockImplementation(function (cb) {
			cb(control() as never);
			return this;
		});
	Object.assign(Setting.prototype, {
		setClass(this: Setting) {
			return this;
		},
	});
	const save = vi.fn(async () => {
		await plugin.saveSettings();
	});
	const component = new TimekeepSettingsComponent({ app: new App(), plugin, onSettingsChange: save });
	const internal = component as unknown as {
		renderSettings(el: HTMLElement): void;
		refreshData(): Promise<void>;
		toggleCustomDateInputs(): void;
		populateTimeRangeOptions(): void;
	};
	vi.spyOn(internal, 'refreshData').mockResolvedValue();
	vi.spyOn(internal, 'toggleCustomDateInputs').mockImplementation(() => {});
	vi.spyOn(internal, 'populateTimeRangeOptions').mockImplementation(() => {});
	internal.renderSettings(document.createElement('div'));
	for (const [i, value] of ['block_path', 'custom', 7, '2020-01-01', '2020-01-31'].entries())
		await callbacks[i](value as never);
	expect(save).toHaveBeenCalledTimes(5);
	plugin.settings = structuredClone(disk);
	expect(plugin.settings.timekeep).toMatchObject({
		sendComments: 'block_path',
		statisticsTimeType: 'custom',
		maxItemsToShow: 7,
		customDateRange: { start: '2020-01-01', end: '2020-01-31' },
	});
});
