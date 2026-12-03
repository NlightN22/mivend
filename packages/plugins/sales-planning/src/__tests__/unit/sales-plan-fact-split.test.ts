import { describe, expect, it, vi } from 'vitest';

import { SalesPlanFactService } from '../../sales-plan-fact.service';
import type { TerritoryRanges } from '../../territory-range-rows.service';

const line = (id: number, parent: number | null, kind: string, subject: string): object => ({
    id,
    parentLineId: parent,
    kind,
    subjectId: subject,
    metric: 'turnover',
    amount: 0,
});
const shown = [
    line(1, null, 'department', 'dept'),
    line(2, 1, 'head', 'head-1'),
    line(3, 2, 'manager', 'mgr-1'),
    line(4, 3, 'customer', 'c1'),
    line(5, 3, 'customer', 'c2'),
];

function make(ranges: TerritoryRanges | null, basis: 'orders' | 'sales' = 'orders') {
    const fetch = vi.fn(async (_c: unknown, _b: unknown, by: string) => ({
        values: new Map(
            by === 'customer'
                ? [
                      ['c1', 100],
                      ['c2', 50],
                  ]
                : [['mgr-1', 500]],
        ),
        complete: true,
        currency: 'RUB',
    }));
    const fetchSplit = vi.fn(async () => ({
        values: new Map([['c1', 70]]),
        complete: true,
        currency: 'RUB',
    }));
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                    territoryId: 9,
                }),
            }),
        } as never,
        {
            visibleLines: async () => ({
                version: {
                    planId: 1,
                    basis,
                    snapshot: {
                        kpis: {
                            turnover: {
                                name: 't',
                                unit: 'money',
                                additive: true,
                                factSource: 'turnover',
                                definitionVersion: 1,
                                filters: [],
                            },
                        },
                        sets: {},
                    },
                },
                shown,
            }),
        } as never,
        { fetch, fetchSplit } as never,
        { rangesFor: async () => ranges } as never,
    );
    return { service, fetch, fetchSplit };
}

const ranges = (mode: 'primary' | 'product'): TerritoryRanges => ({
    mode,
    rows: [{ customerErpId: 'c1', productErpId: 'p1', validFrom: '2026-01-01', validTo: null }],
});
const ctx = {} as never;
const fact = async (s: ReturnType<typeof make>) =>
    new Map((await s.service.fact(ctx, 1, 3, true)).rows.map(r => [r.lineId, r]));

describe('territory plan fact by product range', () => {
    it('keeps the plain path when no member has a product range', async () => {
        const s = make(null);
        const rows = await fact(s);
        expect(s.fetchSplit).not.toHaveBeenCalled();
        expect(rows.get('4')?.fact).toBe(100);
    });

    it('a primary plan takes the split figure for the cut customer and the plain one for the rest', async () => {
        const s = make(ranges('primary'));
        const rows = await fact(s);
        expect(rows.get('4')?.fact).toBe(70);
        expect(rows.get('5')?.fact).toBe(50);
        expect(s.fetchSplit).toHaveBeenCalledWith(
            ctx,
            'primary',
            expect.anything(),
            expect.anything(),
            expect.any(Map),
        );
    });

    it('a product plan reads only the split and counts the others as zero', async () => {
        const s = make(ranges('product'));
        const rows = await fact(s);
        expect(rows.get('4')?.fact).toBe(70);
        expect(rows.get('5')?.fact).toBe(0);
        expect(s.fetch.mock.calls.every(call => call[2] === 'manager')).toBe(true);
    });

    it('the sales basis has no split: no figure and an explicit reason, no fake', async () => {
        const rows = await fact(make(ranges('primary'), 'sales'));
        expect(rows.get('4')).toMatchObject({ fact: null, unavailableReason: 'unsupported split' });
    });

    it('no figure when the slices answer is unavailable', async () => {
        const s = make(ranges('primary'));
        s.fetchSplit.mockResolvedValue(null as never);
        expect((await fact(s)).get('4')).toMatchObject({
            fact: null,
            unavailableReason: 'analytics unavailable',
        });
    });
});
