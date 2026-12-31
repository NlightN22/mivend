import { describe, expect, it, vi } from 'vitest';

import { SalesPlanFactService } from '../../sales-plan-fact.service';
import type { PlanBasis } from '../../types';

const P1 = '00000000-0000-4000-8000-000000000001';
const U1 = `${P1}|c1`;
const LINKS = new Map([[U1, [{ from: '2026-01-01', to: null }]]]);
const lines = [
    { id: 1, parentLineId: null, kind: 'department', subjectId: 'd', metric: 'k', amount: 0 },
    { id: 2, parentLineId: 1, kind: 'manager', subjectId: 'm', metric: 'k', amount: 0 },
    { id: 3, parentLineId: 2, kind: 'partner', subjectId: P1, metric: 'k', amount: 40 },
];
const set = (dimension: string) => ({
    dimension,
    name: dimension,
    runs: [{ from: '2026-01', to: '2026-12', members: ['x1'] }],
});
const table = { values: new Map([[U1, 100]]), complete: true, currency: 'RUB' };

function make(basis: PlanBasis, dimensions: string[]) {
    const snapshot = {
        kpis: {
            k: {
                name: 'K',
                unit: 'money',
                additive: true,
                factSource: 'turnover',
                definitionVersion: 1,
                filters: dimensions.map(d => ({ setCode: d })),
            },
        },
        sets: Object.fromEntries(dimensions.map(d => [d, set(d)])),
    };
    const fetch = vi.fn(async () => table);
    const fetchSplit = vi.fn(async () => table);
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                    territoryId: null,
                }),
            }),
        } as never,
        {
            visibleLines: async () => ({
                version: { id: 1, planId: 1, basis, snapshot },
                shown: lines,
            }),
        } as never,
        { fetch, fetchSplit } as never,
        { rangesFor: async () => ({ mode: 'primary', rows: [], membership: LINKS }) } as never,
        { pending: async () => [] } as never,
        { windows: async () => null } as never,
        { membership: async () => LINKS } as never,
        {} as never,
        {} as never,
        {} as never,
    );
    const read = (): Promise<unknown> => service.fact({} as never, 1, null, true, [1, 2, 3]);
    return { read, fetch, fetchSplit };
}

describe('sales basis slice filters reach the slices call', () => {
    it.each([
        ['organization', { organizationIds: ['x1'], groupFilters: [] }],
        [
            'productGroup',
            { organizationIds: [], groupFilters: [{ kind: 'PRODUCT_CATEGORY', ids: ['x1'] }] },
        ],
    ])('reads a %s set over lines on SALES', async (dimension, expected) => {
        const { read, fetch, fetchSplit } = make('sales', [dimension]);
        await read();
        expect(fetch).not.toHaveBeenCalled();
        expect(fetchSplit).toHaveBeenCalled();
        const [, line] = fetchSplit.mock.calls[0] as unknown as [
            unknown,
            { basis: string; filters: object },
        ];
        expect(line.basis).toBe('sales');
        expect(line.filters).toMatchObject(expected);
    });

    it('keeps a brand-only sales KPI on the plain sales call', async () => {
        const { read, fetch, fetchSplit } = make('sales', ['brand']);
        await read();
        expect(fetchSplit).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalled();
    });

    it('keeps an orders-basis organization KPI on the plain call', async () => {
        const { read, fetch, fetchSplit } = make('orders', ['organization']);
        await read();
        expect(fetchSplit).not.toHaveBeenCalled();
        expect(fetch).toHaveBeenCalled();
    });
});
