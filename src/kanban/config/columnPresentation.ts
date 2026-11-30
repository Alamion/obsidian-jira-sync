import type { BoardConfigV2, ColumnPresentationV2, KanbanPresentationV2 } from '../../interfaces/kanban';
import { normalizeProperty } from '../boardConfig';
import { resolveColumnPresentation } from './resolveSettings';
import { inferStatusColor } from './statusColorPresets';

export function cssHex(color: string): string {
	if (/^#[a-f\d]{6}$/i.test(color)) return color;
	const rgb = color.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);
	return rgb
		? '#' +
				rgb
					.slice(1)
					.map((value) => Number(value).toString(16).padStart(2, '0'))
					.join('')
		: '';
}

/** Keep display defaults separate from saved per-property/column overrides. */
export function resolveConfiguredColumnPresentation(
	config: BoardConfigV2,
	effective: KanbanPresentationV2,
	property: string,
	id: string,
): ColumnPresentationV2 & { width: number; color: string } {
	const resolved = resolveColumnPresentation(config, effective, property, id);
	const column = config.columnsByProperty[normalizeProperty(property)].find((column) => column.id === id)!;
	return { ...resolved, color: resolved.color ?? inferStatusColor(column.label, column.representedValues) };
}
export function contrastRatio(foreground: string, background: string): number | null {
	if (![foreground, background].every((color) => /^#[a-f\d]{6}$/i.test(color))) return null;
	const luminance = (color: string): number => {
		const channels = [1, 3, 5]
			.map((index) => parseInt(color.slice(index, index + 2), 16) / 255)
			.map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
		return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
	};
	const a = luminance(foreground),
		b = luminance(background);
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
