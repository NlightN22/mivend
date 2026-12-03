import { UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import { OrderSliceAnalyticsService } from '../../order-slices/order-slice-analytics.service';
import type { OrderSliceAnalyticsInput } from '../../order-slices/order-slice-analytics.service';
import type { SliceTurnoverRow } from '../../order-slices/order-slices.types';

const ctx = {} as RequestContext;
const getOrderTurnoverBySlices = vi.fn();
const visibleCustomerErpIds = vi.fn();
const service = new OrderSliceAnalyticsService(
    { getOrderTurnoverBySlices } as never,
    { visibleCustomerErpIds } as never,
    { resolver: async () => (v: string) => v } as never,
);

const row = (sliceId: string, amount: string): SliceTurnoverRow => ({
    sliceId,
    periodStart: null,
    currency: 'RUB',
    orderCount: 1,
    productQuantity: '1.000',
    productAmount: amount,
    linesWithoutAmount: 0,
});
const input = (
    slices: Array<{ sliceId: string; customerIds: string[] }>,
): OrderSliceAnalyticsInput => ({
    from: new Date('2026-01-01T00:00:00Z'),
    to: new Date('2026-02-01T00:00:00Z'),
    slices,
});

beforeEach(() => {
    getOrderTurnoverBySlices.mockReset();
    visibleCustomerErpIds.mockReset().mockResolvedValue(null);
});

describe('OrderSliceAnalyticsService', () => {
    it('splits 170 slices into calls of at most 80 and merges the rows', async () => {
        getOrderTurnoverBySlices.mockImplementation(
            async (req: { slices: Array<{ sliceId: string }> }) =>
                req.slices.map(s => row(s.sliceId, '10.00')),
        );
        const slices = Array.from({ length: 170 }, (_, i) => ({
            sliceId: `s${i}`,
            customerIds: ['c1'],
        }));
        const result = await service.query(ctx, input(slices));
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(3);
        expect(result.state).toBe('OK');
        expect(result.rows.map(r => r.sliceId)).toEqual(slices.map(s => s.sliceId));
    });

    it('sums the chunks of one big slice exactly and echoes the caller id', async () => {
        getOrderTurnoverBySlices.mockImplementation(
            async (req: { slices: Array<{ sliceId: string }> }) =>
                req.slices.map(s => row(s.sliceId, '0.10')),
        );
        const customerIds = Array.from({ length: 25_000 }, (_, i) => `c${i}`);
        const result = await service.query(ctx, input([{ sliceId: 'big', customerIds }]));
        expect(result.rows).toHaveLength(1);
        expect(result.rows[0]).toMatchObject({
            sliceId: 'big',
            productAmount: '0.30',
            orderCount: 3,
        });
    });

    it('cuts the customers to the visible ones and drops a slice with none', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c1']);
        getOrderTurnoverBySlices.mockResolvedValue([]);
        const result = await service.query(
            ctx,
            input([
                { sliceId: 'a', customerIds: ['c1', 'c2'] },
                { sliceId: 'b', customerIds: ['c2'] },
            ]),
        );
        const sent = getOrderTurnoverBySlices.mock.calls[0][0].slices;
        expect(sent).toHaveLength(1);
        expect(sent[0].customerIds).toEqual(['c1']);
        expect(result.limitedToVisibleCustomers).toBe(true);
    });

    it('retries ABORTED a bounded number of times', async () => {
        const aborted = new OrderMetricsError('ABORTED', 'x');
        getOrderTurnoverBySlices
            .mockRejectedValueOnce(aborted)
            .mockResolvedValueOnce([row('a', '1.00')]);
        const ok = await service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }]));
        expect(ok.state).toBe('OK');
        getOrderTurnoverBySlices.mockReset().mockRejectedValue(aborted);
        const failed = await service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }]));
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(3);
        expect(failed.state).toBe('UNAVAILABLE');
    });

    it('maps the errors to states and never returns part of the rows', async () => {
        getOrderTurnoverBySlices
            .mockResolvedValueOnce(Array.from({ length: 1 }, () => row('s0', '1.00')))
            .mockRejectedValueOnce(new OrderMetricsError('TOO_LARGE', 'x'));
        const slices = Array.from({ length: 100 }, (_, i) => ({
            sliceId: `s${i}`,
            customerIds: ['c1'],
        }));
        const result = await service.query(ctx, input(slices));
        expect(result).toEqual({ state: 'TOO_LARGE', rows: [], limitedToVisibleCustomers: false });
        getOrderTurnoverBySlices
            .mockReset()
            .mockRejectedValue(new OrderMetricsError('NOT_CONFIGURED', 'x'));
        expect(
            (await service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }]))).state,
        ).toBe('NOT_CONFIGURED');
        getOrderTurnoverBySlices
            .mockReset()
            .mockRejectedValue(new OrderMetricsError('INVALID_ARGUMENT', 'x'));
        await expect(
            service.query(ctx, input([{ sliceId: 'a', customerIds: ['c1'] }])),
        ).rejects.toThrow(UserInputError);
    });

    it('rejects duplicate slice ids', async () => {
        await expect(
            service.query(
                ctx,
                input([
                    { sliceId: 'a', customerIds: ['c1'] },
                    { sliceId: 'a', customerIds: ['c2'] },
                ]),
            ),
        ).rejects.toThrow(UserInputError);
    });

    it('spends one shared call budget over several queries and answers too large past it', async () => {
        getOrderTurnoverBySlices.mockResolvedValue([]);
        const budget = { remaining: 2, exceeded: false };
        const one = (): OrderSliceAnalyticsInput => input([{ sliceId: 'a', customerIds: ['c1'] }]);
        expect((await service.query(ctx, { ...one(), budget })).state).toBe('OK');
        expect((await service.query(ctx, { ...one(), budget })).state).toBe('OK');
        const third = await service.query(ctx, { ...one(), budget });
        expect(third).toEqual({ state: 'TOO_LARGE', rows: [], limitedToVisibleCustomers: false });
        expect(budget.exceeded).toBe(true);
        expect(getOrderTurnoverBySlices).toHaveBeenCalledTimes(2);
    });

    it('reads the visible customers once for a shared scope', async () => {
        visibleCustomerErpIds.mockResolvedValue(['c1']);
        getOrderTurnoverBySlices.mockResolvedValue([]);
        const scope = await service.visibleScope(ctx);
        for (let i = 0; i < 3; i += 1) {
            await service.query(ctx, { ...input([{ sliceId: 'a', customerIds: ['c1'] }]), scope });
        }
        expect(visibleCustomerErpIds).toHaveBeenCalledTimes(1);
    });
});
