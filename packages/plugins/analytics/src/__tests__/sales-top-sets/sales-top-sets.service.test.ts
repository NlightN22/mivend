import { describe, expect, it, vi, type Mock } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import type {
    SalesAmount,
    SalesMetricsRequest,
    SalesTurnover,
    SalesTurnoverRow,
} from '../../sales-analytics/sales-metrics.types';
import { SalesTopSetsService } from '../../sales-top-sets/sales-top-sets.service';

const ctx = {} as RequestContext;
const from = new Date('2026-02-01T00:00:00Z');
const to = new Date('2026-05-01T00:00:00Z');
const amount = (value: string): SalesAmount => ({
    amount: value,
    amountExcludingVatBasis: value,
    documentCount: 1,
    documentsWithoutAmount: 0,
});
const row = (
    dimensionId: string,
    currency: string,
    net: string,
    month: string | null,
): SalesTurnoverRow => ({
    periodStart: month ? new Date(`${month}T00:00:00Z`) : null,
    dimensionId,
    currency,
    sales: amount(net),
    returns: amount('0.00'),
    corrections: amount('0.00'),
    netSales: amount(net),
});

interface Setup {
    visible?: string[] | null;
    fail?: Error;
}

function make({ visible = null, fail }: Setup = {}): {
    service: SalesTopSetsService;
    getSalesTurnover: Mock<(request: SalesMetricsRequest) => Promise<SalesTurnover>>;
} {
    const getSalesTurnover = vi.fn(async (request: SalesMetricsRequest) => {
        if (fail) throw fail;
        const ids = (request.counterpartySets ?? []).map(s => s.setId);
        if (request.granularity === 'NONE') {
            return {
                rows: [
                    row('p1', '643', '100.00', null),
                    row('p2', '643', '300.00', null),
                    row('p3', '643', '-5.00', null),
                    row('p4', '978', '7.00', null),
                ].filter(r => ids.includes(r.dimensionId)),
                correctionsWithoutEffect: 0,
                unresolvedCurrencies: [],
            };
        }
        return {
            rows: [
                row('p1', '643', '40.00', '2026-02-01'),
                row('p1', '643', '60.00', '2026-04-01'),
                row('p2', '643', '300.00', '2026-03-01'),
                row('p4', '978', '7.00', '2026-04-01'),
            ].filter(r => ids.includes(r.dimensionId)),
            correctionsWithoutEffect: 0,
            unresolvedCurrencies: [],
        };
    });
    const service = new SalesTopSetsService(
        { getSalesTurnover } as never,
        { resolver: async () => (code: string) => (code === '643' ? 'RUB' : 'EUR') } as never,
        { visibleCustomerErpIds: async () => visible } as never,
    );
    return { service, getSalesTurnover };
}

const sets = [
    { setId: 'p1', counterpartyErpIds: ['c1', 'c2'] },
    { setId: 'p2', counterpartyErpIds: ['c3'] },
    { setId: 'p3', counterpartyErpIds: ['c4'] },
    { setId: 'p4', counterpartyErpIds: ['c5'] },
];
const query = { sets, from, to };

describe('SalesTopSetsService', () => {
    it('ranks sets per currency by net sales and reads the months of the top sets only', async () => {
        const { service, getSalesTurnover } = make();
        const card = await service.query(ctx, query);
        expect(card.state).toBe('OK');
        expect(card.months).toEqual(['2026-02-01', '2026-03-01', '2026-04-01']);
        const rub = card.currencies.find(c => c.currency === 'RUB');
        expect(rub?.rows.map(r => [r.setId, r.rank, r.amount])).toEqual([
            ['p2', 1, '300.00'],
            ['p1', 2, '100.00'],
        ]);
        expect(rub?.rows[1].monthly).toEqual(['40.00', '0.00', '60.00']);
        expect(rub).toMatchObject({ rankedCount: 2, totalAmount: '400.00' });
        expect(card.currencies.find(c => c.currency === 'EUR')?.rows).toHaveLength(1);
        const [whole, monthly] = getSalesTurnover.mock.calls.map(c => c[0]);
        expect([whole.granularity, whole.dimension]).toEqual(['NONE', 'COUNTERPARTY_SET']);
        expect(monthly.granularity).toBe('MONTH');
        expect(monthly.counterpartySets?.map(s => s.setId).sort()).toEqual(['p1', 'p2', 'p4']);
    });

    it('counts only the counterparties the viewer sees and says so', async () => {
        const { service, getSalesTurnover } = make({ visible: ['c1', 'c3'] });
        const card = await service.query(ctx, query);
        expect(card.partiallyVisible).toBe(true);
        const sent = getSalesTurnover.mock.calls[0][0].counterpartySets;
        expect(sent).toEqual([
            { setId: 'p1', counterpartyIds: ['c1'] },
            { setId: 'p2', counterpartyIds: ['c3'] },
        ]);
    });

    it('reads nothing when no set has a visible counterparty, and is not partial when all are visible', async () => {
        const { service, getSalesTurnover } = make({ visible: [] });
        const card = await service.query(ctx, query);
        expect(card).toMatchObject({ state: 'OK', currencies: [], partiallyVisible: true });
        expect(getSalesTurnover).not.toHaveBeenCalled();
        expect((await make().service.query(ctx, query)).partiallyVisible).toBe(false);
    });

    it('shares one pair of reads between identical concurrent requests', async () => {
        const { service, getSalesTurnover } = make();
        await Promise.all([service.query(ctx, query), service.query(ctx, query)]);
        expect(getSalesTurnover).toHaveBeenCalledTimes(2);
    });

    it('answers TOO_LARGE above the set ceiling and for a too large answer', async () => {
        const many = Array.from({ length: 10_001 }, (_, i) => ({
            setId: `p${i}`,
            counterpartyErpIds: [`c${i}`],
        }));
        expect((await make().service.query(ctx, { ...query, sets: many })).state).toBe('TOO_LARGE');
        const { service } = make({ fail: new OrderMetricsError('TOO_LARGE', 'too many') });
        expect((await service.query(ctx, query)).state).toBe('TOO_LARGE');
        const big = make({ fail: new QueryTooLargeError(1) });
        expect((await big.service.query(ctx, query)).state).toBe('TOO_LARGE');
    });

    it('answers UNAVAILABLE and does not keep a failed answer', async () => {
        const { service, getSalesTurnover } = make({
            fail: new OrderMetricsError('UNAVAILABLE', 'down'),
        });
        expect((await service.query(ctx, query)).state).toBe('UNAVAILABLE');
        await service.query(ctx, query);
        expect(getSalesTurnover).toHaveBeenCalledTimes(2);
    });

    it('refuses a window that is not whole months', async () => {
        await expect(
            make().service.query(ctx, { ...query, to: new Date('2026-05-02T00:00:00Z') }),
        ).rejects.toThrow('whole calendar months');
    });
});
