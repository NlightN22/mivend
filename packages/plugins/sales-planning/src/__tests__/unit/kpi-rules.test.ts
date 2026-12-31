import { describe, expect, it } from 'vitest';

import {
    MAX_PLAN_MONTHS,
    assertCode,
    generateCode,
    resolveCode,
    assertWindow,
    factSegments,
    isMonthEnd,
    isMonthStart,
    membersInMonth,
    monthBounds,
    monthsOf,
    overlaps,
    planFactFilters,
    salesSliceNeedsLines,
    type FactSegment,
} from '../../kpi-rules';
import type { FrozenKpi, FrozenSet, SliceDimension } from '../../types';

const kpi = (setCodes: string[], factSource: string | null = 'turnover'): FrozenKpi => ({
    name: 'KPI',
    unit: 'money',
    additive: true,
    factSource,
    definitionVersion: 1,
    filters: setCodes.map(setCode => ({ setCode })),
});
const frozen = (dimension: SliceDimension, runs: FrozenSet['runs']): FrozenSet => ({
    dimension,
    name: 'Set',
    runs,
});
const run = (from: string, to: string, members: string[]): FrozenSet['runs'][number] => ({
    from,
    to,
    members,
});
const segment = (members: Record<string, string[]>): FactSegment => ({
    from: '2026-12-01',
    to: '2026-12-31',
    members,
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
});

describe('frozen sets and fact segments', () => {
    const sets = {
        a: frozen('brand', [
            run('2026-11', '2026-12', ['x']),
            run('2027-01', '2027-01', ['y']),
            run('2027-02', '2027-03', ['x']),
        ]),
        b: frozen('customerGroup', [run('2026-11', '2027-03', ['7'])]),
    };

    it('finds the members of a month in the run that holds it', () => {
        expect(membersInMonth(sets.a, '2026-12')).toEqual(['x']);
        expect(membersInMonth(sets.a, '2027-01')).toEqual(['y']);
        expect(membersInMonth(sets.a, '2028-01')).toEqual([]);
        expect(membersInMonth(undefined, '2026-12')).toEqual([]);
    });

    it('makes one call per run of months with the same members, cut by the plan period at its ends', () => {
        expect(factSegments(kpi(['a']), sets, '2026-11-15', '2027-03-31')).toEqual([
            { from: '2026-11-15', to: '2026-12-31', members: { a: ['x'] } },
            { from: '2027-01-01', to: '2027-01-31', members: { a: ['y'] } },
            { from: '2027-02-01', to: '2027-03-31', members: { a: ['x'] } },
        ]);
    });

    it('splits where any set of the KPI changes and uses one call for a KPI without filters', () => {
        expect(factSegments(kpi(['a', 'b']), sets, '2026-12-01', '2027-01-31')).toHaveLength(2);
        expect(factSegments(kpi([]), sets, '2026-11-15', '2026-12-31')).toEqual([
            { from: '2026-11-15', to: '2026-12-31', members: {} },
        ]);
    });
});

