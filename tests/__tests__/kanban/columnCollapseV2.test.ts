import { describe, expect, it } from 'vitest';
import { paintColumnCollapse } from '../../../src/kanban/columnCollapse';

describe('immediate narrow column presentation', () => {
	it('keeps one unbroken vertical title, hides the flex body explicitly and restores expansion', () => {
		const elements = {
			column: document.createElement('section'),
			header: document.createElement('header'),
			title: document.createElement('span'),
			toggle: document.createElement('button'),
			body: document.createElement('div'),
		};
		elements.title.textContent = 'В работе / In progress';
		elements.body.style.display = 'flex';
		paintColumnCollapse(elements, true, 300, 'Expand');
		expect(elements.column.style.width).toBe('64px');
		expect(elements.title.style.whiteSpace).toBe('nowrap');
		expect(elements.title.style.flex).toBe('0 1 auto');
		expect(elements.body.style.display).toBe('none');
		expect(elements.toggle.getAttribute('aria-expanded')).toBe('false');
		paintColumnCollapse(elements, false, 300, 'Collapse');
		expect(elements.column.style.width).toBe('300px');
		expect(elements.title.style.writingMode).toBe('');
		expect(elements.body.style.display).toBe('flex');
		expect(elements.title.textContent).toBe('В работе / In progress');
	});
});
