import type { CardDiagnosticCause } from './boardDiagnostics';
import { moveReason } from './moveMessages';
import { useTranslations } from '../localization/translator';

const t = useTranslations('kanban').t;
export function diagnosticMessage(cause: CardDiagnosticCause): string {
	if (cause.kind === 'pending')
		return (
			t('pending-sync') + ': ' + moveReason(cause.code) + (cause.detail ? ' · ' + moveReason(cause.detail) : '')
		);
	if (cause.kind === 'outdated') return t('local-status-outdated');
	if (cause.code === 'duplicate-note-binding' || cause.code === 'note-identity-changed')
		return t(`v2.diagnostics.${cause.code}`);
	if (cause.code === 'invalid-config' || cause.code === 'future-schema') return t(cause.code);
	if (cause.code === 'invalid-defaults') return t('v2.invalid-defaults');
	return moveReason(cause.code);
}
