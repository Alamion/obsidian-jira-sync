import { Component } from 'obsidian';
import type { CardSnapshot } from '../interfaces/kanban';
import { groupLabel } from './boardModel';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;

/** A file-keyed, owned shell. Its handlers only reference the latest primitive snapshot. */
export class KanbanCard extends Component {
	readonly el = document.createElement('article');
	private card: CardSnapshot;
	private signature = '';
	constructor(card: CardSnapshot, openNote: (path: string) => void) {
		super();
		this.card = card;
		this.el.className = 'jira-kanban-card';
		this.el.tabIndex = 0;
		this.registerDomEvent(this.el, 'click', (event) => {
			event.stopPropagation();
			if ((event.target as Element).closest('a,button,input,select,textarea')) return;
			openNote(this.card.filePath);
		});
		this.registerDomEvent(this.el, 'keydown', (event) => {
			if (event.target === this.el && (event.key === 'Enter' || event.key === ' ')) {
				event.preventDefault();
				event.stopPropagation();
				openNote(this.card.filePath);
			}
		});
		this.register(() => this.el.remove());
		this.update(card);
	}
	update(card: CardSnapshot): void {
		this.card = card;
		const signature = JSON.stringify([
			card.filePath,
			card.issueKey,
			card.summary,
			card.actualGroupValue,
			card.readOnlyReason,
		]);
		if (signature === this.signature) return;
		this.signature = signature;
		this.el.dataset.path = card.filePath;
		this.el.dataset.key = card.issueKey;
		this.el.replaceChildren();
		const key = document.createElement('span');
		key.className = 'jira-kanban-key';
		key.textContent = card.issueKey || t('missing-key');
		const summary = document.createElement('div');
		summary.className = 'jira-kanban-summary';
		summary.textContent = card.summary;
		summary.title = card.summary;
		const badge = document.createElement('span');
		badge.className = 'jira-kanban-value';
		badge.textContent = groupLabel(card.actualGroupValue) || t('no-value');
		const reason = document.createElement('div');
		reason.className = 'jira-kanban-readonly';
		reason.textContent = card.issueKey ? card.readOnlyReason || t('read-only') : t('missing-key');
		this.el.append(key, summary, badge, reason);
	}
}
