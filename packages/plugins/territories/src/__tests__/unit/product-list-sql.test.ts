import { describe, expect, it } from 'vitest';

import { normalizeBrandArgs } from '../../product/manufacturer-lookup.service';
import { MAX_LIST_TAKE, normalizePaging, productListSql } from '../../product/product-list-sql';
import { SqlParams } from '../../product/product-rule-sql';

describe('normalizePaging', () => {
    it('caps the page and clamps the offset', () => {
        expect(normalizePaging({ take: 5000, skip: -4 })).toEqual({
            search: '',
            skip: 0,
            take: MAX_LIST_TAKE,
        });
        expect(normalizePaging({}).take).toBe(MAX_LIST_TAKE);
    });

    it('refuses a search shorter than three characters and trims', () => {
        expect(() => normalizePaging({ search: 'ab' })).toThrow(/at least 3/);
        expect(normalizePaging({ search: '  bolt ' }).search).toBe('bolt');
    });
});

describe('productListSql', () => {
    it('binds the search, the offset and the limit and bounds the count', () => {
        const params = new SqlParams();
        const { page, count } = productListSql('x AS (SELECT 1)', params, {
            search: 'Bolt',
            skip: 10,
            take: 20,
        });
        expect(params.values).toEqual(['bolt', 10, 20]);
        expect(page).toMatch(/OFFSET \$1 LIMIT \$2|OFFSET \$2 LIMIT \$3/);
        expect(page).not.toContain('Bolt');
        expect(count).toMatch(/LIMIT 10001\) c/);
    });
});

describe('productListSql parameter lists', () => {
    const highest = (sql: string): number =>
        Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map(m => Number(m[1])));

    it.each([{ search: 'Bolt' }, { search: '' }])(
        'gives the count query exactly the placeholders it uses ($search)',
        ({ search }) => {
            const params = new SqlParams();
            params.add(1);
            params.add('2026-12-01');
            const sql = productListSql('x AS (SELECT $1, $2)', params, {
                search,
                skip: 0,
                take: 20,
            });
            expect(highest(sql.count)).toBe(sql.countParamCount);
            expect(highest(sql.page)).toBe(params.values.length);
            expect(sql.countParamCount).toBeLessThan(params.values.length);
        },
    );
});

describe('normalizeBrandArgs', () => {
    it('keeps valid distinct ids, caps them and the page', () => {
        const ids = Array.from({ length: 300 }, (_, i) => i + 1);
        const out = normalizeBrandArgs({ ids: [...ids, '2', 'x', -1], take: 999, search: ' Ma ' });
        expect(out.ids).toHaveLength(200);
        expect(out.take).toBe(50);
        expect(out.search).toBe('ma');
    });
});
