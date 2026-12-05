import { describe, expect, it, vi } from 'vitest';
import {
    activeRules,
    effectiveRangeCte,
    filterConditionSql,
    SqlParams,
    type ProductRuleRow,
} from 'shared';

import { countedPairSql, CONTROL_RANGE, finalRangeCte } from '../../product/product-rule-sql';

const rule = (over: Partial<ProductRuleRow>): ProductRuleRow => ({
    exclude: false,
    validFrom: '2026-01-01',
    validTo: null,
    filter: { manufacturerIds: [1] },
    ...over,
});

describe('filterConditionSql', () => {
    it('binds every value as a parameter and never inlines client text', () => {
        const params = new SqlParams();
        const sql = filterConditionSql(
            {
                collectionIds: [1],
                manufacturerIds: [2],
                properties: [[3], [4, 5]],
                namePart: "x'; DROP TABLE product; --",
                productIds: [6],
            },
            params,
        );
        expect(sql).not.toContain('DROP');
        expect(params.values).toEqual([[1], [2], [3], [4, 5], "x'; DROP TABLE product; --", [6]]);
    });

    it('ands the properties and the dimensions', () => {
        const sql = filterConditionSql(
            { properties: [[1], [2]], namePart: 'abc' },
            new SqlParams(),
        );
        expect(sql.match(/product_facet_values_facet_value/g)).toHaveLength(2);
        expect(sql).toContain('strpos(lower(pt."name")');
    });
});

describe('effectiveRangeCte', () => {
    it('drops the rules that ended before the day and clips the start', () => {
        const rows = [
            rule({ validTo: '2026-03-01' }),
            rule({ validFrom: '2025-01-01' }),
            rule({ validFrom: '2026-09-01' }),
        ];
        expect(activeRules(rows, '2026-06-01').map(r => r.validFrom)).toEqual([
            '2026-06-01',
            '2026-09-01',
        ]);
    });

    it('yields an empty range for no rules and subtracts the excluded periods', () => {
        const none = effectiveRangeCte([], '2026-01-01', new SqlParams());
        expect(none).toContain('WHERE false');
        const both = effectiveRangeCte(
            [rule({}), rule({ exclude: true })],
            '2026-01-01',
            new SqlParams(),
        );
        expect(both).toContain("inc.mr - COALESCE(exc.mr, '{}'::datemultirange)");
        expect(both).toContain('range_agg(rng)');
    });
});

describe('countedPairSql', () => {
    it('counts only pairs that are open or end after today', () => {
        vi.stubEnv('TZ', 'Etc/GMT-7');
        vi.useFakeTimers({ now: new Date('2026-03-10T20:00:00Z') });
        expect(countedPairSql('q')).toBe(
            `(q."validTo" IS NULL OR q."validTo" > '2026-03-11'::date)`,
        );
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });
});

describe('finalRangeCte', () => {
    it('reads the territory range by default and the channel control range on request', () => {
        expect(finalRangeCte('$1', '$2')).toContain(
            'territory_product_range" WHERE "territoryId" = $1'.replace('range"', 'range'),
        );
        const control = finalRangeCte('$1', '$2', CONTROL_RANGE);
        expect(control).toContain('FROM territory_product_control_range WHERE "channelId" = $1');
        expect(control).not.toContain('territoryId');
    });
});
