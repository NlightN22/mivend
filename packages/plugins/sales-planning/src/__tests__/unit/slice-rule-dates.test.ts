import { describe, expect, it } from 'vitest';

import { frozenSetIds } from '../../kpi-rules';
import { assertRuleDay, sliceRuleDates } from '../../slice-rule-dates';

describe('sliceRuleDates', () => {
    it('lets a first definition start in any month, also after only void rules', () => {
        const dates = sliceRuleDates(
            [{ validFrom: '2027-03-01', validTo: '2027-03-01' }],
            '2026-12-05',
        );
        expect(dates).toEqual({ earliestStart: null, defaultStart: '2026-12-01' });
        expect(assertRuleDay('2024-01-01', dates)).toBe('2024-01-01');
    });

    it('starts a later change after the current month, across a year end', () => {
        const dates = sliceRuleDates([{ validFrom: '2026-01-01', validTo: null }], '2026-12-31');
        expect(dates).toEqual({ earliestStart: '2027-01-01', defaultStart: '2027-01-01' });
        expect(() => assertRuleDay('2026-12-01', dates)).toThrow(/are kept/);
    });
});

describe('frozenSetIds', () => {
    it('counts member ids and the ids named by frozen rules', () => {
        expect(
            frozenSetIds({
                m: {
                    dimension: 'brand',
                    name: 'm',
                    runs: [{ from: 'a', to: 'b', members: ['1', '2'] }],
                },
                p: {
                    dimension: 'product',
                    name: 'p',
                    runs: [],
                    rules: [
                        {
                            uuid: 'u',
                            exclude: false,
                            validFrom: '2026-01-01',
                            validTo: null,
                            filter: {
                                productIds: [1, 2, 3],
                                properties: [[4], [5]],
                                namePart: 'abc',
                            },
                        },
                    ],
                },
            }),
        ).toBe(7);
    });
});
