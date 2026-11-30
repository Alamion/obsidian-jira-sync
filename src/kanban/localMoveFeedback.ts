import { setIcon } from 'obsidian';
import type { Component } from 'obsidian';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;

/** One visual owner for card and retained-outcome local uncertainty; no state or write authority. */
export function localMoveWarning(
	container: HTMLElement,
	owner: Component,
	options: { metadata: string; detail: string; action: string; refresh: () => void },
): HTMLElement {
	const region = document.createElement('div');
	region.className = 'jira-kanban-local-warning';
	const header = document.createElement('div');
	header.className = 'jira-kanban-local-warning-heading';
	const icon = document.createElement('span');
	icon.className = 'jira-kanban-local-warning-icon';
	icon.setAttribute('aria-hidden', 'true');
	setIcon(icon, 'triangle-alert');
	const title = document.createElement('strong');
	title.textContent = t('v2.local-moves.unconfirmed-title');
	header.append(icon, title);
	const metadata = document.createElement('code');
	metadata.className = 'jira-kanban-local-warning-meta';
	metadata.textContent = options.metadata;
	const detail = document.createElement('p');
	detail.className = 'jira-kanban-local-warning-detail';
	detail.textContent = options.detail;
	const refresh = document.createElement('button');
	refresh.className = 'jira-kanban-local-refresh';
	refresh.type = 'button';
	refresh.dataset.action = options.action;
	refresh.setAttribute('aria-label', t('v2.local-moves.refresh'));
	refresh.title = t('v2.local-moves.refresh');
	const refreshIcon = document.createElement('span');
	refreshIcon.setAttribute('aria-hidden', 'true');
	setIcon(refreshIcon, 'refresh-cw');
	const label = document.createElement('span');
	label.textContent = t('v2.local-moves.refresh-short');
	refresh.append(refreshIcon, label);
	owner.registerDomEvent(refresh, 'click', (event) => {
		event.stopPropagation();
		options.refresh();
	});
	region.append(header, metadata, detail, refresh);
	container.append(region);
	owner.register(() => region.remove());
	return region;
}
