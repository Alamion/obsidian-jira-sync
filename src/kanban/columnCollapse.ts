import { setIcon } from 'obsidian';

export function paintColumnCollapse(
	elements: {
		column: HTMLElement;
		header: HTMLElement;
		title: HTMLElement;
		toggle: HTMLButtonElement;
		body: HTMLElement;
	},
	collapsed: boolean,
	width: number,
	label: string,
): void {
	const { column, header, title, toggle, body } = elements;
	column.style.width = `${collapsed ? 64 : width}px`;
	column.style.flexBasis = `${collapsed ? 64 : width}px`;
	column.classList.toggle('is-collapsed', collapsed);
	header.style.flexDirection = collapsed ? 'column' : '';
	header.style.flex = collapsed ? '1' : '';
	header.style.minHeight = collapsed ? '0' : '';
	title.style.writingMode = collapsed ? 'vertical-rl' : '';
	title.style.textOrientation = collapsed ? 'mixed' : '';
	title.style.whiteSpace = collapsed ? 'nowrap' : '';
	title.style.flex = collapsed ? '0 1 auto' : '';
	title.style.maxHeight = collapsed ? 'calc(100% - 100px)' : '';
	title.style.overflow = collapsed ? 'hidden' : '';
	title.style.textOverflow = collapsed ? 'ellipsis' : '';
	toggle.replaceChildren();
	setIcon(toggle, collapsed ? 'chevron-right' : 'chevron-down');
	toggle.setAttribute('aria-expanded', String(!collapsed));
	toggle.setAttribute('aria-label', label);
	body.hidden = collapsed;
	body.style.display = collapsed ? 'none' : 'flex';
}
