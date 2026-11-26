import type { Setting } from 'obsidian';

export function addWidthControl(
	row: Setting,
	value: number,
	label: string,
	change: (value: number) => void,
	invalid: (invalid: boolean) => void,
): HTMLInputElement {
	let input!: HTMLInputElement;
	row.addText((text) => {
		input = text.inputEl;
		input.type = 'number';
		input.min = '160';
		input.max = '640';
		input.step = '10';
		input.setAttribute('aria-label', label);
		text.setValue(String(value));
		text.onChange((raw) => {
			const value = Number(raw),
				bad = !raw.trim() || !Number.isFinite(value) || value < 160 || value > 640;
			if (bad) input.setAttribute('aria-invalid', 'true');
			else input.removeAttribute('aria-invalid');
			invalid(bad);
			if (!bad) change(value);
		});
	});
	return input;
}
