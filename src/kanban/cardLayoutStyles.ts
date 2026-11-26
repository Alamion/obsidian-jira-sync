export const cardLayoutStyles = `
.modal.jira-kanban-settings-modal { width: min(960px, calc(100vw - 40px)); }
.jira-kanban-bindings-list,.jira-kanban-column-values { max-height: 380px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; }
.jira-kanban-bindings-editor .setting-item-name,.jira-kanban-bindings-editor .setting-item-description { overflow-wrap: anywhere; white-space: pre-line; }
:is(.jira-kanban-settings-v2,.jira-kanban-global-settings) .setting-item-control { flex-wrap: wrap; }
.jira-kanban-global-settings { min-width: 0; }
.jira-kanban-global-settings .jira-kanban-layout-actions { margin-block-start: var(--size-4-4, 16px); }
.jira-kanban-defaults-controls { padding: 0; margin: 0; border: 0; min-width: 0; }
:is(.jira-kanban-global-settings,.jira-kanban-settings-v2) [data-presentation-width] { width: 90px; }
.jira-kanban-v2 .jira-kanban-warning.is-informational { color: var(--text-muted); font-size: var(--font-smallest); padding: 0 8px 6px; line-height: 1.4; }
.jira-kanban-v2 :is([data-action="toggle-column"],[data-action="board-menu"]) { background: transparent; border: 0; box-shadow: none; padding: 0; min-width: 44px; min-height: 44px; color: inherit; font-size: 18px; }
.jira-kanban-v2 :is([data-action="toggle-column"],[data-action="board-menu"]):hover { background: var(--background-modifier-hover); }
.jira-kanban-v2 .jira-kanban-card,.jira-kanban-card.jira-kanban-drag-ghost { border: 1px solid var(--background-modifier-border); border-radius: 9px; padding: 12px; box-shadow: 0 1px 3px rgb(0 0 0 / 5%); }
.jira-kanban-drag-ghost { pointer-events: none; }
.jira-kanban-insertion-preview { position: fixed; height: 4px; border-radius: 2px; background: var(--interactive-accent); box-shadow: 0 0 0 2px var(--background-primary); pointer-events: none; z-index: 1000; }
.jira-kanban-v2 .jira-kanban-column.is-drag-target { outline: 2px dashed var(--interactive-accent); outline-offset: -2px; }
.jira-kanban-v2 .jira-kanban-position-placeholder { opacity: .35; }
.jira-kanban-v2 .jira-kanban-summary,.jira-kanban-layout-preview .jira-kanban-summary,.jira-kanban-drag-ghost .jira-kanban-summary { font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; margin-bottom: 8px; }
.jira-kanban-fields.jira-kanban-layout { display: flex; flex-direction: column; gap: 9px; margin: 0; }
.jira-kanban-layout-row { display: flex; gap: 10px; min-width: 0; }
.jira-kanban-layout-cell { flex: 1 1 0; min-width: 0; overflow-wrap: anywhere; }
.jira-kanban-layout-cell dt { font-size: var(--font-smallest); color: var(--text-muted); margin: 0 0 3px; }
.jira-kanban-layout-cell dd { margin: 0; min-width: 0; font-size: var(--font-smaller); line-height: 1.5; }
.jira-kanban-layout-cell.is-horizontal { display: flex; align-items: baseline; gap: 7px; }
.jira-kanban-layout-cell.is-horizontal dt { flex: 0 1 auto; margin: 0; }
.jira-kanban-layout-cell.is-horizontal dd { flex: 1; }
.jira-kanban-search-match { background: var(--text-highlight-bg); color: inherit; }
.jira-kanban-settings-v2 .jira-kanban-child-section { border-left: 0; border: 1px solid var(--background-modifier-border); border-radius: 8px; background: var(--background-secondary); padding: 8px 12px; margin-bottom: 10px; }
.jira-kanban-settings-v2 .jira-kanban-child-section > .jira-collapsible-content { padding-left: 8px; margin-top: 10px; }
.jira-kanban-child-section .jira-collapsible-title { flex: 1; }
.jira-kanban-child-section .jira-collapsible-header { gap: 8px; }
.jira-kanban-child-section .jira-collapsible-header > .setting-item-control { flex: 0 0 auto; }
.jira-kanban-column-preview { max-width: 100%; min-height: 44px; display: flex; align-items: center; gap: 10px; border: 1px solid var(--background-modifier-border); border-top: 3px solid; border-radius: 7px; padding: 10px; margin: 8px 0 12px; overflow-wrap: anywhere; }
.jira-kanban-column-preview-title { min-width: 0; font-weight: 600; }
.jira-kanban-column-appearance input[type=number] { width: 90px; }
.jira-kanban-card-heading { display: flex; align-items: start; gap: 4px; }
.jira-kanban-card-title-slot { flex: 1; min-width: 0; margin-bottom: 8px; }
.jira-kanban-card-menu { flex: 0 0 44px; width: 44px; height: 44px; margin: -8px -8px 0 0; padding: 12px; color: var(--text-muted); box-shadow: none; background: transparent; border: 0; }
 .jira-kanban-v2 .jira-kanban-card[data-can-drag="true"] { cursor: grab; }
 .jira-kanban-v2 .jira-kanban-summary.internal-link { display: inline; color: var(--link-color); cursor: var(--cursor-link); text-decoration: var(--link-decoration); }
 .jira-kanban-v2 .jira-kanban-summary.internal-link:hover { color: var(--link-color-hover); text-decoration: var(--link-decoration-hover); }
.jira-kanban-local-grip svg { width: 16px; height: 16px; }
.jira-kanban-v2 .jira-kanban-column > header { position: relative; flex-shrink: 0; }
.jira-kanban-v2 .jira-kanban-column:not(.is-collapsed) > header { padding-bottom: 16px; }
.jira-kanban-v2 .jira-kanban-column-body > .jira-kanban-card { flex-shrink: 0; }
.jira-kanban-add-card { flex-shrink: 0; width: 100%; margin-top: 8px; text-align: start; color: var(--text-muted); box-shadow: none; background: transparent; }
.jira-kanban-column.is-collapsed > .jira-kanban-add-card { display: none; }
.jira-kanban-creation-form { border: 0; padding: 0; margin: 0; min-width: 0; }
.jira-kanban-create-modal .jira-kanban-inspector-list { max-height: min(440px, 50dvh); }
.jira-kanban-creation-form .setting-item { display: grid; grid-template-columns: minmax(100px, .8fr) minmax(0, 1.2fr); align-items: start; gap: 12px; }
.jira-kanban-creation-form .setting-item-info { margin: 0; align-self: center; }
.jira-kanban-creation-form .setting-item:not(:has(.setting-item-control > *)) { grid-template-columns: minmax(0,1fr); }
.jira-kanban-creation-form .setting-item-control { width: 100%; max-width: 100%; min-width: 0; flex-wrap: wrap; gap: 8px; }
.jira-kanban-creation-recovery-actions > .setting-item-info { display: none; }
.jira-kanban-creation-recovery-actions > .setting-item-control { flex: 1 1 100%; min-width: 0; max-width: 100%; flex-wrap: wrap; gap: 8px; }
.jira-kanban-creation-recovery-actions button { max-width: 100%; white-space: normal; overflow-wrap: anywhere; height: auto; min-height: var(--input-height); }
.jira-kanban-creation-form .setting-item-control :is(input,select,.search-input-container) { width: 100%; max-width: 100%; min-width: 0; }
.jira-kanban-creation-form .setting-item-control:has(button) input { flex: 1 1 140px; width: 140px; }
.jira-kanban-inspector-footer .setting-item:not(:has(.setting-item-info > *)) .setting-item-info { display: none; }
.jira-kanban-inspector-footer .setting-item-control { gap: 8px; }
.jira-kanban-creation-form textarea { width: 100%; min-height: 90px; }
.jira-kanban-activity .jira-kanban-inspector-controls { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 4px 12px; }
.jira-kanban-activity .jira-kanban-inspector-controls > p { grid-column: 1 / -1; }
.modal.jira-kanban-activity-modal .jira-kanban-inspector-controls .setting-item:not(.setting-item-heading) { border: 0; padding: 4px 0; flex-direction: column; align-items: stretch; gap: 4px; }
.jira-kanban-activity .jira-kanban-inspector-controls .setting-item-info { margin: 0; }
.jira-kanban-activity .jira-kanban-inspector-controls .setting-item-control { width: 100%; margin: 0; }
.jira-kanban-activity .jira-kanban-inspector-controls :is(input,select) { width: 100%; }
.jira-kanban-activity .search-input-container { width: 100%; }
.jira-kanban-activity .jira-kanban-inspector-footer { display: flex; flex-direction: column; gap: 12px; }
.jira-kanban-activity .jira-kanban-inspector-footer > p { margin: 0; line-height: 1.5; }
.modal.jira-kanban-activity-modal .jira-kanban-inspector-footer .setting-item:not(.setting-item-heading) { padding: 0; border: 0; }
.jira-kanban-activity .jira-kanban-diagnostic-pages { justify-content: flex-end; gap: 10px; padding-top: 4px; }
.jira-kanban-activity .jira-kanban-diagnostic-pages > span { margin-inline-end: auto; }
.jira-kanban-activity .jira-kanban-activity-event { border-inline-start: 3px solid var(--background-modifier-border); padding-inline-start: 10px; }
.jira-kanban-activity-event[data-level="error"] { border-inline-start-color: var(--text-error); }
.jira-kanban-activity-event[data-level="warning"] { border-inline-start-color: var(--text-warning); }
.jira-kanban-activity-meta { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; color: var(--text-muted); font-size: var(--font-smallest); }
.jira-kanban-activity-level { font-weight: 600; }
.jira-kanban-activity-event[data-level="error"] .jira-kanban-activity-level { color: var(--text-error); }
.jira-kanban-activity-event[data-level="warning"] .jira-kanban-activity-level { color: var(--text-warning); }
.jira-kanban-activity .jira-kanban-diagnostic-pages { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.jira-kanban-activity .jira-kanban-activity-event:disabled { opacity: 1; cursor: default; }
.jira-kanban-v2 .jira-kanban-target-reason { position: absolute; inset-inline: 10px; bottom: 0; font-size: var(--font-smallest); color: var(--text-muted); line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.jira-kanban-card-diagnostics { flex: 0 0 44px; min-width: 44px; height: 44px; margin: -8px 0 0; padding: 8px; color: var(--text-warning); box-shadow: none; background: transparent; border: 0; gap: 2px; }
.jira-kanban-card-diagnostics span { font-size: var(--font-smallest); }
.jira-kanban-diagnostics .setting-item { flex-wrap: wrap; gap: 8px; }
.jira-kanban-diagnostics .setting-item-control { min-width: 0; max-width: 100%; flex-wrap: wrap; }
.jira-kanban-diagnostics :is(.setting-item-name,.setting-item-description) { overflow-wrap: anywhere; white-space: pre-line; }
.modal.jira-kanban-inspector-modal { width: min(720px, calc(100vw - 32px)); height: min(760px, calc(100dvh - 48px)); max-height: calc(100dvh - 48px); display: flex; flex-direction: column; overflow: hidden; }
.modal.jira-kanban-inspector-modal.is-compact { width: min(560px, calc(100vw - 32px)); height: auto; }
.jira-kanban-local-move-modal .jira-kanban-inspector-list { max-height: min(440px, 50dvh); }
.jira-kanban-local-move-modal .jira-kanban-move .jira-kanban-move-target { padding: 0; border: 0; }
.jira-kanban-local-move-modal .jira-kanban-move-note-title { color: var(--text-normal); font-weight: var(--font-semibold); margin-bottom: 2px; }
.jira-kanban-local-move-modal .jira-kanban-move-note-path { font-size: var(--font-smallest); margin-bottom: 12px; }
.jira-kanban-local-move-modal button.jira-kanban-inspector-note.jira-kanban-move-choice { display: grid; grid-template-columns: minmax(0, 1fr) 18px; column-gap: 12px; padding: 12px 8px; }
.jira-kanban-move-choice > .jira-kanban-inspector-note-title,.jira-kanban-move-choice > .jira-kanban-inspector-note-detail { grid-column: 1; }
.jira-kanban-move-choice-icon { grid-column: 2; grid-row: 1 / span 2; align-self: center; display: flex; color: var(--text-muted); }
.jira-kanban-move-choice-icon svg { width: 16px; height: 16px; }
.jira-kanban-local-move-modal button.jira-kanban-move-choice:disabled { opacity: 1; cursor: default; color: var(--text-muted); background: transparent; }
.jira-kanban-local-property-modal .modal-title,.jira-kanban-jira-move-modal .modal-title { padding-inline-end: 28px; overflow-wrap: anywhere; }
.jira-kanban-inspector-modal .modal-header { flex: 0 0 auto; }
.jira-kanban-inspector-modal .modal-content { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
.jira-kanban-inspector-controls,.jira-kanban-inspector-footer { flex: 0 0 auto; min-width: 0; }
.jira-kanban-inspector-controls > p { margin: 0 0 8px; color: var(--text-muted); font-size: var(--font-small); overflow-wrap: anywhere; }
.jira-kanban-pending-badge { overflow-wrap: anywhere; }
.jira-kanban-local-warning { margin-top: 10px; padding: 10px; border: 1px solid var(--background-modifier-border); border-inline-start: 3px solid var(--text-warning); border-radius: 6px; background: var(--background-secondary); color: var(--text-normal); overflow-wrap: anywhere; }
.jira-kanban-local-warning-heading { display: flex; align-items: start; gap: 6px; font-size: var(--font-small); line-height: 1.4; }
.jira-kanban-local-warning-icon { display: flex; flex: 0 0 16px; color: var(--text-warning); padding-top: 1px; }
.jira-kanban-local-warning-icon svg,.jira-kanban-local-refresh svg { width: 16px; height: 16px; }
.jira-kanban-local-warning-meta { display: block; margin-top: 4px; padding: 0; background: none; color: var(--text-muted); font-size: var(--font-smallest); line-height: 1.45; white-space: normal; }
.jira-kanban-local-warning-detail { margin: 6px 0 8px; color: var(--text-muted); font-size: var(--font-smallest); line-height: 1.45; }
.jira-kanban-local-warning .jira-kanban-local-refresh { display: inline-flex; align-items: center; justify-content: center; gap: 6px; max-width: 100%; white-space: normal; }
.jira-kanban-local-refresh > span:first-child { display: flex; flex: 0 0 16px; }
.jira-kanban-issue-notice > .jira-kanban-local-warning { margin-top: 0; }
.jira-kanban-inspector-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; border-block: 1px solid var(--background-modifier-border); }
.jira-kanban-inspector .setting-item { gap: 8px; padding-block: 10px; }
.modal:is(.jira-kanban-create-modal,.jira-kanban-jira-create-modal) .jira-kanban-inspector-list { border: 0; padding-block: 12px; }
.modal.jira-kanban-inspector-modal:is(.jira-kanban-create-modal,.jira-kanban-jira-create-modal) .jira-kanban-creation-form > .setting-item,
.modal.jira-kanban-inspector-modal:is(.jira-kanban-create-modal,.jira-kanban-jira-create-modal) .jira-kanban-creation-form > .setting-item:is(:first-child,:last-child) { padding: 12px 0; margin: 0; border: 0; }
.jira-kanban-inspector [hidden] { display: none !important; }
.jira-kanban-inspector .setting-item-info { min-width: 0; }
.jira-kanban-inspector :is(.setting-item-name,.setting-item-description) { overflow-wrap: anywhere; }
.jira-kanban-inspector .setting-item-control { min-width: 0; flex-shrink: 0; }
.jira-kanban-inspector-controls :is(select,input) { max-width: 100%; min-width: 0; }
.jira-kanban-inspector-footer { padding-top: 10px; }
.jira-kanban-inspector-footer .setting-item { border: 0; padding-bottom: 0; }
.jira-kanban-inspector-footer .setting-item-control { max-width: 100%; flex-wrap: wrap; }
.jira-kanban-inspector-footer .jira-kanban-layout-message:empty { display: none; }
.jira-kanban-jira-move-modal .jira-kanban-inspector-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.jira-kanban-jira-move-modal .jira-kanban-inspector-footer .setting-item { order: 1; padding: 0; margin: 0; }
.jira-kanban-jira-move-modal .jira-kanban-inspector-footer a { display: inline-flex; align-items: center; min-height: 44px; max-width: 100%; overflow-wrap: anywhere; }
.modal.jira-kanban-status-refresh-modal { width: min(560px, calc(100vw - 32px)); height: min(640px, calc(100dvh - 48px)); }
.modal.jira-kanban-status-refresh-modal.is-confirming { height: auto; }
.jira-kanban-status-refresh .jira-kanban-inspector-controls > p { color: var(--text-normal); font-size: var(--font-text-size); margin-bottom: 12px; }
.jira-kanban-status-refresh .setting-item-description { line-height: 1.5; }
.jira-kanban-status-refresh .setting-item:not(:has(.setting-item-control > *)) .setting-item-control { display: none; }
.jira-kanban-status-refresh-caution { color: var(--text-muted); font-size: var(--font-smallest); line-height: 1.5; padding: 10px 12px; margin: 12px 0; border-left: 2px solid var(--text-warning); background: var(--background-secondary); }
.jira-kanban-inspector button.jira-kanban-inspector-note { display: flex; flex-direction: column; align-items: stretch; gap: 3px; width: 100%; height: auto; min-height: 44px; margin: 0; padding: 12px 8px; text-align: start; white-space: normal; color: var(--text-normal); background: transparent; box-shadow: none; border: 0; border-bottom: 1px solid var(--background-modifier-border); border-radius: 0; font-size: var(--font-text-size); line-height: 1.4; cursor: pointer; }
.jira-kanban-inspector button.jira-kanban-inspector-note:not(:disabled):hover { background: var(--background-modifier-hover); }
.jira-kanban-inspector button.jira-kanban-inspector-note:focus-visible { outline: 2px solid var(--interactive-accent); outline-offset: -2px; background: var(--background-modifier-hover); }
.jira-kanban-inspector-note > span { overflow-wrap: anywhere; }
.jira-kanban-inspector-note-title { font-weight: var(--font-medium); }
.jira-kanban-inspector-note-path,.jira-kanban-inspector-note-meta,.jira-kanban-inspector-note-detail { color: var(--text-muted); font-size: var(--font-smallest); }
.jira-kanban-v2 :is([data-action="inspect-hidden"],[data-action="board-diagnostics"]) { min-height: 30px; padding: 4px 10px; align-self: center; }
.jira-kanban-v2 [hidden] { display: none !important; }
@media (max-width: 600px) {
	.jira-kanban-creation-form .setting-item { grid-template-columns: minmax(0,1fr); gap: 6px; }
	.jira-kanban-inspector-controls .setting-item { flex-direction: column; align-items: stretch; gap: 6px; }
	.jira-kanban-inspector-controls :is(.setting-item-info,.setting-item-control,.search-input-container) { width: 100%; margin: 0; }
	.jira-kanban-inspector-controls :is(input,select) { width: 100%; }
}
.jira-kanban-diagnostics select { max-width: 100%; }
.jira-kanban-routing-editor .setting-item { flex-wrap: wrap; }
.jira-kanban-routing-editor .setting-item > .setting-item-info { flex: 1 1 180px; min-width: 0; }
.jira-kanban-routing-editor .setting-item > .setting-item-control { flex: 1 1 220px; min-width: 0; max-width: 100%; }
.jira-kanban-routing-editor :is(input,select) { max-width: 100%; min-width: 0; }
.jira-kanban-routing-editor :is(.setting-item-name,.setting-item-description,.jira-collapsible-title) { overflow-wrap: anywhere; }
.jira-kanban-diagnostic-pages { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.jira-kanban-v2 .jira-kanban-toolbar { flex-wrap: wrap; }
.jira-kanban-note-path { overflow-wrap: anywhere; }
.jira-kanban-editor-field-header { display: flex; align-items: center; gap: 4px; }
.jira-kanban-editor-field-name { flex: 1; min-width: 0; }
.jira-kanban-editor-placeholder { min-height: 32px; border: 2px dashed var(--interactive-accent); background: var(--background-modifier-hover); border-radius: 7px; margin: 6px 0; pointer-events: none; }
.jira-kanban-editor-placeholder.is-field-placeholder { flex: 1 1 0; min-width: 30px; }
.jira-kanban-editor-drag-image { background: var(--background-primary); border: 1px solid var(--interactive-accent); border-radius: 8px; padding: 10px; opacity: .9; color: var(--text-normal); }
.is-editor-dragging { opacity: .4; }
.jira-kanban-layout-cell :is(a, span) { overflow-wrap: anywhere; }
.jira-kanban-layout-cell ul { margin: 0; padding-inline-start: 16px; }
.jira-kanban-layout-tag { display: inline-block; padding: 1px 7px; margin: 0 4px 4px 0; border-radius: 5px; background: var(--background-modifier-hover); color: var(--text-muted); font-size: var(--font-smallest); }
.jira-kanban-layout-empty, .jira-kanban-layout-unavailable { color: var(--text-faint); }
.jira-kanban-layout-editor { min-width: 0; }
.jira-kanban-layout-editor .jira-kanban-layout-title-row,
:is(.jira-kanban-global-settings,.jira-kanban-settings-v2) .jira-kanban-creation-setting { flex-direction: column; align-items: stretch; gap: 8px; }
:is(.jira-kanban-layout-title-row,.jira-kanban-creation-setting) > .setting-item-info { width: 100%; margin: 0; }
:is(.jira-kanban-layout-title-row,.jira-kanban-creation-setting) :is(.setting-item-name,.setting-item-description) { white-space: normal; overflow: visible; text-overflow: clip; }
:is(.jira-kanban-layout-title-row,.jira-kanban-creation-setting) > .setting-item-control { width: 100%; min-width: 0; }
:is(.jira-kanban-layout-title-row,.jira-kanban-creation-setting) .setting-item-control :is(input,button) { max-width: 100%; min-width: 0; }
:is(.jira-kanban-layout-title-row,.jira-kanban-creation-setting) .setting-item-control button { white-space: normal; height: auto; min-height: var(--input-height); }
.jira-kanban-layout-editor h3 { margin: 0 0 8px; }
.jira-kanban-layout-editor-split { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(210px, 1fr); gap: 20px; align-items: start; }
.jira-kanban-layout-builder { min-width: 0; }
.jira-kanban-layout-title { margin-block-end: var(--size-4-4, 16px); }
.jira-kanban-layout-palette { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-bottom: 14px; }
.jira-kanban-layout-palette label { display: inline-flex; align-items: center; gap: 5px; font-size: var(--font-smaller); }
.jira-kanban-layout-editor-row { background: var(--background-secondary); border: 1px solid var(--background-modifier-border); border-radius: 8px; padding: 10px; margin-bottom: 9px; }
.jira-kanban-layout-editor-row > header { display: flex; gap: 6px; align-items: center; margin-bottom: 7px; color: var(--text-muted); font-size: var(--font-smallest); }
.jira-kanban-layout-editor-row > header > span:not(.jira-kanban-layout-grip) { flex: 1; }
.jira-kanban-layout-editor-row > header button { font-size: 16px; min-width: 30px; padding: 3px 7px; }
.jira-kanban-layout-editor-cells { display: flex; align-items: flex-start; gap: 6px; min-width: 0; }
.jira-kanban-layout-editor-cell { flex: 1 1 0; min-width: 0; border: 1px solid var(--background-modifier-border); background: var(--background-primary); border-radius: 6px; padding: 7px; overflow-wrap: anywhere; font-size: var(--font-smallest); }
.jira-kanban-layout-editor-cell.is-hidden > .jira-kanban-editor-field-header { color: var(--text-faint); }
.jira-kanban-layout-grip { cursor: grab; display: inline-flex; padding: 5px; margin-inline-start: -5px; color: var(--text-faint); }
.jira-kanban-layout-editor-cell details { margin-top: 6px; }
.jira-kanban-layout-editor-cell details :is(input[type=text],select) { width: 100%; min-width: 0; margin-top: 7px; }
.jira-kanban-layout-editor-cell details label { display: flex; align-items: center; gap: 5px; margin: 8px 0; }
.jira-kanban-layout-new-row { border: 1px dashed var(--background-modifier-border); color: var(--text-muted); border-radius: 8px; padding: 13px; text-align: center; margin-bottom: 12px; }
.jira-kanban-layout-editor .is-layout-drop { outline: 2px solid var(--interactive-accent); outline-offset: 1px; }
.jira-kanban-layout-keyboard { margin-bottom: 12px; }
.jira-kanban-layout-keyboard :is(select,button) { max-width: 100%; margin: 7px 5px 0 0; }
.jira-kanban-layout-add { display: flex; gap: 8px; }
.jira-kanban-layout-add input { flex: 1; min-width: 0; }
.jira-kanban-layout-preview { position: sticky; top: 0; padding: 12px; border-radius: 10px; background: var(--background-secondary); min-width: 0; }
.jira-kanban-layout-preview .jira-kanban-card { background: var(--background-primary); padding: 12px; border-radius: 8px; border: 1px solid var(--background-modifier-border); }
.jira-kanban-layout-preview-caption { font-size: var(--font-smallest); color: var(--text-muted); margin: 0 0 12px; }
.jira-kanban-layout-message { color: var(--text-warning); font-size: var(--font-smaller); }
@media (max-width: 900px) { .jira-kanban-layout-editor-split { grid-template-columns: minmax(0,1fr); } .jira-kanban-layout-preview { position: static; grid-row: 1; } }
`;
