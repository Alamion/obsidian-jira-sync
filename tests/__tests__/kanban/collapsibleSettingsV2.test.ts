import { describe, expect, it, vi } from 'vitest';
import { Component } from '../../__mocks__/obsidian';
import { CollapsibleSection } from '../../../src/settings/CollapsibleSection';
import type JiraPlugin from '../../../src/main';

describe('shared plugin collapsible sections in a detached settings draft', () => {
	it('shows one readable shared section description without rendering a collapsed lazy body', () => {
		const parent = document.createElement('div'),
			render = vi.fn();
		const section = new CollapsibleSection(
			null,
			parent,
			{ render },
			'Folder refresh',
			false,
			undefined,
			undefined,
			true,
		);
		section.setDescription('Refresh existing notes safely.');
		const description = parent.querySelector('.jira-settings-section-description')!;
		expect(description.textContent).toBe('Refresh existing notes safely.');
		expect(description.closest('.setting-item-description')).toBeNull();
		expect(section.getHeader().getAttribute('aria-describedby')).toBe(description.id);
		expect(render).not.toHaveBeenCalled();
		section.setDescription('Updated description');
		expect(parent.querySelectorAll('.jira-settings-section-description')).toHaveLength(1);
		expect(description.textContent).toBe('Updated description');
	});
	it('retains the existing eager render and persisted open-state contract for plugin settings', async () => {
		const plugin = {
			settings: { collapsedSections: { general: false } },
			saveSettings: vi.fn(async () => undefined),
		} as unknown as JiraPlugin;
		const parent = document.createElement('div'),
			render = vi.fn();
		new CollapsibleSection(plugin, parent, { render }, 'General', false, 'general');
		expect(render).toHaveBeenCalledTimes(1);
		parent.querySelector<HTMLElement>('.jira-collapsible-header')!.click();
		expect(plugin.settings.collapsedSections.general).toBe(true);
		expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
	});
	it('reuses the existing classes, lazily renders once, supports keyboard and owns listeners', () => {
		const owner = new Component();
		owner.load();
		const parent = document.createElement('div'),
			render = vi.fn();
		const section = new CollapsibleSection(null, parent, { render }, 'Card layout', false, undefined, owner, true);
		const header = parent.querySelector<HTMLElement>('.jira-collapsible-header')!;
		expect(render).not.toHaveBeenCalled();
		expect(section.getContainer().classList.contains('collapsed')).toBe(true);
		header.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(render).toHaveBeenCalledTimes(1);
		expect(header.getAttribute('aria-expanded')).toBe('true');
		header.click();
		header.click();
		expect(render).toHaveBeenCalledTimes(1);
		owner.unload();
		expect(parent.children).toHaveLength(0);
		header.click();
		expect(render).toHaveBeenCalledTimes(1);
	});
});
