import { Injectable, Logger } from '@nestjs/common';
import { SalesClientTotalsService } from '@mivend/plugin-analytics';
import { ClientProductPurchasesService } from '@mivend/plugin-erp-order';
import type { RequestContext } from '@vendure/core';

import type { FloorFacts } from './floor-facts';
import { isoDate, purchasePeriods } from './floor-purchases';
import type { ClientPeriodFact, LinePurchaseFact } from './floor-purchases';
import { customerUrlFor } from './request-links';
import { loggerCtx } from './types';

export const PURCHASE_LOOKUP_TIMEOUT_MS = 3_000;
export const ANALYTICS_BREAKER_MS = 60_000;
const SQL_TIMEOUT_MS = PURCHASE_LOOKUP_TIMEOUT_MS - 500;

async function within<T>(work: Promise<T>): Promise<T | null> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), PURCHASE_LOOKUP_TIMEOUT_MS);
    });
    try {
        return await Promise.race([
            work.catch((error: unknown) => {
                Logger.warn(`Purchase lookup failed: ${String(error)}`, loggerCtx);
                return null;
            }),
            timeout,
        ]);
    } finally {
        clearTimeout(timer);
    }
}

// A fact that cannot be read in time is left out, never zero; the request is never blocked by it.
@Injectable()
export class FloorPurchasesService {
    // In-memory per process: after one failed analytics call it is skipped for a minute, so an outage costs no wait per order.
    private analyticsOpenUntil = 0;

    constructor(
        private readonly sales: SalesClientTotalsService,
        private readonly purchases: ClientProductPurchasesService,
    ) {}

    async enrich(
        ctx: RequestContext,
        facts: FloorFacts,
        managerPublicUrl: string | undefined,
        now: Date = new Date(),
    ): Promise<FloorFacts> {
        const periods = purchasePeriods(now);
        const [client, lines] = await Promise.all([
            this.clientPeriods(ctx, facts, periods),
            this.lineRows(ctx, facts, periods),
        ]);
        const clientUrl =
            facts.counterpartyId === undefined
                ? undefined
                : customerUrlFor(managerPublicUrl, facts.counterpartyId);
        return {
            ...facts,
            ...(client.length > 0 && {
                clientPurchases: { ...(clientUrl && { clientUrl }), periods: client },
            }),
            lines: facts.lines.map(line => {
                const found = lines?.filter(r => r.productErpId === line.productId);
                if (!found) return line;
                const entries: LinePurchaseFact[] = periods.map(p => {
                    const row = found.find(r => r.period === p.code);
                    return {
                        period: p.code,
                        quantity: row?.quantity ?? 0,
                        amountKopecks: row?.amountMinor ?? 0,
                    };
                });
                return { ...line, purchases: entries };
            }),
        };
    }

    private async clientPeriods(
        ctx: RequestContext,
        facts: FloorFacts,
        periods: ReturnType<typeof purchasePeriods>,
    ): Promise<ClientPeriodFact[]> {
        if (Date.now() < this.analyticsOpenUntil) return [];
        const answers = await Promise.all(
            periods.map(p =>
                within(this.sales.forCounterparty(ctx, facts.counterpartyErpId, p)).then(
                    totals =>
                        totals && {
                            code: p.code,
                            from: isoDate(p.from),
                            to: isoDate(p.to),
                            amount: Number(totals.netSalesRub),
                            ordersCount: totals.realizationCount,
                        },
                ),
            ),
        );
        if (answers.some(a => a === null))
            this.analyticsOpenUntil = Date.now() + ANALYTICS_BREAKER_MS;
        return answers.filter(
            (a): a is ClientPeriodFact => a !== null && Number.isFinite(a.amount) && a.amount >= 0,
        );
    }

    private async lineRows(
        ctx: RequestContext,
        facts: FloorFacts,
        periods: ReturnType<typeof purchasePeriods>,
    ): Promise<Awaited<ReturnType<ClientProductPurchasesService['forProducts']>> | null> {
        const rows = await within(
            this.purchases.forProducts(
                ctx,
                facts.counterpartyErpId,
                [...new Set(facts.lines.map(l => l.productId))],
                periods,
                periods[0].to,
                SQL_TIMEOUT_MS,
            ),
        );
        if (rows === null)
            Logger.warn('Line purchases unavailable: left out of the request', loggerCtx);
        return rows;
    }
}
