import { describe, expect, it } from 'vitest';

import {
    type DatedVersion,
    cloneScopeRules,
    resolvedRows,
    validateScopeRules,
    versionAt,
} from '../../product-scope/product-scope-rules';

describe('validateScopeRules', () => {
    it('builds the territory rule filter of one kind per row and sorts the ids', () => {
        const rules = validateScopeRules([
            { exclude: false, kind: 'brand', ids: ['3', 1] },
            { exclude: false, kind: 'category', ids: [7] },
            { exclude: true, kind: 'sku', ids: ['9'] },
        ]);
        expect(rules).toEqual([
            { exclude: false, kind: 'brand', filter: { manufacturerIds: [1, 3] } },
            { exclude: false, kind: 'category', filter: { collectionIds: [7] } },
            { exclude: true, kind: 'sku', filter: { productIds: [9] } },
        ]);
    });

    it('refuses an empty row, a bad id, an unknown kind and a scope with no include row', () => {
        expect(() => validateScopeRules([{ exclude: false, kind: 'brand', ids: [] }])).toThrow();
        expect(() => validateScopeRules([{ exclude: false, kind: 'sku', ids: [0] }])).toThrow();
        expect(() =>
            validateScopeRules([{ exclude: false, kind: 'color' as never, ids: [1] }]),
        ).toThrow(/PRODUCT_SCOPE|invalid|needs/i);
        expect(() => validateScopeRules([{ exclude: true, kind: 'sku', ids: [1] }])).toThrow();
        expect(() => validateScopeRules([])).toThrow();
    });
});

describe('cloneScopeRules', () => {
    it('copies the rows so a draft never shares them with the published version', () => {
        const source = validateScopeRules([{ exclude: false, kind: 'brand', ids: [1] }]);
        const copy = cloneScopeRules(source);
        expect(copy).toEqual(source);
        copy[0].filter.manufacturerIds!.push(2);
        expect(source[0].filter.manufacturerIds).toEqual([1]);
    });
});

describe('versionAt', () => {
    const v = (
        version: number,
        state: string,
        from: string | null,
        to: string | null,
    ): DatedVersion => ({
        version,
        state,
        validFrom: from,
        validTo: to,
    });
    const all = [
        v(1, 'retired', '2026-01-01', '2026-03-01'),
        v(2, 'retired', '2026-03-01', '2026-03-01'),
        v(3, 'published', '2026-03-01', null),
        v(4, 'draft', null, null),
    ];

    it('picks the version whose period holds the day, end exclusive', () => {
        expect(versionAt(all, '2026-02-28')?.version).toBe(1);
        expect(versionAt(all, '2026-03-01')?.version).toBe(3);
        expect(versionAt(all, '2027-01-01')?.version).toBe(3);
    });

    it('answers nothing before the first publication and never a draft', () => {
        expect(versionAt(all, '2025-12-31')).toBeNull();
        expect(versionAt([v(1, 'draft', null, null)], '2026-06-01')).toBeNull();
    });
});

describe('resolvedRows', () => {
    it('gives rows the shared evaluation reads, dated by the version period', () => {
        const rules = validateScopeRules([{ exclude: false, kind: 'brand', ids: [1] }]);
        const out = resolvedRows(
            's',
            { version: 2, validFrom: '2026-03-01', validTo: null },
            rules,
        );
        expect(out.rules[0]).toEqual({
            exclude: false,
            kind: 'brand',
            validFrom: '2026-03-01',
            validTo: null,
            filter: { manufacturerIds: [1] },
        });
    });
});
