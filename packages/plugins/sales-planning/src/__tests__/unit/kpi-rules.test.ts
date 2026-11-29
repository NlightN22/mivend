import { describe, expect, it } from 'vitest';

import {
    MAX_PLAN_MONTHS,
    assertCode,
    factSegments,
    monthBounds,
    monthsOf,
    assertWindow,
    isMonthEnd,
    isMonthStart,
    overlaps,
    planFactFilters,
} from '../../kpi-rules';
import type { FrozenKpi } from '../../types';

const kpi = (filters: FrozenKpi['filters'], factSource: string | null = 'turnover'): FrozenKpi => ({
    name: 'KPI',
    unit: 'money',
    additive: true,
    factSource,
    definitionVersion: 1,
    filters,
});
const set = (
    dimension: FrozenKpi['filters'][number]['dimension'],
    members: string[],
): FrozenKpi['filters'][number] => ({
    dimension,
    setCode: `${dimension}-set`,
    setName: 'Set',
    months: [{ month: '2026-12', members }],
});

describe('month rules', () => {
    it('knows the first and the last day of a month', () => {
        expect(isMonthStart('2026-12-01')).toBe(true);
        expect(isMonthStart('2026-12-02')).toBe(false);
        expect(isMonthEnd('2026-12-31')).toBe(true);
        expect(isMonthEnd('2026-02-28')).toBe(true);
        expect(isMonthEnd('2024-02-28')).toBe(false);
        expect(isMonthEnd('2024-02-29')).toBe(true);
        expect(isMonthEnd('not a day')).toBe(false);
    });

    it('overlaps a plan period like a calendar window, open ends included', () => {
        expect(overlaps('2026-12-01', '2026-12-31', '2026-12-01', '2026-12-31')).toBe(true);
        expect(overlaps('2026-12-01', null, '2027-03-01', '2027-03-31')).toBe(true);
        expect(overlaps('2026-12-01', '2026-12-31', '2027-01-01', '2027-01-31')).toBe(false);
        expect(overlaps(null, '2026-11-30', '2026-12-01', '2026-12-31')).toBe(false);
    });

    it('refuses a window that ends before it starts and a malformed code', () => {
        expect(() => assertWindow('2026-12-31', '2026-12-01')).toThrow();
        expect(() => assertWindow(null, null)).not.toThrow();
        expect(() => assertCode('Focus Brands', 'KPI')).toThrow();
        expect(() => assertCode('focus-brands', 'KPI')).not.toThrow();
    });
});

describe('planFactFilters', () => {
    it('sends brands, organizations and groups of an order KPI, in line mode when a product slice is set', () => {
        const verdict = planFactFilters(
            kpi([
                set('brand', ['m1']),
                set('organization', ['o1']),
                set('customerGroup', ['7']),
                set('productGroup', ['3']),
            ]),
            'orders',
            '2026-12',
        );
        expect(verdict).toEqual({
            ok: true,
            plan: {
                manufacturerIds: ['m1'],
                organizationIds: ['o1'],
                groupFilters: [
                    { kind: 'CUSTOMER_GROUP', ids: ['7'] },
                    { kind: 'PRODUCT_CATEGORY', ids: ['3'] },
                ],
                lineMode: true,
            },
        });
    });

    it('keeps the plain turnover when only customer or organization slices are set', () => {
        const verdict = planFactFilters(kpi([set('customerGroup', ['7'])]), 'orders', '2026-12');
        expect(verdict).toMatchObject({ ok: true, plan: { lineMode: false } });
        expect(planFactFilters(kpi([]), 'sales', '2026-12')).toMatchObject({ ok: true });
    });

    it('supports only the customer group on the sales basis and no price types at all', () => {
        expect(
            planFactFilters(kpi([set('customerGroup', ['7'])]), 'sales', '2026-12'),
        ).toMatchObject({
            ok: true,
        });
        for (const dimension of ['brand', 'productGroup', 'organization'] as const) {
            expect(planFactFilters(kpi([set(dimension, ['x'])]), 'sales', '2026-12')).toEqual({
                ok: false,
                reason: 'unsupported filter',
            });
        }
        expect(
            planFactFilters(kpi([set('priceType', ['wholesale'])]), 'orders', '2026-12'),
        ).toEqual({
            ok: false,
            reason: 'unsupported filter',
        });
    });

    it('has no figure for an empty set or a KPI without a source, never zero', () => {
        expect(planFactFilters(kpi([set('brand', [])]), 'orders', '2026-12')).toEqual({
            ok: false,
            reason: 'empty slice set',
        });
        expect(planFactFilters(kpi([], null), 'orders', '2026-12')).toEqual({
            ok: false,
            reason: 'no fact source',
        });
    });
});

describe('months of a plan', () => {
    it('lists the calendar months a period touches and their bounds', () => {
        expect(monthsOf('2026-12-01', '2026-12-31')).toEqual(['2026-12']);
        expect(monthsOf('2026-11-15', '2027-02-10')).toEqual([
            '2026-11',
            '2026-12',
            '2027-01',
            '2027-02',
        ]);
        expect(monthsOf('2026-01-01', '2026-12-31')).toHaveLength(12);
        expect(monthsOf('2020-01-01', '2030-12-31').length).toBeGreaterThan(MAX_PLAN_MONTHS);
        expect(monthBounds('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    });

    it('cuts the fact calls by month, with the plan period at the ends, and uses one call for a KPI without filters', () => {
        const filter = {
            dimension: 'brand' as const,
            setCode: 's',
            setName: 'S',
            months: [
                { month: '2026-11', members: ['a'] },
                { month: '2026-12', members: ['b'] },
            ],
        };
        expect(factSegments(kpi([filter]), '2026-11-15', '2026-12-31')).toEqual([
            { month: '2026-11', from: '2026-11-15', to: '2026-11-30' },
            { month: '2026-12', from: '2026-12-01', to: '2026-12-31' },
        ]);
        expect(factSegments(kpi([]), '2026-11-15', '2026-12-31')).toEqual([
            { month: null, from: '2026-11-15', to: '2026-12-31' },
        ]);
    });

    it('asks a month with the members of that month only', () => {
        const filter = {
            dimension: 'brand' as const,
            setCode: 's',
            setName: 'S',
            months: [
                { month: '2026-12', members: ['a'] },
                { month: '2027-01', members: ['b'] },
                { month: '2027-02', members: [] },
            ],
        };
        expect(planFactFilters(kpi([filter]), 'orders', '2026-12')).toMatchObject({
            ok: true,
            plan: { manufacturerIds: ['a'] },
        });
        expect(planFactFilters(kpi([filter]), 'orders', '2027-01')).toMatchObject({
            ok: true,
            plan: { manufacturerIds: ['b'] },
        });
        expect(planFactFilters(kpi([filter]), 'orders', '2027-02')).toEqual({
            ok: false,
            reason: 'empty slice set',
        });
    });
});
