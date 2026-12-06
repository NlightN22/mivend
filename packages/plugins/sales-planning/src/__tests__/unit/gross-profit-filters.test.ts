import { describe, expect, it } from 'vitest';

import { grossProfitFilters } from '../../gross-profit-filters';
import type { FactFilterPlan } from '../../kpi-rules';

const plan = (over: Partial<FactFilterPlan> = {}): FactFilterPlan => ({
    manufacturerIds: [],
    organizationIds: ['o1'],
    groupFilters: [],
    lineMode: true,
    productRules: null,
    ...over,
});
type Part = Parameters<typeof grossProfitFilters>[3];
const part = (include: object[], exclude: object[] = []): Part => ({ include, exclude }) as Part;

describe('grossProfitFilters', () => {
    it('carries the KPI filters when there is no selection', () => {
        const out = grossProfitFilters(plan({ manufacturerIds: ['b1'] }), ['g1'], ['k1'], null);
        expect(out).toMatchObject({
            ok: true,
            filters: {
                manufacturerIds: ['b1'],
                productCategoryIds: ['k1'],
                counterpartyGroupIds: ['g1'],
                organizationIds: ['o1'],
            },
        });
    });

    it('maps one include condition to the product lists and property filters', () => {
        const filters = [{ propertyId: 'p', valueIds: ['v'] }];
        const out = grossProfitFilters(
            plan(),
            [],
            [],
            part(
                [{ productIds: ['a'], propertyFilters: filters }],
                [{ productIds: ['x'] }, { manufacturerIds: ['m'] }],
            ),
        );
        expect(out).toMatchObject({
            ok: true,
            filters: {
                productIds: ['a'],
                propertyFilters: filters,
                excludeProductIds: ['x'],
                excludeManufacturerIds: ['m'],
            },
        });
    });

    it('unions several pure product-id includes', () => {
        const out = grossProfitFilters(
            plan(),
            [],
            [],
            part([{ productIds: ['a'] }, { productIds: ['b'] }]),
        );
        expect(out).toMatchObject({ ok: true, filters: { productIds: ['a', 'b'] } });
    });

    it.each([
        ['two mixed includes', part([{ manufacturerIds: ['a'] }, { productIds: ['b'] }])],
        ['a list the KPI also sets', part([{ manufacturerIds: ['a'] }])],
        [
            'an exclude with two lists',
            part([{ productIds: ['a'] }], [{ productIds: ['x'], manufacturerIds: ['m'] }]),
        ],
        [
            'an exclude with a property',
            part(
                [{ productIds: ['a'] }],
                [{ propertyFilters: [{ propertyId: 'p', valueIds: ['v'] }] }],
            ),
        ],
    ])('refuses %s instead of sending a wider request', (_name, selection) => {
        expect(grossProfitFilters(plan({ manufacturerIds: ['b1'] }), [], [], selection).ok).toBe(
            false,
        );
    });
});
