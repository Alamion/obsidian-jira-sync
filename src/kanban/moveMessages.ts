import { useTranslations } from '../localization/translator';
const t = useTranslations('kanban').t;
const codes = new Set([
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
	'ambiguous-status',
	'action-choice-required',
	'invalid-field-target',
	'ambiguous-field-target',
	'outdated-status-persistence-failed',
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
			if (!codes.has(code)) return t('move-reasons.kanban-operation-failed');
			return t(`move-reasons.${code}`, { detail });
		})
		.join(' ');
}
