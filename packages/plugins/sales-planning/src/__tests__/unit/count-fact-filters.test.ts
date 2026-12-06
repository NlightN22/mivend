import { describe, expect, it } from 'vitest';

import { countFilters } from '../../count-fact-filters';
import type { FactFilterPlan } from '../../kpi-rules';
import type { SliceSelection } from '../../territory-range-split';

const plan = (over: Partial<FactFilterPlan> = {}): FactFilterPlan => ({
    manufacturerIds: [],
    organizationIds: [],
    groupFilters: [],
    lineMode: false,
    productRules: null,
    ...over,
});
const groups = { productCategoryIds: [] as string[], customerGroupIds: [] as string[] };
const month = { from: new Date('2026-11-01T00:00:00Z'), to: new Date('2026-12-01T00:00:00Z') };
const part = (over: Partial<SliceSelection> = {}): SliceSelection => ({
    validFrom: new Date('2026-10-01T00:00:00Z'),
    validTo: new Date('2027-01-01T00:00:00Z'),
    include: [{ productIds: ['p1'] } as never],
    exclude: [],
    ...over,
});

describe('countFilters', () => {
    it('maps brand, organization, product group and customer group sets to the criteria', () => {
        const result = countFilters(
            plan({ manufacturerIds: ['b1'], organizationIds: ['o1'] }),
            { productCategoryIds: ['c1'], customerGroupIds: ['g1'] },
            null,
            month,
        );
        expect(result).toMatchObject({
            ok: true,
            filters: {
                manufacturerIds: ['b1'],
                organizationIds: ['o1'],
                productCategoryIds: ['c1'],
                counterpartyGroupIds: ['g1'],
                productIds: [],
            },
        });
    });

    it('maps a single include condition and single-list excludes of the month selection', () => {
        const result = countFilters(
            plan(),
            groups,
            [
                part({
                    include: [{ manufacturerIds: ['b2'], productCategoryIds: ['c2'] } as never],
                    exclude: [
                        { productIds: ['x1'] } as never,
                        { manufacturerIds: ['b9'] } as never,
                    ],
                }),
            ],
            month,
        );
        expect(result).toMatchObject({
            ok: true,
            filters: {
                manufacturerIds: ['b2'],
                productCategoryIds: ['c2'],
                excludeProductIds: ['x1'],
                excludeManufacturerIds: ['b9'],
            },
        });
    });

    it.each([
        [
            'several include alternatives',
            part({ include: [{ productIds: ['a'] }, { manufacturerIds: ['b'] }] as never }),
        ],
        [
            'a compound exclude',
            part({ exclude: [{ productIds: ['a'], manufacturerIds: ['b'] }] as never }),
        ],
        [
            'an exclude with property filters',
            part({ exclude: [{ propertyFilters: [{ propertyId: 'x' }] }] as never }),
        ],
        ['rules that change inside the month', part({ validTo: new Date('2026-11-15T00:00:00Z') })],
        ['a month the rules do not cover', part({ validFrom: new Date('2026-11-10T00:00:00Z') })],
    ])('has no figure for %s', (_name, selection) => {
        expect(countFilters(plan(), groups, [selection], month)).toEqual({
            ok: false,
            reason: 'unsupported filter',
        });
    });

    it('has no figure when the rule and the brand set name the same list', () => {
        const result = countFilters(
            plan({ manufacturerIds: ['b1'] }),
            groups,
            [part({ include: [{ manufacturerIds: ['b2'] }] as never })],
            month,
        );
        expect(result.ok).toBe(false);
    });
});
