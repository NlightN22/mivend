import { afterEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { defaultSiteLanguage, resolveSiteLanguage } from '../../resolve-language';
import { siteLanguageSnapshot } from '../../types';

const ctx = (apiType: string, languageCode?: string): RequestContext =>
    ({
        apiType,
        req: { query: languageCode ? { languageCode } : {} },
    }) as unknown as RequestContext;

afterEach(() => {
    siteLanguageSnapshot.value = undefined;
});

describe('resolveSiteLanguage', () => {
    it('takes the explicit request language first', () => {
        siteLanguageSnapshot.value = 'ru';
        expect(resolveSiteLanguage(ctx('shop', 'en-GB'), 'ru')).toBe('en');
    });

    it('ignores the language the admin dashboard always sends', () => {
        siteLanguageSnapshot.value = 'ru';
        expect(resolveSiteLanguage(ctx('admin', 'en'), 'en')).toBe('ru');
    });

    it('falls back to Global Settings, then to the given default', () => {
        siteLanguageSnapshot.value = 'ru';
        expect(resolveSiteLanguage(ctx('shop'), 'en')).toBe('ru');
        siteLanguageSnapshot.value = undefined;
        expect(resolveSiteLanguage(ctx('shop'), 'ru')).toBe('ru');
    });
});

describe('defaultSiteLanguage', () => {
    it('is en without SITE_DEFAULT_LANGUAGE and refuses an unknown value', () => {
        expect(defaultSiteLanguage({})).toBe('en');
        expect(defaultSiteLanguage({ SITE_DEFAULT_LANGUAGE: 'ru' })).toBe('ru');
        expect(() => defaultSiteLanguage({ SITE_DEFAULT_LANGUAGE: 'de' })).toThrow();
    });
});
