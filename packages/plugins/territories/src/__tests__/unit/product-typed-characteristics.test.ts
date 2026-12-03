import { describe, expect, it } from 'vitest';

import {
    filterConditionSql,
    PRODUCT_MANUFACTURER_COLUMN,
    SqlParams,
} from '../../product/product-rule-sql';
import { normalizeFilter } from '../../product/product-rule-validation';
import {
    normalizeTyped,
    TYPED_VALUE_TABLE,
    typedConditionsSql,
} from '../../product/product-typed-characteristics';

describe('typed characteristic conditions', () => {
    it('normalizes text, number and boolean entries and trims text', () => {
        expect(
            normalizeTyped([
                { key: ' Volume ', kind: 'number', min: 4, max: 20 },
                { key: 'Origin', kind: 'text', contains: '  imp ' },
                { key: 'Seasonal', kind: 'boolean', value: false },
            ]),
        ).toEqual([
            { key: 'Volume', kind: 'number', min: 4, max: 20 },
            { key: 'Origin', kind: 'text', contains: 'imp' },
            { key: 'Seasonal', kind: 'boolean', value: false },
        ]);
    });

    it('refuses what the search service refuses', () => {
        const bad = [
            { key: '', kind: 'text', contains: 'x' },
            { key: 'a', kind: 'text', contains: '' },
            { key: 'a', kind: 'text', contains: 'x'.repeat(201) },
            { key: 'a', kind: 'number' },
            { key: 'a', kind: 'number', min: 5, max: 1 },
            { key: 'a', kind: 'boolean' },
            { key: 'a', kind: 'exact', contains: 'x' },
        ];
        for (const entry of bad) {
            expect(() => normalizeTyped([entry as never]), JSON.stringify(entry)).toThrow();
        }
        const many = Array.from({ length: 51 }, (_, i) => ({
            key: `k${i}`,
            kind: 'boolean' as const,
            value: true,
        }));
        expect(() => normalizeTyped(many)).toThrow();
    });

    it('keeps a rule with only a typed condition valid', () => {
        expect(
            normalizeFilter({ characteristics: [{ key: 'a', kind: 'boolean', value: true }] }),
        ).toEqual({ characteristics: [{ key: 'a', kind: 'boolean', value: true }] });
    });

    it('ORs the entries of one key and ANDs the keys, one EXISTS per key', () => {
        const params = new SqlParams();
        const parts = typedConditionsSql(
            [
                { key: 'Volume', kind: 'number', min: 4 },
                { key: 'Volume', kind: 'number', max: 1 },
                { key: 'Origin', kind: 'text', contains: '50%_off' },
            ],
            params,
        );
        expect(parts).toHaveLength(2);
        expect(parts[0]).toContain(TYPED_VALUE_TABLE);
        expect(parts[0].match(/ OR /g)).toHaveLength(1);
        expect(params.values).toEqual(['Volume', 4, 1, 'Origin', '%50\\%\\_off%']);
    });

    it('adds the typed conditions to the rule filter beside the others', () => {
        const params = new SqlParams();
        const sql = filterConditionSql(
            { manufacturerIds: [3], characteristics: [{ key: 'a', kind: 'boolean', value: true }] },
            params,
        );
        expect(sql).toContain(PRODUCT_MANUFACTURER_COLUMN);
        expect(sql).toContain(`FROM ${TYPED_VALUE_TABLE} tv`);
        expect(params.values).toContain('a');
    });
});
