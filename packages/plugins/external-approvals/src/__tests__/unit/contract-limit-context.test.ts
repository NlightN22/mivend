import { describe, expect, it } from 'vitest';

import { buildLimitContext } from '../../contract-limit/contract-limit-context';
import type { LimitContextSources } from '../../contract-limit/contract-limit-context';

const base: LimitContextSources = {
    currency: 'RUB',
    quality: {
        currentDebt: 300,
        overdueAmount: 50,
        overdueCount: 2,
        oldestOverdueDays: 9,
        turnover12m: 12000,
        averageCheck: 400,
        onTimePaymentShare: null,
        averagePaymentDelayDays: null,
    },
    metrics: {
        currency: 'RUB',
        salesLast30DaysMinor: 150000,
        salesPrev30DaysMinor: 100000,
        saleDocumentsLast12Months: 30,
    },
    openDeferred: 100,
    poolLimit: 1000,
    series: null,
};

describe('limit change context', () => {
    it('carries the approval figures and the limit usage including open deferred orders', () => {
        expect(buildLimitContext(base)).toEqual({
            currency: 'RUB',
            currentDebt: 300,
            overdueAmount: 50,
            overdueCount: 2,
            oldestOverdueDays: 9,
            turnover12m: 12000,
            averageCheck: 400,
            turnoverLast30Days: 1500,
            turnoverPrev30Days: 1000,
            openDeferredOrders: 100,
            currentLimit: 1000,
            limitUsedPercent: 40,
            turnoverSeries: null,
        });
    });

    it('keeps a missing limit and a missing sales history null, never zero', () => {
        const r = buildLimitContext({
            ...base,
            poolLimit: 0,
            metrics: { ...base.metrics, saleDocumentsLast12Months: 0 },
        });
        expect(r.currentLimit).toBeNull();
        expect(r.limitUsedPercent).toBeNull();
        expect(r.averageCheck).toBeNull();
        expect(r.turnover12m).toBe(12000);
    });

    it('leaves the dynamics out when the metrics are in another currency', () => {
        const r = buildLimitContext({ ...base, metrics: { ...base.metrics, currency: 'USD' } });
        expect(r.turnoverLast30Days).toBeNull();
        expect(r.turnoverPrev30Days).toBeNull();
        expect(r.turnover12m).toBeNull();
        expect(r.averageCheck).toBeNull();
    });

    it('leaves open deferred orders and the usage percent null when they are in another currency', () => {
        const r = buildLimitContext({ ...base, openDeferred: null });
        expect(r.openDeferredOrders).toBeNull();
        expect(r.limitUsedPercent).toBeNull();
        expect(r.currentLimit).toBe(1000);
    });

    it('shows usage above 100 percent as it is', () => {
        expect(buildLimitContext({ ...base, poolLimit: 200 }).limitUsedPercent).toBe(200);
    });

    it('turns the series amounts into numbers and keeps an unavailable series null', () => {
        const series = [{ month: '2026-11-01', amount: '1200.50', orderCount: null }];
        expect(buildLimitContext({ ...base, series }).turnoverSeries).toEqual([
            { month: '2026-11-01', amount: 1200.5, orderCount: null },
        ]);
        expect(buildLimitContext(base).turnoverSeries).toBeNull();
    });
});
