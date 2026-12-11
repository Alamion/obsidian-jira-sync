import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as host from 'obsidian';
import { useTranslations, t } from '../../../src/localization/translator';

describe('translator', () => {
	beforeEach(() => vi.spyOn(host, 'getLanguage').mockReturnValue('en'));
	const originalLanguage = window.localStorage.getItem('language');

	afterEach(() => {
		vi.restoreAllMocks();
		if (originalLanguage) {
			window.localStorage.setItem('language', originalLanguage);
		} else {
			window.localStorage.removeItem('language');
		}
	});

	describe('useTranslations', () => {
		it('returns translate function with correct prefix', () => {
			const { t: translate } = useTranslations('modals.jql_search');
			const result = translate('desc');
			expect(result).toBe('Search issues by JQL query');
		});

		it('returns locale string', () => {
			const { locale } = useTranslations();
			expect(locale).toBe('en');
		});

		it('returns correct locale when language is set', () => {
			vi.mocked(host.getLanguage).mockReturnValue('ru');
			const { locale } = useTranslations();
			expect(locale).toBe('ru');
		});
		it('uses the host language instead of localStorage and resolves it on each translation', () => {
			window.localStorage.setItem('language', 'ru');
			const translator = useTranslations('modals.jql_search');
			expect(translator.t('jql.name')).toBe('JQL Query');
			vi.mocked(host.getLanguage).mockReturnValue('ru');
			expect(translator.t('jql.name')).not.toBe('JQL Query');
			vi.mocked(host.getLanguage).mockReturnValue('unsupported');
			expect(translator.t('jql.name')).toBe('JQL Query');
		});
		it('rejects inherited locale/translation keys and preserves legacy list translations', () => {
			vi.mocked(host.getLanguage).mockReturnValue('__proto__');
			expect(useTranslations().locale).toBe('en');
			expect(t('constructor')).toBe('constructor');
			expect(Array.isArray(t('months', 'modals.worklog'))).toBe(true);
		});
	});

	describe('t', () => {
		it('returns translation for valid key with prefix', () => {
			const result = t('jql.name', 'modals.jql_search');
			expect(result).toBe('JQL Query');
		});

		it('returns translation key when not found', () => {
			const result = t('nonexistent.key', 'some_prefix');
			expect(result).toBe('some_prefix.nonexistent.key');
		});

		it('replaces placeholders in translation', () => {
			const result = t('total', 'modals.jql_search.preview', { total: '42' });
			expect(result).toBe('Total 42 issues found');
		});

		it('returns command translation', () => {
			const result = t('name', 'commands.batch_fetch_issues');
			expect(result).toBe('Batch Fetch Issues by JQL');
		});
	});
});
