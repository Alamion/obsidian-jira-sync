import { describe, expect, it, vi } from 'vitest';
import { Notice } from 'obsidian';
import { App, BasesEntry, BasesQueryResult, StringValue } from '../../__mocks__/obsidian';
import {
	decodeBoardConfig,
	emptyBoardConfigV2,
	encodeBoardConfigV2,
	validateKanbanDefaultsV1,
} from '../../../src/kanban/config/boardCodec';
import { createBoardDraft } from '../../../src/kanban/config/boardDraft';
import { snapshotResultsV2 } from '../../../src/kanban/boardModel';
import { KanbanCard } from '../../../src/kanban/cardRenderer';
vi.mock('obsidian', async (original) => ({ ...(await original<typeof import('obsidian')>()), Notice: vi.fn() }));

function fixture() {
	const app = new App(),
		config = emptyBoardConfigV2();
	config.viewId = 'unbound';
	config.mode = 'jira';
	const entry = new BasesEntry(app.vault.seedFile('Note.md', '', 100), {
		key: new StringValue('UNBOUND-1'),
		summary: new StringValue('Note'),
		status: new StringValue('To Do'),
	});
	const snapshot = () =>
		snapshotResultsV2(new BasesQueryResult([entry], []), config, 'status', ['summary'], ['a']).cards.get(
			entry.file.path,
		)!;
	const bind = () =>
		config.jira.connectionBindings.push({
			path: entry.file.path,
			fileCtime: 100,
			issueKey: 'UNBOUND-1',
			connectionId: 'a',
		});
	return { app, config, entry, snapshot, bind };
}
describe('view-local unbound Jira indication', () => {
	it.each(['ordinary', 'stale', 'missing-account', 'ambiguous'] as const)(
		'warns for %s membership without changing capabilities',
		(kind) => {
			const h = fixture();
			if (kind !== 'ordinary') h.bind();
			if (kind === 'stale') h.config.jira.connectionBindings[0].fileCtime++;
			if (kind === 'missing-account') h.config.jira.connectionBindings[0].connectionId = 'missing';
			if (kind === 'ambiguous') h.bind();
			const before = h.snapshot();
			expect(before.unboundJiraWarning).toBe(true);
			h.config.showUnboundJiraIndicator = false;
			const after = h.snapshot();
			expect(after.unboundJiraWarning).toBe(false);
			expect(after.issueRef).toEqual(before.issueRef);
			expect(after.membership).toEqual(before.membership);
			expect(after.readOnlyReason).toBe(before.readOnlyReason);
		},
	);
	it('does not warn for local/keyless/resolved notes, and updates immediately after binding', () => {
		const h = fixture();
		expect(h.snapshot().unboundJiraWarning).toBe(true);
		h.bind();
		expect(h.snapshot().unboundJiraWarning).toBe(false);
		h.config.jira.connectionBindings = [];
		h.config.mode = 'local';
		expect(h.snapshot().unboundJiraWarning).toBe(false);
		h.config.mode = 'jira';
		h.entry.values.key = new StringValue('');
		expect(h.snapshot().unboundJiraWarning).toBe(false);
	});
	it('defaults to visible for an existing view and round-trips explicit false without global defaults', () => {
		const h = fixture();
		expect(h.config.showUnboundJiraIndicator ?? true).toBe(true);
		h.config.showUnboundJiraIndicator = false;
		const decoded = decodeBoardConfig(encodeBoardConfigV2(createBoardDraft(h.config)));
		expect(decoded.kind).toBe('v2');
		if (decoded.kind !== 'v2') throw Error('unreadable config');
		expect(decoded.config.showUnboundJiraIndicator).toBe(false);
		expect(decodeBoardConfig(JSON.stringify({ ...h.config, showUnboundJiraIndicator: 'false' })).kind).toBe(
			'opaque',
		);
		expect(() =>
			validateKanbanDefaultsV1({ schemaVersion: 1, presentation: {}, showUnboundJiraIndicator: false }),
		).toThrow();
	});
	it('renders a keyboard-focusable native warning independently of the note menu and cleans it up on refresh', () => {
		const h = fixture(),
			open = vi.fn();
		const context = { app: h.app, values: new Map(), noteFirst: true };
		const card = new KanbanCard(h.snapshot(), open, context);
		card.load();
		document.body.append(card.el);
		const warning = card.el.querySelector<HTMLButtonElement>('[data-action="unbound-jira-warning"]')!;
		expect(warning).not.toBeNull();
		expect(warning.tabIndex).toBe(0);
		expect(warning.getAttribute('aria-label')).toBeTruthy();
		warning.focus();
		expect(document.activeElement).toBe(warning);
		warning.click();
		expect(open).not.toHaveBeenCalled();
		expect(Notice).toHaveBeenLastCalledWith(warning.getAttribute('aria-label'));
		const calls = vi.mocked(Notice).mock.calls.length;
		warning.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(vi.mocked(Notice).mock.calls).toHaveLength(calls + 1);
		h.bind();
		card.update(h.snapshot(), context);
		expect(card.el.querySelector('[data-action="unbound-jira-warning"]')).toBeNull();
		card.unload();
	});
	it('keeps warning, diagnostics, note menu and integration controls independent in a nested card', () => {
		const h = fixture(),
			open = vi.fn(),
			menu = vi.fn(),
			inspect = vi.fn();
		h.bind();
		h.config.jira.connectionBindings[0].fileCtime++;
		const snapshot = h.snapshot();
		snapshot.displayedParentPath = 'Parent.md';
		const card = new KanbanCard(snapshot, open, {
			app: h.app,
			values: new Map(),
			noteFirst: true,
			openNoteMenu: menu,
			inspectDiagnostics: inspect,
			layout: {
				titleProperty: 'note.summary',
				blocks: [
					{ id: 'timer', kind: 'integration', provider: 'timekeep', showLabel: false, empty: 'indicator' },
				],
			},
			timekeep: {
				mount: (_owner, el) => {
					el.append(document.createElement('button'));
				},
			},
		});
		card.load();
		document.body.append(card.el);
		expect(card.el.querySelector('.jira-kanban-children')).not.toBeNull();
		expect(card.el.querySelector('[data-action="card-diagnostics"]')).not.toBeNull();
		expect(card.el.querySelector('[data-action="note-menu"]')).not.toBeNull();
		const actions = card.el.querySelector('.jira-kanban-card-actions')!;
		expect(actions.children[0].getAttribute('data-action')).toBe('note-menu');
		expect(actions.children[1].getAttribute('data-action')).toBe('unbound-jira-warning');
		expect(card.el.querySelector('[data-action="card-diagnostics"]')!.parentElement).not.toBe(actions);
		expect(card.el.querySelector('[data-block-id="timer"] button')).not.toBeNull();
		card.el.querySelector<HTMLButtonElement>('[data-action="unbound-jira-warning"]')!.click();
		expect(open).not.toHaveBeenCalled();
		expect(menu).not.toHaveBeenCalled();
		expect(inspect).not.toHaveBeenCalled();
		card.unload();
	});
});
