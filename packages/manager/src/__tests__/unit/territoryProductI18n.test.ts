import { describe, expect, it } from 'vitest';
import enProduct from '../../i18n/en/territoryProduct';
import ruProduct from '../../i18n/ru/territoryProduct';
import enTerritories from '../../i18n/en/territories';
import ruTerritories from '../../i18n/ru/territories';
import enShell from '../../i18n/en/shell';
import ruShell from '../../i18n/ru/shell';
import { VIOLATION_STATUSES, VIOLATION_TYPES } from '../../api/territoryProductCoverage';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe.each([
    ['territoryProduct', enProduct, ruProduct],
    ['territories', enTerritories, ruTerritories],
    ['shell', enShell, ruShell],
])('%s catalogue', (_name, en, ru) => {
    it('has the same keys in en and ru', () => {
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});

describe('violation labels', () => {
    it.each([
        ['en', enProduct],
        ['ru', ruProduct],
    ])('translates every type and status code in %s', (_lang, catalogue) => {
        for (const type of VIOLATION_TYPES) {
            expect(catalogue.productCoverage.types[type]).toBeTruthy();
        }
        for (const status of VIOLATION_STATUSES) {
            expect(catalogue.productCoverage.statuses[status]).toBeTruthy();
        }
    });
});
