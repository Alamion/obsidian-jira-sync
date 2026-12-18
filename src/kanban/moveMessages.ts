import { useTranslations } from '../localization/translator';
const t = useTranslations('kanban').t;
const codes = new Set([
	'transition-input-changed',
	'creation-readback-mismatch',
	'creation-journal-unavailable',
	'creation-already-pending',
	'creation-metadata-changed',
	'creation-required-field',
	'creation-invalid-field',
	'creation-unsupported-field',
	'creation-initial-status-required',
	'creation-initial-status-mismatch',
	'creation-binding-unconfirmed',
	'creation-status-unlisted',
	'creation-source-unsupported',
	'creation-folder-outside-source',
	'creation-source-changed',
	'creation-folder-missing',
	'note-name-invalid',
	'creation-path-exists',
	'creation-template-missing',
	'creation-template-unsupported',
	'creation-open-failed',
	'creation-title-required',
	'creation-value-required',
	'creation-failed',
	'board-save-unconfirmed',
	'property-ownership-changed',
	'local-operation-failed',
	'local-origin-changed',
	'local-source-changed',
	'local-target-read-only',
	'local-target-ambiguous',
	'local-value-unsupported',
	'local-verification-required',
	'local-verification-capacity',
	'local-operation-busy',
	'local-service-disposed',
	'board-mode-required',
	'v2-moves-not-ready',
	'local-stage-registry-unavailable',
	'property-reserved-local',
	'property-mapping-conflict',
	'property-pending-conflict',
	'local-property-not-owned',
	'ownership-disposed',
	'mutation-transport-unavailable',
	'field-read-only',
	'field-not-clearable',
	'invalid-local-value',
	'mapping-failed',
	'mapping-unavailable',
	'note-missing-or-reused',
	'source-membership-changed',
	'note-key-or-roles-changed',
	'mapping-changed',
	'note-connection-changed',
	'note-not-jira-bound',
	'not-a-board-member',
	'invalid-write-properties',
	'persisted-value-mismatch',
	'frontmatter-unavailable',
	'unsupported-kanban-store',
	'invalid-pending-entry',
	'issue-already-pending',
	'invalid-status-diagnostic',
	'pending-identity-changed',
	'canonical-status-unavailable',
	'kanban-persistence-failed',
	'stale-source',
	'invalid-move-request',
	'invalid-target-column',
	'issue-busy',
	'transition-unavailable',
	'unbound-target',
	'ambiguous-status',
	'action-choice-required',
	'invalid-field-target',
	'ambiguous-field-target',
	'outdated-status-persistence-failed',
	'local-status-changed',
	'status-repair-unconfirmed',
	'connection-unavailable',
	'connection-changed',
	'invalid-connection-url',
	'invalid-issue-identity',
	'invalid-binding',
	'ambiguous-connection',
	'conflicting-provenance',
	'duplicate-scoped-issue',
	'unknown-transition-input',
	'ambiguous-action',
	'kanban-operation-failed',
	'dispatching',
	'outcome-unknown',
	'local-sync-failed',
	'transport-uncertain',
	'invalid-request-path',
	'invalid-request-origin',
	'invalid-issue-key',
	'invalid-jira-metadata',
	'invalid-read-fields',
	'invalid-user-query',
	'invalid-transition-id',
	'required-input',
	'request-rejected',
	'request-failed',
	'transport-failed',
	'jira-rejected',
	'jira-unavailable',
]);
export function routingReason(reason: string): string {
	return reason === 'unbound-target' ? moveReason(reason) : t(`v2.routing.errors.${reason}`);
}
export function moveReason(reason: string): string {
	return reason
		.split(/; (?=kanban-persistence-failed(?:$|; ))/)
		.map((part) => {
			if (['auth.missing-credentials', 'auth.session-expired', 'auth.authentication-failed'].includes(part))
				return t(part);
			const separator = part.indexOf(': ');
			const code = separator < 0 ? part : part.slice(0, separator);
			const detail = separator < 0 ? '' : part.slice(separator + 2, separator + 242);
			if (/^jira-http-\d{3}$/.test(code)) return t('move-http', { status: code.slice(10), detail });
			if (code === 'note-name-invalid') return t('v2.note-actions.errors.note-name-invalid');
			if (!codes.has(code)) return t('move-reasons.kanban-operation-failed');
			return t(`move-reasons.${code}`, { detail });
		})
		.join(' ');
}
/** Activity history must not retain arbitrary API/body details appended to an error code. */
export function moveReasonCode(reason: string): string {
	const code = reason.split(/: |; /, 1)[0];
	return codes.has(code) ||
		/^jira-http-\d{3}$/.test(code) ||
		['auth.missing-credentials', 'auth.session-expired', 'auth.authentication-failed'].includes(code)
		? code
		: 'kanban-operation-failed';
}
