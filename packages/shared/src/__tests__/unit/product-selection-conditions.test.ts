import { describe, expect, it } from 'vitest';

import {
    MAX_IDS_PER_CONDITION_LIST,
    mergeConditions,
    rulePeriods,
} from '../../product-selection/analytics-conditions';

describe('analytics conditions of product rules', () => {
    it('cuts a period at rule starts and ends and joins days with the same rules', () => {
        const rule = (validFrom: string, validTo: string | null) => ({
            exclude: false,
            validFrom,
            validTo,
            filter: {},
        });
        expect(
            rulePeriods(
                [
                    rule('2026-01-01', null),
                    rule('2026-03-01', '2026-04-01'),
                    rule('2027-01-01', null),
                ],
                '2026-02-01',
                '2026-06-01',
            ),
        ).toEqual([
            { from: '2026-02-01', to: '2026-03-01', rules: [0] },
            { from: '2026-03-01', to: '2026-04-01', rules: [0, 1] },
            { from: '2026-04-01', to: '2026-06-01', rules: [0] },
        ]);
    });

    it('unites single lists of one kind, keeps compound conditions and splits long id lists', () => {
        const merged = mergeConditions([
            { manufacturerIds: ['b'] },
            { manufacturerIds: ['a', 'b'] },
            { manufacturerIds: ['a'], productIds: ['p'] },
            {
                productIds: Array.from(
                    { length: MAX_IDS_PER_CONDITION_LIST + 1 },
                    (_, i) => `${i}`,
                ),
            },
        ]);
        expect(merged[0]).toEqual({ manufacturerIds: ['a'], productIds: ['p'] });
        expect(merged[1]).toEqual({ manufacturerIds: ['a', 'b'] });
        expect(merged.slice(2).map(c => c.productIds?.length)).toEqual([10_000, 1]);
    });
});
