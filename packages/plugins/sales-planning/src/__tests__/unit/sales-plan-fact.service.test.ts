import { describe, expect, it, vi } from 'vitest';

import { SalesPlanFactService } from '../../sales-plan-fact.service';

const line = (
    id: number,
    parentLineId: number | null,
    kind: string,
    subjectId: string,
    amount: number,
): Record<string, unknown> => ({
    id,
    parentLineId,
    kind,
    subjectId,
    metric: 'turnover',
    amount,
});

function make(
    inScope: number[],
    limited: boolean,
): { service: SalesPlanFactService; orders: { query: ReturnType<typeof vi.fn> } } {
    const shown = [
        line(1, null, 'department', 'dept', 1000),
        line(2, 1, 'manager', 'mgr-1', 500),
        line(3, 1, 'manager', 'mgr-2', 400),
    ];
    const orders = {
        query: vi.fn(async () => ({
            state: 'OK',
            limitedToVisibleCustomers: limited,
            rows: [{ dimensionId: 'mgr-1', currency: 'RUB', turnover: '123.45' }],
        })),
    };
    const service = new SalesPlanFactService(
        {
            getRepository: () => ({
                findOneByOrFail: async () => ({
                    periodStart: '2026-12-01',
                    periodEnd: '2026-12-31',
                }),
            }),
        } as never,
        { metrics: async () => [{ code: 'turnover', factSource: 'turnover' }] } as never,
        {
            visibleLines: async () => ({
                version: { planId: 1, basis: 'orders' },
                shown,
                visibility: { inScope: new Set(inScope), ancestors: new Set([1]) },
            }),
        } as never,
        orders as never,
        {} as never,
    );
    return { service, orders };
}

const ctx = {} as never;

describe('salesPlanFact', () => {
    it('gives a department line shown only as a total no fact and no gap', async () => {
        const { service } = make([2], true);
        const { rows } = await service.fact(ctx, 1, null, true);
        expect(rows).toEqual([
            expect.objectContaining({ lineId: '1', plan: 1000, fact: null, gap: null }),
        ]);
    });

    it('has no fact for a manager the limited analytics answer left out, never zero', async () => {
        const { service } = make([1, 2, 3], true);
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(rows.find(r => r.lineId === '2')).toMatchObject({ fact: 12_345, gap: 12_345 - 500 });
        expect(rows.find(r => r.lineId === '3')).toMatchObject({ fact: null, gap: null });
    });

    it('counts a missing key as zero only when the answer covered everything', async () => {
        const { service } = make([1, 2, 3], false);
        const { rows } = await service.fact(ctx, 1, 1, true);
        expect(rows.find(r => r.lineId === '3')).toMatchObject({ fact: 0 });
    });

    it('asks for nothing and answers null facts without the analytics right', async () => {
        const { service, orders } = make([1, 2, 3], false);
        const { rows } = await service.fact(ctx, 1, null, false);
        expect(orders.query).not.toHaveBeenCalled();
        expect(rows.every(r => r.fact === null)).toBe(true);
    });
});
