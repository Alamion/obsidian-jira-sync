import { useTranslations } from '../../localization/translator';
import type { MappingSampleState } from './sampleController';

const t = useTranslations('settings.fetch_issue').t;

export function sampleFailureMessage(state: MappingSampleState): string {
	if (state.authenticationFailed) return t('fetch_failed_auth');
	switch (state.httpStatus) {
		case 403:
			return t('fetch_failed_forbidden');
		case 404:
			return t('fetch_failed_not_found');
		case 429:
			return t('fetch_failed_rate_limit');
		default:
			return state.httpStatus
				? t('fetch_failed_http', { status: String(state.httpStatus) })
				: t('fetch_failed');
	}
}
