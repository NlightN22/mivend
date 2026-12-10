import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OverdueDaysAdapter } from '@mivend/plugin-deferred-payment';
import { CounterpartyMetricsService, SettlementShopService } from '@mivend/plugin-settlement';

import type { CounterpartyMetrics } from '@mivend/plugin-settlement';
import type { CreditQuality } from './contract-limit-body';

const MAX_OVERDUE_DOCUMENTS = 500;

// Built only from figures mivend already holds; payment-discipline figures have no source yet and stay null.
@Injectable()
export class CreditQualityService {
    constructor(
        private readonly metrics: CounterpartyMetricsService,
        private readonly overdue: OverdueDaysAdapter,
        private readonly shop: SettlementShopService,
    ) {}

    async forCounterparty(
        ctx: RequestContext,
        counterpartyId: number,
        currency: string,
    ): Promise<CreditQuality> {
        return (await this.withMetrics(ctx, counterpartyId, currency)).quality;
    }

    async withMetrics(
        ctx: RequestContext,
        counterpartyId: number,
        currency: string,
    ): Promise<{ quality: CreditQuality; metrics: CounterpartyMetrics }> {
        const id = String(counterpartyId);
        const m = await this.metrics.metrics(ctx, id);
        const picture = await this.overdue.pictureFor(ctx, id, currency);
        const documents =
            picture.amountKopecks > 0
                ? (await this.shop.overdueDocuments(ctx, id, MAX_OVERDUE_DOCUMENTS)).filter(
                      d => d.currency === currency,
                  )
                : [];
        const balance = m.balances.find(b => b.currency === currency)?.amountMinor ?? 0;
        const sameCurrency = m.currency === currency;
        const quality = {
            currentDebt: Math.max(0, balance) / 100,
            overdueAmount: picture.amountKopecks / 100,
            overdueCount: documents.length,
            oldestOverdueDays: picture.amountKopecks > 0 ? picture.days : 0,
            turnover12m: sameCurrency ? m.salesLast12MonthsMinor / 100 : 0,
            averageCheck:
                sameCurrency && m.averageCheckMinor !== null ? m.averageCheckMinor / 100 : 0,
            onTimePaymentShare: null,
            averagePaymentDelayDays: null,
        };
        return { quality, metrics: m };
    }
}
