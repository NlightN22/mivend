import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { SalesClientTotalsService } from '../../sales-analytics/sales-client-totals.service';
import type { SalesAmount, SalesTurnoverRow } from '../../sales-analytics/sales-metrics.types';

const ctx = {} as RequestContext;
const period = { from: new Date('2026-11-03T00:00:00Z'), to: new Date('2026-12-03T00:00:00Z') };
const amount = (value: string, count = 0): SalesAmount => ({
    amount: value,
    amountExcludingVatBasis: '0.00',
    documentCount: count,
    documentsWithoutAmount: 0,
});
const row = (currency: string, net: string, count: number): SalesTurnoverRow => ({
    periodStart: null,
    dimensionId: '',
    currency,
    sales: amount(net, count),
    returns: amount('0.00'),
    corrections: amount('0.00'),
    netSales: amount(net, count),
});
const codes: Record<string, string> = { 'rub-id': 'RUB', '643': 'RUB', 'usd-id': 'USD' };

function build(getSalesTurnover: ReturnType<typeof vi.fn>): SalesClientTotalsService {
    return new SalesClientTotalsService(
        { getSalesTurnover } as never,
        {
            resolver: async () => (v: string) => codes[v] ?? v,
        } as never,
    );
}

describe('SalesClientTotalsService', () => {
    it('asks for one counterparty without grouping and sums RUB rows only', async () => {
        const get = vi.fn(async () => ({
            rows: [row('rub-id', '100.10', 2), row('643', '50.00', 1), row('usd-id', '999.00', 9)],
            correctionsWithoutEffect: 0,
            unresolvedCurrencies: ['xxx'],
        }));
        const totals = await build(get).forCounterparty(ctx, 'counterparty-erp-1', period);
        expect(totals).toEqual({ netSalesRub: '150.10', realizationCount: 3 });
        expect(get).toHaveBeenCalledWith(
            expect.objectContaining({
                counterpartyIds: ['counterparty-erp-1'],
                dimension: 'NONE',
                granularity: 'NONE',
                ...period,
            }),
        );
    });

    it('answers zero when the client has no RUB sales, null when the call fails', async () => {
        const empty = vi.fn(async () => ({
            rows: [],
            correctionsWithoutEffect: 0,
            unresolvedCurrencies: [],
        }));
        expect(await build(empty).forCounterparty(ctx, 'c', period)).toEqual({
            netSalesRub: '0.00',
            realizationCount: 0,
        });
        const down = vi.fn(async () => {
            throw new Error('unavailable');
        });
        expect(await build(down).forCounterparty(ctx, 'c', period)).toBeNull();
    });

    it('reads net sales per counterparty and currency in chunks of 500, null when a call fails', async () => {
        const get = vi.fn(async (request: { counterpartyIds: string[] }) => ({
            rows: request.counterpartyIds.slice(0, 1).map(id => ({
                ...row('rub-id', '10.00', 1),
                dimensionId: id,
            })),
            correctionsWithoutEffect: 0,
            unresolvedCurrencies: [],
        }));
        const ids = Array.from({ length: 501 }, (_, i) => `c${i}`);
        const result = await build(get).netByCounterparty(ctx, ids, period);
        expect(get).toHaveBeenCalledTimes(2);
        expect(get).toHaveBeenCalledWith(expect.objectContaining({ dimension: 'COUNTERPARTY' }));
        expect(result).toEqual([
            { counterpartyErpId: 'c0', currency: 'RUB', amount: '10.00' },
            { counterpartyErpId: 'c500', currency: 'RUB', amount: '10.00' },
        ]);
        const failing = vi.fn(async () => {
            throw new Error('down');
        });
        expect(await build(failing).netByCounterparty(ctx, ['c'], period)).toBeNull();
    });
});
