import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { fillMonths, seriesWindow } from '../../client-turnover/client-turnover-series';
import { ClientTurnoverSeriesService } from '../../client-turnover/client-turnover-series.service';
import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import type { OrderSlicesRequest, SliceTurnoverRow } from '../../order-slices/order-slices.types';
import { MAX_CALLS_PER_READ } from '../../order-slices/order-slices.types';

const ctx = {} as RequestContext;
const now = new Date('2026-12-10T12:00:00Z');
const row = (month: string, amount: string, currency = 'RUB'): SliceTurnoverRow => ({
    sliceId: 'c1',
    periodStart: new Date(`${month}T00:00:00Z`),
    currency,
    orderCount: 3,
    productQuantity: '1.000',
    productAmount: amount,
    linesWithoutAmount: 0,
});

function setup(
    result: SliceTurnoverRow[] | Error,
    groups: string[][] = [['org-1']],
): {
    service: ClientTurnoverSeriesService;
    call: ReturnType<typeof vi.fn<(r: OrderSlicesRequest) => Promise<SliceTurnoverRow[]>>>;
} {
    const call = vi.fn(async (_r: OrderSlicesRequest) => {
        if (result instanceof Error) throw result;
        return result;
    });
    const service = new ClientTurnoverSeriesService(
        { getOrderTurnoverBySlices: call } as never,
        { resolver: async () => (v: string) => v } as never,
        { groups: async () => groups } as never,
    );
    return { service, call };
}

describe('turnover series window', () => {
    it('is the last 12 calendar months, oldest first, ending with the current one', () => {
        const w = seriesWindow(now);
        expect(w.months).toHaveLength(12);
        expect(w.months[0]).toBe('2026-01-01');
        expect(w.months[11]).toBe('2026-12-01');
        expect(w.from.toISOString()).toBe('2026-01-01T00:00:00.000Z');
        expect(w.to.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    });

    it('crosses the year border', () => {
        const w = seriesWindow(new Date('2026-02-28T23:00:00Z'));
        expect(w.months[0]).toBe('2025-03-01');
        expect(w.months[11]).toBe('2026-02-01');
    });
});

describe('fillMonths', () => {
    const months = seriesWindow(now).months;

    it('puts zero in a month without a row and adds rows of one month', () => {
        const out = fillMonths(
            months,
            [row('2026-03-01', '10.50'), row('2026-03-01', '0.25')],
            'RUB',
        );
        expect(out.find(m => m.month === '2026-03-01')?.amount).toBe('10.75');
        expect(out.find(m => m.month === '2026-04-01')?.amount).toBe('0.00');
    });

    it('never adds or shows amounts of another currency', () => {
        const out = fillMonths(months, [row('2026-03-01', '99.00', 'USD')], 'RUB');
        expect(out.every(m => m.amount === '0.00')).toBe(true);
    });
});

describe('client turnover series service', () => {
    it('asks for sales by month of one counterparty slice, UTC, exclusive end', async () => {
        const { service, call } = setup([row('2026-12-01', '5.00')]);
        const out = await service.forCounterparty(ctx, 'c1', 'RUB', now);
        expect(call).toHaveBeenCalledTimes(1);
        expect(call.mock.calls[0][0]).toEqual({
            basis: 'SALES',
            from: new Date('2026-01-01T00:00:00Z'),
            to: new Date('2027-01-01T00:00:00Z'),
            granularity: 'MONTH',
            timeZone: '',
            organizationIds: ['org-1'],
            slices: [{ sliceId: 'c1', customerIds: ['c1'], condition: {} }],
        });
        expect(out).toHaveLength(12);
        expect(out?.[11].amount).toBe('5.00');
    });

    it('sums the organization groups of one month', async () => {
        const { service, call } = setup([row('2026-12-01', '5.00')], [['a'], ['b']]);
        const out = await service.forCounterparty(ctx, 'c1', 'RUB', now);
        expect(call).toHaveBeenCalledTimes(2);
        expect(out?.[11].amount).toBe('10.00');
    });

    it('answers null, never zeros, when analytics fails', async () => {
        const { service } = setup(new OrderMetricsError('UNAVAILABLE', 'down'));
        expect(await service.forCounterparty(ctx, 'c1', 'RUB', now)).toBeNull();
    });

    it('answers null without calling analytics when the groups exceed the call budget', async () => {
        const groups = Array.from({ length: MAX_CALLS_PER_READ + 1 }, (_, i) => [`org-${i}`]);
        const { service, call } = setup([row('2026-12-01', '5.00')], groups);
        expect(await service.forCounterparty(ctx, 'c1', 'RUB', now)).toBeNull();
        expect(call).not.toHaveBeenCalled();
    });

    it('answers null when the counterparty sold only in another currency', async () => {
        const { service } = setup([row('2026-12-01', '5.00', 'USD')]);
        expect(await service.forCounterparty(ctx, 'c1', 'RUB', now)).toBeNull();
    });

    it('keeps the contract-currency months when other currencies are mixed in', async () => {
        const { service } = setup([row('2026-12-01', '5.00'), row('2026-11-01', '9.00', 'USD')]);
        const out = await service.forCounterparty(ctx, 'c1', 'RUB', now);
        expect(out?.[11].amount).toBe('5.00');
        expect(out?.[10].amount).toBe('0.00');
    });

    it('answers zeros when analytics returns no rows at all', async () => {
        const { service } = setup([]);
        const out = await service.forCounterparty(ctx, 'c1', 'RUB', now);
        expect(out?.every(m => m.amount === '0.00')).toBe(true);
    });
});
