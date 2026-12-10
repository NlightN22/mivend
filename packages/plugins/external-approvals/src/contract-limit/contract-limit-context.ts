import type { TurnoverMonth } from '@mivend/plugin-analytics';
import type { CounterpartyMetrics } from '@mivend/plugin-settlement';

import type { CreditQuality } from './contract-limit-body';

export interface LimitChangeContext {
    currency: string;
    currentDebt: number | null;
    overdueAmount: number | null;
    overdueCount: number | null;
    oldestOverdueDays: number | null;
    turnover12m: number | null;
    averageCheck: number | null;
    turnoverLast30Days: number | null;
    turnoverPrev30Days: number | null;
    openDeferredOrders: number | null;
    currentLimit: number | null;
    limitUsedPercent: number | null;
    turnoverSeries: LimitTurnoverMonth[] | null;
}

export interface LimitTurnoverMonth {
    month: string;
    amount: number;
    orderCount: number | null;
}

export interface LimitContextSources {
    currency: string;
    quality: CreditQuality;
    metrics: Pick<
        CounterpartyMetrics,
        'currency' | 'salesLast30DaysMinor' | 'salesPrev30DaysMinor' | 'saleDocumentsLast12Months'
    >;
    openDeferred: number | null;
    poolLimit: number;
    series: readonly TurnoverMonth[] | null;
}

// A figure with no source is null, never zero; the same figures the approval carries.
export function buildLimitContext(s: LimitContextSources): LimitChangeContext {
    const sameCurrency = s.metrics.currency === s.currency;
    const sold = sameCurrency && s.metrics.saleDocumentsLast12Months > 0;
    const limited = s.poolLimit > 0;
    return {
        currency: s.currency,
        currentDebt: s.quality.currentDebt,
        overdueAmount: s.quality.overdueAmount,
        overdueCount: s.quality.overdueCount,
        oldestOverdueDays: s.quality.oldestOverdueDays,
        turnover12m: sameCurrency ? s.quality.turnover12m : null,
        averageCheck: sold ? s.quality.averageCheck : null,
        turnoverLast30Days: sameCurrency ? s.metrics.salesLast30DaysMinor / 100 : null,
        turnoverPrev30Days: sameCurrency ? s.metrics.salesPrev30DaysMinor / 100 : null,
        openDeferredOrders: s.openDeferred,
        currentLimit: limited ? s.poolLimit : null,
        limitUsedPercent:
            limited && s.openDeferred !== null
                ? Math.round(((s.quality.currentDebt + s.openDeferred) / s.poolLimit) * 100)
                : null,
        turnoverSeries:
            s.series?.map(m => ({
                month: m.month,
                amount: Number(m.amount),
                orderCount: m.orderCount,
            })) ?? null,
    };
}
