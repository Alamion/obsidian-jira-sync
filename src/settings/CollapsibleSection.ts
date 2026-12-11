import { Component, setIcon } from 'obsidian';
import JiraPlugin from '../main';
import { SettingsComponent } from '../interfaces/settingsTypes';
import { debugLog } from '../tools/debugLogging';
import { CollapsedSections } from './default';
let descriptionSequence = 0;

export class CollapsibleSection {
	private containerEl: HTMLDivElement;
	private contentEl: HTMLElement;
	private child: SettingsComponent;
	private isOpen = false;
	private headerText: string;
	private saveStateKey?: string;
	private plugin: JiraPlugin | null;
	private headerEl: HTMLElement;
	private rendered = false;
	private titleEl: HTMLElement;
	private descriptionEl?: HTMLParagraphElement;

	constructor(
		plugin: JiraPlugin | null,
		parentEl: HTMLElement,
		child: SettingsComponent,
		headerText: string,
		isOpenByDefault = false,
		saveStateKey?: string,
		owner?: Component,
		lazy = false,
	) {
		this.plugin = plugin;
		this.child = child;
		this.headerText = headerText;
		this.isOpen = isOpenByDefault;
		this.saveStateKey = saveStateKey;

		// Create the container div for the entire collapsible section
		this.containerEl = document.createElement('div');
		this.containerEl.className = 'jira-collapsible-section';
		parentEl.append(this.containerEl);

		// Create the header element
		const headerEl = document.createElement('div');
		this.headerEl = headerEl;
		headerEl.classList.add('jira-collapsible-header');
		this.titleEl = document.createElement('span');
		this.titleEl.className = 'jira-collapsible-title';
		this.titleEl.textContent = headerText;
		headerEl.append(this.titleEl);
		this.containerEl.append(headerEl);
		headerEl.tabIndex = 0;
		headerEl.setAttribute('role', 'button');
		headerEl.setAttribute('aria-expanded', String(this.isOpen));
		const click = (): void => {
			void this.toggle();
		};
		const keydown = (event: KeyboardEvent): void => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				click();
			}
		};
		if (owner) {
			owner.registerDomEvent(headerEl, 'click', click);
			owner.registerDomEvent(headerEl, 'keydown', keydown);
			owner.register(() => this.containerEl.remove());
		} else {
			headerEl.addEventListener('click', click);
			headerEl.addEventListener('keydown', keydown);
		}

		const chevron = document.createElement('span');
		chevron.className = 'jira-collapse-icon';
		chevron.setAttribute('aria-hidden', 'true');
		headerEl.append(chevron);
		setIcon(chevron, 'chevron-down');

		// Content wrapper
		this.contentEl = document.createElement('div');
		this.contentEl.className = 'jira-collapsible-content';
		this.contentEl.classList.toggle('is-hidden', !this.isOpen);
		this.containerEl.append(this.contentEl);

		if (!lazy || this.isOpen) this.renderChild();

		if (!this.isOpen) {
			this.containerEl.classList.add('collapsed');
		}

		debugLog('Rendered', this.saveStateKey || this.headerText, 'as', this.isOpen);
	}

	public getContentContainer(): HTMLElement {
		return this.contentEl;
	}
	public getContainer(): HTMLElement {
		return this.containerEl;
	}
	public setTitle(title: string): void {
		this.headerText = title;
		this.titleEl.textContent = title;
	}
	public setDescription(text: string): this {
		if (!this.descriptionEl) {
			this.descriptionEl = document.createElement('p');
			this.descriptionEl.className = 'jira-settings-section-description';
			this.descriptionEl.id = `jira-settings-description-${++descriptionSequence}`;
			this.headerEl.after(this.descriptionEl);
			this.headerEl.setAttribute('aria-describedby', this.descriptionEl.id);
		}
		this.descriptionEl.textContent = text;
		this.descriptionEl.hidden = !text;
		return this;
	}
	public getHeader(): HTMLElement {
		return this.headerEl;
	}
	private renderChild(): void {
		if (this.rendered) return;
		this.child.render(this.contentEl);
		this.rendered = true;
	}

	private async toggle() {
		this.isOpen = !this.isOpen;
		debugLog('Toggled', this.saveStateKey || this.headerText, 'to', this.isOpen);

		// Rebuild or update the toggle button if needed
		// Or store a reference to the button and just update its properties

		if (this.isOpen) {
			this.renderChild();
			this.contentEl.classList.remove('is-hidden');
			this.containerEl.classList.remove('collapsed');
		} else {
			this.contentEl.classList.add('is-hidden');
			this.containerEl.classList.add('collapsed');
		}
		this.headerEl.setAttribute('aria-expanded', String(this.isOpen));

		if (this.saveStateKey && this.plugin) {
			this.plugin.settings.collapsedSections[this.saveStateKey as keyof CollapsedSections] = this.isOpen;
			await this.plugin.saveSettings();
		}
	}
}
