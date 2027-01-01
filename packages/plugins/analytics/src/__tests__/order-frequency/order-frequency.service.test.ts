import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { OrderFrequencyService } from '../../order-frequency/order-frequency.service';

const ctx = {} as RequestContext;
const input = {
    counterpartyErpIds: ['c1', 'c2'],
    allCounterparties: false,
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2027-01-01T00:00:00Z'),
};
const row = (id: string, orders: number): Record<string, unknown> => ({
    dimensionId: id,
    currency: '643',
    orderCount: orders,
    ordersWithoutAmount: 0,
    amount: '10.00',
    averageCheck: '5.00',
    medianIntervalDays: null,
    intervalCount: 0,
});

const make = (client: object): OrderFrequencyService =>
    new OrderFrequencyService(
        client as never,
        { resolver: async () => (c: string) => (c === '643' ? 'RUB' : c) } as never,
        {
            findVisiblePage: async (_c: unknown, o: { erpIds: string[] }) => ({
                items: o.erpIds
                    .filter(id => id !== 'c9')
                    .map((id, i) => ({
                        id: i + 1,
                        erpId: id,
                        shortName: `N ${id}`,
                        legalName: 'L',
                    })),
            }),
        } as never,
    );

describe('OrderFrequencyService', () => {
    it('asks nothing when no customer is visible', async () => {
        const client = { getOrderFrequency: vi.fn() };
        const card = await make(client).query(ctx, { ...input, counterpartyErpIds: [] });
        expect(card).toMatchObject({ state: 'OK', customers: [], cut: false });
        expect(client.getOrderFrequency).not.toHaveBeenCalled();
    });

    it('sends the scope ids and one row more than the limit, flags the cut, leaves an unseen partner unnamed', async () => {
        const client = {
            getOrderFrequency: vi
                .fn()
                .mockResolvedValue([row('c1', 3), row('c9', 2), row('c2', 1)]),
        };
        const card = await make(client).query(ctx, { ...input, limit: 2 });
        expect(client.getOrderFrequency.mock.calls[0][0]).toMatchObject({
            customerIds: ['c1', 'c2'],
            limit: 3,
        });
        expect(card.cut).toBe(true);
        expect(card.customers.map(c => c.name)).toEqual(['N c1', null]);
        expect(card.customers[0].currencies[0].currency).toBe('RUB');
    });

    it('uses one set per customer beyond the filter ceiling', async () => {
        const ids = Array.from({ length: 1001 }, (_, i) => `k${i}`);
        const client = { getOrderFrequency: vi.fn().mockResolvedValue([]) };
        await make(client).query(ctx, { ...input, counterpartyErpIds: ids });
        const sent = client.getOrderFrequency.mock.calls[0][0];
        expect(sent.customerIds).toEqual([]);
        expect(sent.counterpartySets).toHaveLength(1001);
    });

    it('names the failure states and does not cache them', async () => {
        const client = {
            getOrderFrequency: vi
                .fn()
                .mockRejectedValueOnce(new OrderMetricsError('NOT_CONFIGURED', 'x'))
                .mockRejectedValueOnce(new OrderMetricsError('TIMEOUT', 'x'))
                .mockRejectedValueOnce(new OrderMetricsError('TOO_LARGE', 'x'))
                .mockResolvedValue([]),
        };
        const service = make(client);
        expect((await service.query(ctx, input)).state).toBe('NOT_CONFIGURED');
        expect((await service.query(ctx, input)).state).toBe('UNAVAILABLE');
        expect((await service.query(ctx, input)).state).toBe('TOO_LARGE');
        expect((await service.query(ctx, input)).state).toBe('OK');
    });

    it('refuses an empty period', async () => {
        await expect(make({}).query(ctx, { ...input, to: input.from })).rejects.toThrow('empty');
    });
});
