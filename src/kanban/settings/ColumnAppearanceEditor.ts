import { Component, Setting, setIcon } from 'obsidian';
import type { ColumnPresentationV2 } from '../../interfaces/kanban';
import { contrastRatio } from '../config/columnPresentation';
import { useTranslations } from '../../localization/translator';
import { addWidthControl } from './widthControl';

const t = useTranslations('kanban').t;
type Appearance = ColumnPresentationV2 & { width: number; color: string };
export interface ColumnAppearanceEditorOptions {
	label(): string;
	effective(): Appearance;
	overrides(): ColumnPresentationV2;
	set(value: ColumnPresentationV2): void;
	reset(key: keyof ColumnPresentationV2): void;
}
/** Reusable presentation-only controls; saving and global/view ownership stay with the caller. */
export class ColumnAppearanceEditor extends Component {
	readonly el = document.createElement('div');
	private controls: Component | null = null;
	constructor(private readonly options: ColumnAppearanceEditorOptions) {
		super();
		this.el.className = 'jira-kanban-column-appearance';
		this.register(() => this.el.remove());
		this.refresh();
	}
	refresh(): void {
		if (this.controls) this.removeChild(this.controls);
		const owner = this.addChild(new Component());
		this.controls = owner;
		let active = true;
		owner.register(() => {
			active = false;
		});
		this.el.replaceChildren();
		const caption = document.createElement('div');
		caption.className = 'setting-item-description';
		caption.textContent = t('v2.appearance.preview');
		const preview = document.createElement('div');
		preview.className = 'jira-kanban-column-preview';
		preview.setAttribute('aria-label', t('v2.appearance.preview'));
		const icon = document.createElement('span');
		icon.setAttribute('aria-hidden', 'true');
		setIcon(icon, 'chevron-down');
		const title = document.createElement('span');
		title.className = 'jira-kanban-column-preview-title';
		preview.append(icon, title);
		const message = document.createElement('div');
		message.className = 'jira-kanban-layout-message';
		message.setAttribute('role', 'status');
		this.el.append(caption, preview);
		const rows = new Map<keyof ColumnPresentationV2, Setting>(),
			resets = new Map<keyof ColumnPresentationV2, { setDisabled(disabled: boolean): unknown }>();
		const inherited = (key: keyof ColumnPresentationV2): boolean =>
			!Object.prototype.hasOwnProperty.call(this.options.overrides(), key);
		const cssHex = (color: string): string => {
			if (/^#[a-f\d]{6}$/i.test(color)) return color;
			const rgb = color.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);
			return rgb
				? '#' +
						rgb
							.slice(1)
							.map((value) => Number(value).toString(16).padStart(2, '0'))
							.join('')
				: '';
		};
		const update = (): void => {
			const value = this.options.effective();
			preview.style.width = `${value.width}px`;
			preview.style.borderTopColor = value.color;
			preview.style.backgroundColor = value.backgroundColor ?? 'var(--background-secondary)';
			preview.style.color = value.titleColor ?? 'var(--text-normal)';
			title.textContent = this.options.label();
			for (const [key, row] of rows) {
				row.setDesc(
					t(
						!inherited(key)
							? 'v2.appearance.custom'
							: key === 'width'
								? 'v2.appearance.inherited-width'
								: key === 'color'
									? 'v2.appearance.automatic'
									: 'v2.appearance.theme',
					),
				);
				resets.get(key)?.setDisabled(inherited(key));
			}
			const style = getComputedStyle(preview),
				ratio = contrastRatio(cssHex(style.color), cssHex(style.backgroundColor));
			message.textContent = ratio !== null && ratio < 4.5 ? t('v2.appearance.low-contrast') : '';
		};
		const addReset = (row: Setting, key: keyof ColumnPresentationV2): void => {
			row.addExtraButton((button) => {
				resets.set(key, button);
				button.setIcon('rotate-ccw').setTooltip(t('v2.appearance.reset'));
				button.extraSettingsEl.dataset.resetAppearance = key;
				button.extraSettingsEl.setAttribute(
					'aria-label',
					t('v2.appearance.reset-field', { field: t(`v2.appearance.${key}`) }),
				);
				button.onClick(() => {
					if (active) {
						this.options.reset(key);
						this.refresh();
					}
				});
			});
		};
		const width = new Setting(this.el).setName(t('v2.appearance.width'));
		width.settingEl.dataset.appearance = 'width';
		rows.set('width', width);
		const widthInput = addWidthControl(
			width,
			this.options.effective().width,
			t('v2.appearance.width'),
			(value) => {
				if (active) {
					this.options.set({ width: value });
					update();
				}
			},
			(invalid) => {
				if (active) message.textContent = invalid ? t('v2.appearance.invalid-width') : '';
			},
		);
		widthInput.dataset.columnWidth = '';
		addReset(width, 'width');
		for (const key of ['color', 'backgroundColor', 'titleColor'] as const) {
			const row = new Setting(this.el).setName(t(`v2.appearance.${key}`));
			row.settingEl.dataset.appearance = key;
			rows.set(key, row);
			row.addColorPicker((picker) => {
				const current = this.options.effective();
				const theme = getComputedStyle(document.body)
					.getPropertyValue(key === 'titleColor' ? '--text-normal' : '--background-secondary')
					.trim();
				picker.setValue(current[key] ?? (cssHex(theme) || (key === 'titleColor' ? '#222222' : '#ffffff')));
				const input = row.controlEl.querySelector<HTMLInputElement>('input[type="color"]');
				if (input) {
					input.dataset.columnColor = key;
					input.setAttribute('aria-label', t(`v2.appearance.${key}`));
				}
				picker.onChange((value) => {
					if (active && /^#[a-f\d]{6}$/i.test(value)) {
						this.options.set({ [key]: value });
						update();
					}
				});
			});
			addReset(row, key);
		}
		this.el.append(message);
		update();
		const frame = requestAnimationFrame(() => {
			if (active) update();
		});
		owner.register(() => cancelAnimationFrame(frame));
	}
}
