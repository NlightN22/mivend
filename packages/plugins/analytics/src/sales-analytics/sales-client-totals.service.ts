import { Injectable } from '@nestjs/common';
import { Logger, RequestContext } from '@vendure/core';

import { sumDecimals } from '../order-analytics/order-turnover-merge';
import { loggerCtx } from '../types';
import { SalesCurrencyResolverService } from './sales-currency-resolver.service';
import { SalesMetricsClient } from './sales-metrics.client';

export interface ClientSalesTotals {
    // Net sales (sales minus returns plus corrections) in RUB, a decimal string; VAT basis as the analytics service reports it.
    netSalesRub: string;
    realizationCount: number;
}

export interface CounterpartyNetSales {
    counterpartyErpId: string;
    currency: string;
    amount: string;
}

const CHUNK = 500;
const MAX_CHUNKS = 100;

const NO_FILTERS = {
    organizationIds: [],
    contractIds: [],
    counterpartyManagerIds: [],
    excludeCounterpartyIds: [],
    excludeOrganizationIds: [],
    excludeContractIds: [],
    excludeCounterpartyManagerIds: [],
    counterpartyGroupIds: [],
    excludeCounterpartyGroupIds: [],
    manufacturerIds: [],
};

// Not a viewer query: a system fact of an approval the user already placed, so the ReadAnalytics gate and scope do not apply.
@Injectable()
export class SalesClientTotalsService {
    constructor(
        private readonly client: SalesMetricsClient,
        private readonly currencies: SalesCurrencyResolverService,
    ) {}

    // Null when the analytics service does not answer; rows of other or unresolved currencies are ignored.
    async forCounterparty(
        ctx: RequestContext,
        counterpartyErpId: string,
        period: { from: Date; to: Date },
    ): Promise<ClientSalesTotals | null> {
        try {
            const turnover = await this.client.getSalesTurnover({
                ...NO_FILTERS,
                ...period,
                counterpartyIds: [counterpartyErpId],
                mainManagerOnly: false,
                granularity: 'NONE',
                dimension: 'NONE',
                timeZone: '',
            });
            const toCode = await this.currencies.resolver(
                ctx,
                turnover.rows.map(r => r.currency),
            );
            const rub = turnover.rows.filter(r => toCode(r.currency) === 'RUB');
            return {
                netSalesRub: rub.reduce((sum, r) => sumDecimals(sum, r.netSales.amount, 2), '0.00'),
                realizationCount: rub.reduce((sum, r) => sum + r.sales.documentCount, 0),
            };
        } catch (error) {
            Logger.warn(`Client sales totals unavailable: ${String(error)}`, loggerCtx);
            return null;
        }
    }

    // Net sales per counterparty and currency code, one call per 500 counterparties; null when any call fails or the
    // list needs more than MAX_CHUNKS calls. Currencies are never added together.
    async netByCounterparty(
        ctx: RequestContext,
        counterpartyErpIds: readonly string[],
        period: { from: Date; to: Date },
    ): Promise<CounterpartyNetSales[] | null> {
        const ids = [...new Set(counterpartyErpIds)];
        if (ids.length > CHUNK * MAX_CHUNKS) return null;
        const result: CounterpartyNetSales[] = [];
        try {
            for (let start = 0; start < ids.length; start += CHUNK) {
                const turnover = await this.client.getSalesTurnover({
                    ...NO_FILTERS,
                    ...period,
                    counterpartyIds: ids.slice(start, start + CHUNK),
                    mainManagerOnly: false,
                    granularity: 'NONE',
                    dimension: 'COUNTERPARTY',
                    timeZone: '',
                });
                const toCode = await this.currencies.resolver(
                    ctx,
                    turnover.rows.map(r => r.currency),
                );
                for (const row of turnover.rows) {
                    result.push({
                        counterpartyErpId: row.dimensionId,
                        currency: toCode(row.currency),
                        amount: row.netSales.amount,
                    });
                }
            }
            return result;
        } catch (error) {
            Logger.warn(`Counterparty sales unavailable: ${String(error)}`, loggerCtx);
            return null;
        }
    }
}
