import { describe, expect, it } from 'vitest';
import enCommercialPolicies from '../../i18n/en/commercialPolicies';
import ruCommercialPolicies from '../../i18n/ru/commercialPolicies';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('commercial policy catalogues', () => {
    it('has the same keys in en and ru', () => {
        expect(keys(ruCommercialPolicies).sort()).toEqual(keys(enCommercialPolicies).sort());
    });
});