describe('planFactFilters', () => {
    it('sends brands, organizations and groups of an order KPI, in line mode when a product slice is set', () => {
        const all = {
            b: frozen('brand', []),
            o: frozen('organization', []),
            c: frozen('customerGroup', []),
            p: frozen('productGroup', []),
        };
        const verdict = planFactFilters(
            kpi(['b', 'o', 'c', 'p']),
            all,
            'orders',
            segment({ b: ['m1'], o: ['o1'], c: ['7'], p: ['3'] }),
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
                productRules: null,
            },
        });
    });

    it('keeps the plain turnover when only customer or organization slices are set', () => {
        const sets = { c: frozen('customerGroup', []) };
        expect(planFactFilters(kpi(['c']), sets, 'orders', segment({ c: ['7'] }))).toMatchObject({
            ok: true,
            plan: { lineMode: false },
        });
        expect(planFactFilters(kpi([]), {}, 'sales', segment({}))).toMatchObject({ ok: true });
    });

    it('supports the customer group and the brand on the sales basis, no price types at all', () => {
        expect(
            planFactFilters(
                kpi(['c']),
                { c: frozen('customerGroup', []) },
                'sales',
                segment({ c: ['7'] }),
            ),
        ).toMatchObject({ ok: true });
        expect(
            planFactFilters(
                kpi(['b']),
                { b: frozen('brand', []) },
                'sales',
                segment({ b: ['m1', 'm2'] }),
            ),
        ).toMatchObject({ ok: true, plan: { manufacturerIds: ['m1', 'm2'], lineMode: true } });
        for (const dimension of ['productGroup', 'organization'] as const) {
            expect(
                planFactFilters(
                    kpi(['s']),
                    { s: frozen(dimension, []) },
                    'sales',
                    segment({ s: ['x'] }),
                ),
            ).toEqual({ ok: false, reason: 'unsupported filter' });
        }
        expect(
            planFactFilters(
                kpi(['s']),
                { s: frozen('priceType', []) },
                'orders',
                segment({ s: ['w'] }),
            ),
        ).toEqual({ ok: false, reason: 'unsupported filter' });
    });

    it('reads brand, product group and organization slices of a sales KPI over lines, with the customer group', () => {
        const sets = {
            b: frozen('brand', []),
            o: frozen('organization', []),
            p: frozen('productGroup', []),
            c: frozen('customerGroup', []),
        };
        const members = { b: ['m1'], o: ['o1', 'o2'], p: ['3'], c: ['7'] };
        expect(salesSliceNeedsLines(kpi(['b', 'o']), sets)).toBe(true);
        expect(salesSliceNeedsLines(kpi(['p']), sets)).toBe(true);
        expect(salesSliceNeedsLines(kpi(['b', 'c']), sets)).toBe(false);
        expect(
            planFactFilters(kpi(['b', 'o', 'p', 'c']), sets, 'sales', segment(members), true),
        ).toEqual({
            ok: true,
            plan: {
                manufacturerIds: ['m1'],
                organizationIds: ['o1', 'o2'],
                groupFilters: [
                    { kind: 'PRODUCT_CATEGORY', ids: ['3'] },
                    { kind: 'CUSTOMER_GROUP', ids: ['7'] },
                ],
                lineMode: true,
                productRules: null,
            },
        });
    });

    it('gives no sales figure for an empty or unknown slice set over lines, and keeps the plain sales call narrow', () => {
        const sets = { o: frozen('organization', []), x: frozen('priceType', []) };
        expect(planFactFilters(kpi(['o']), sets, 'sales', segment({ o: [] }), true)).toEqual({
            ok: false,
            reason: 'empty slice set',
        });
        expect(planFactFilters(kpi(['x']), sets, 'sales', segment({ x: ['w'] }), true)).toEqual({
            ok: false,
            reason: 'unsupported filter',
        });
        expect(planFactFilters(kpi(['o']), sets, 'sales', segment({ o: ['o1'] }))).toEqual({
            ok: false,
            reason: 'unsupported filter',
        });
    });

    it('has no figure for an empty set, a set the snapshot lost or a KPI without a source, never zero', () => {
        const sets = { b: frozen('brand', []) };
        expect(planFactFilters(kpi(['b']), sets, 'orders', segment({ b: [] }))).toEqual({
            ok: false,
            reason: 'empty slice set',
        });
        expect(planFactFilters(kpi(['gone']), sets, 'orders', segment({}))).toEqual({
            ok: false,
            reason: 'unsupported filter',
        });
        expect(planFactFilters(kpi([], null), {}, 'orders', segment({}))).toEqual({
            ok: false,
            reason: 'no fact source',
        });
    });
});

describe('generated codes', () => {
    it('transliterates the name and matches the code shape', () => {
        const code = generateCode('Фокусные бренды, 2026!', () => 0.5);
        expect(code).toMatch(/^fokusnye-brendy-2026-[a-z0-9]{5}$/);
        expect(() => assertCode(code, 'KPI')).not.toThrow();
        expect(generateCode('###', () => 0)).toBe('item-00000');
    });

    it('takes a free generated code, retries a collision and keeps a given code', async () => {
        const taken = new Set<string>();
        const exists = async (c: string): Promise<boolean> => taken.has(c);
        const first = await resolveCode(null, 'Focus', 'KPI', exists);
        taken.add(first);
        expect(await resolveCode('own-code', 'Focus', 'KPI', exists)).toBe('own-code');
        await expect(resolveCode(first, 'Focus', 'KPI', exists)).rejects.toThrow();
        expect(await resolveCode(undefined, 'Focus', 'KPI', exists)).not.toBe(first);
        await expect(resolveCode(null, 'Focus', 'KPI', async () => true)).rejects.toThrow();
    });
});
