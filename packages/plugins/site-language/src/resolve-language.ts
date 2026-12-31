import type { RequestContext } from '@vendure/core';

import { SITE_LANGUAGES, siteLanguageSnapshot } from './types';
import type { SiteLanguage } from './types';

type Env = Record<string, string | undefined>;

export const SITE_FALLBACK_LANGUAGE: SiteLanguage = 'en';

export function supportedSiteLanguage(code: string | undefined): SiteLanguage | undefined {
    const base = code?.toLowerCase().split(/[-_]/)[0];
    return SITE_LANGUAGES.find(language => language === base);
}

export function defaultSiteLanguage(env: Env): SiteLanguage {
    const value = env.SITE_DEFAULT_LANGUAGE;
    if (!value) return SITE_FALLBACK_LANGUAGE;
    const language = SITE_LANGUAGES.find(candidate => candidate === value);
    if (!language) {
        throw new Error(`SITE_DEFAULT_LANGUAGE must be one of ${SITE_LANGUAGES.join(', ')}`);
    }
    return language;
}

// Vendure fills ctx.languageCode with the channel default when the request names none, so read the query.
// The Dashboard always sends languageCode=en, so admin-api requests skip it. Order: request, Global Settings, env.
export function resolveSiteLanguage(ctx: RequestContext, fallback: SiteLanguage): SiteLanguage {
    const requested = ctx.apiType === 'admin' ? undefined : ctx.req?.query?.languageCode;
    return (
        supportedSiteLanguage(typeof requested === 'string' ? requested : undefined) ??
        siteLanguageSnapshot.value ??
        fallback
    );
}
