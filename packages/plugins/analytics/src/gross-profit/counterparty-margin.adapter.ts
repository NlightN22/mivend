import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Logger, RequestContext } from '@vendure/core';
import {
    CounterpartyMarginPort,
    type CounterpartyMarginFigure,
    type CounterpartyMarginRequest,
    type CounterpartyMarginSource,
} from '@mivend/plugin-counterparty';

import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { sumDecimals } from '../order-analytics/order-turnover-merge';
import { loggerCtx } from '../types';
import { GrossProfitAnalyticsService } from './gross-profit-analytics.service';
import { emptyGrossProfitFilters, type GrossProfitRow } from './gross-profit.types';

// Gross margin of named customers; a cut customer list or a row without profit is null, never a partial figure.
@Injectable()
export class CounterpartyMarginAdapter implements CounterpartyMarginSource, OnApplicationBootstrap {
    constructor(
        private readonly profit: GrossProfitAnalyticsService,
        private readonly scope: OrderAnalyticsScopeService,
        private readonly port: CounterpartyMarginPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async margin(
        ctx: RequestContext,
        request: CounterpartyMarginRequest,
    ): Promise<CounterpartyMarginFigure | null> {
        try {
            const visible = await this.scope.visibleCustomerErpIds(ctx);
            const allowed = visible && new Set(visible);
            if (allowed && request.customerErpIds.some(id => !allowed.has(id))) return null;
            const result = await this.profit.query(ctx, {
                ...emptyGrossProfitFilters(),
                counterpartyIds: request.customerErpIds,
                ...(request.manufacturerId ? { manufacturerIds: [request.manufacturerId] } : {}),
                ...(request.productCategoryId
                    ? { productCategoryIds: [request.productCategoryId] }
                    : {}),
                from: request.from,
                to: request.to,
            });
            return result.state === 'OK' ? total(result.rows) : null;
        } catch (error) {
            Logger.warn(`Gross margin is unavailable: ${String(error)}`, loggerCtx);
            return null;
        }
    }
}

function total(rows: GrossProfitRow[]): CounterpartyMarginFigure | null {
    const figure = {
        revenue: '0.00',
        profit: '0.00',
        linesTotal: 0,
        linesWithCost: 0,
        linesEstimated: 0,
    };
    for (const row of rows) {
        if (row.coveredRevenueNet === null || row.grossProfit === null) return null;
        figure.revenue = sumDecimals(figure.revenue, row.coveredRevenueNet, 2);
        figure.profit = sumDecimals(figure.profit, row.grossProfit, 2);
        figure.linesTotal += row.coverage.linesTotal;
        figure.linesWithCost += row.coverage.linesWithCost;
        figure.linesEstimated += row.coverage.linesEstimated;
    }
    return figure.linesWithCost > 0 ? figure : null;
}
