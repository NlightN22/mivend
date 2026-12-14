import { describe, expect, it } from 'vitest';
import enPages from '../../i18n/en/rebatePages';
import ruPages from '../../i18n/ru/rebatePages';
import enTerms from '../../i18n/en/commercialTerms';
import ruTerms from '../../i18n/ru/commercialTerms';
import enRebate from '../../i18n/en/partnerRebate';
import ruRebate from '../../i18n/ru/partnerRebate';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe.each([
    ['rebatePages', enPages, ruPages],
    ['commercialTerms', enTerms, ruTerms],
    ['partnerRebate', enRebate, ruRebate],
])('%s catalogue', (_name, en, ru) => {
    it('has the same keys in en and ru', () => {
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});
