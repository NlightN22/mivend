import { beforeEach, describe, expect, it, vi } from 'vitest';

import { salesWindows } from '../../kpi-product-selection';
import { SalesPlanFactService } from '../../sales-plan-fact.service';
import { withSelection, type SplitSlice } from '../../territory-range-split';
import type { PlanBasis } from '../../types';

const compile = vi.hoisted(() => vi.fn());
vi.mock('shared', async original => ({
    ...(await original<typeof import('shared')>()),
    compileSelection: compile,
}));

const P1 = '00000000-0000-4000-8000-000000000001';
const U1 = `${P1}|c1`;
const LINKS = new Map([[U1, [{ from: '2026-01-01', to: null }]]]);

const lines = [
    { id: 1, parentLineId: null, kind: 'department', subjectId: 'd', metric: 'k', amount: 0 },
    { id: 2, parentLineId: 1, kind: 'manager', subjectId: 'm', metric: 'k', amount: 0 },
    { id: 3, parentLineId: 2, kind: 'partner', subjectId: P1, metric: 'k', amount: 40 },
];
const snapshot = {
    kpis: {
        k: {
            name: 'K',
            unit: 'money',
            additive: true,
            factSource: 'turnover',
            definitionVersion: 1,
            filters: [{ setCode: 'p' }],
        },
    },
    sets: {
        p: {
            dimension: 'product',
            name: 'P',
            runs: [],
            rules: [
                {
                    uuid: 'u',
                    exclude: false,
                    validFrom: '2026-01-01',
                    validTo: null,
                    filter: { manufacturerIds: [1] },
                },
            ],
        },
    },
};
const table = { values: new Map([[U1, 100]]), complete: true, currency: 'RUB' };

function make(basis: PlanBasis, territory: boolean, period = ['2026-12-01', '2026-12-31']) {
    const fetch = vi.fn();
    const fetchSplit = vi.fn(async (_ctx: unknown, line: { managers?: unknown }) => ({
        ...table,
        ...(line.managers
            ? { managers: { values: new Map([['m', 500]]), complete: true, currency: 'RUB' } }
            : {}),
    }));
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: period[0],
                    periodEnd: period[1],
                    territoryId: territory ? 9 : null,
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
    const read = async (ids: number[]) =>
        (await service.fact({} as never, 1, null, true, ids)).rows;
    return { read, fetch, fetchSplit };
}

beforeEach(() => {
    compile.mockReset().mockResolvedValue({
        state: 'OK',
        periods: [
            {
                from: '2026-12-01',
                to: '2027-01-01',
                include: [{ manufacturerIds: ['m'] }],
                exclude: [],
            },
        ],
    });
});

describe('fact of a KPI with product rules', () => {
    it('counts a manager line over all the manager customers, the department as its managers', async () => {
        const { read, fetch, fetchSplit } = make('orders', false);
        const rows = await read([1, 2, 3]);
        expect(fetch).not.toHaveBeenCalled();
        expect(fetchSplit).toHaveBeenCalledTimes(1);
        expect(fetchSplit.mock.calls[0][1].managers).toEqual(['m']);
        expect(rows.map(r => [r.fact, r.unavailableReason])).toEqual([
            [500, null],
            [500, null],
            [100, null],
        ]);
        expect(rows[2].linesWithoutVat).toBe(false);
    });

    it('sums a territory plan from its customers, on the sales basis as revenue without VAT', async () => {
        const { read, fetch } = make('sales', true);
        const rows = await read([1, 2, 3]);
        expect(fetch).not.toHaveBeenCalled();
        expect(rows.map(r => [r.fact, r.linesWithoutVat, r.outsideFact])).toEqual([
            [100, true, null],
            [100, true, null],
            [100, true, null],
        ]);
    });

    it('reads a sales period longer than a year in year parts and adds them up', async () => {
        const { read, fetchSplit } = make('sales', true, ['2026-01-01', '2027-06-30']);
        expect((await read([3]))[0].fact).toBe(200);
        expect(fetchSplit).toHaveBeenCalledTimes(2);
    });

    it.each([
        ['EMPTY', 'empty slice set'],
        ['TOO_LARGE', 'fact request too large'],
    ])('asks nothing when the rules compile to %s', async (state, reason) => {
        compile.mockResolvedValue({ state });
        const { read, fetch, fetchSplit } = make('orders', true);
        expect((await read([3]))[0]).toMatchObject({ fact: null, unavailableReason: reason });
        expect(fetch).not.toHaveBeenCalled();
        expect(fetchSplit).not.toHaveBeenCalled();
    });
});

describe('sales windows and selection slices', () => {
    it('cuts a long segment into parts of at most twelve months without gaps', () => {
        const parts = salesWindows({ from: '2026-03-15', to: '2028-03-31', members: {} });
        expect(parts.map(p => [p.from, p.to])).toEqual([
            ['2026-03-15', '2027-02-28'],
            ['2027-03-01', '2028-02-29'],
            ['2028-03-01', '2028-03-31'],
        ]);
    });

    it('narrows every slice to the selection periods it shares days with', () => {
        const day = (d: string): Date => new Date(`${d}T00:00:00Z`);
        const slices: SplitSlice[] = [
            { customer: 'c', kind: 'all', slice: { sliceId: 'a0', customerIds: ['c'] } },
            {
                customer: 'c',
                kind: 'part',
                slice: {
                    sliceId: 'p0',
                    customerIds: ['c'],
                    validFrom: day('2026-02-01'),
                    validTo: day('2026-03-01'),
                },
            },
        ];
        const part = (from: string, to: string) => ({
            validFrom: day(from),
            validTo: day(to),
            include: [{ manufacturerIds: [from] }],
            exclude: [],
        });
        const out = withSelection(slices, [
            part('2026-01-01', '2026-02-01'),
            part('2026-02-01', '2026-04-01'),
        ]);
        expect(out!.map(s => [s.kind, s.slice.sliceId, s.slice.validTo])).toEqual([
            ['all', 'a0.s0', day('2026-02-01')],
            ['all', 'a0.s1', day('2026-04-01')],
            ['part', 'p0.s1', day('2026-03-01')],
        ]);
    });
});
