import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { OrderAnalyticsService, SalesAnalyticsService } from '@mivend/plugin-analytics';

import type { FactAmountRow, FactTable } from './sales-plan-fact-calc';
import { dominantCurrency, minorByDimension } from './sales-plan-fact-calc';
import type { FactFilterPlan } from './kpi-rules';
import { businessTimeZone } from './sales-plan-period';
import type { PlanBasis } from './types';

// One analytics call per KPI and level: the frozen slice filters go to the call, the amounts are read back in minor units.
@Injectable()
export class KpiFactSourceService {
    constructor(
        private readonly orders: OrderAnalyticsService,
        private readonly sales: SalesAnalyticsService,
    ) {}

    // Null when the analytics service answers anything but a result.
    async fetch(
        ctx: RequestContext,
        basis: PlanBasis,
        by: 'manager' | 'customer',
        period: { from: Date; to: Date },
        filters: FactFilterPlan,
    ): Promise<FactTable | null> {
        const common = { ...period, granularity: 'NONE' as const, timeZone: businessTimeZone() };
        if (basis === 'orders') {
            const result = await this.orders.query(ctx, {
                ...common,
                dimension: by === 'manager' ? 'COUNTERPARTY_MANAGER' : 'CUSTOMER',
                manufacturerIds: filters.manufacturerIds,
                organizationIds: filters.organizationIds,
                groupFilters: filters.groupFilters,
            });
            if (result.state !== 'OK') return null;
            const rows: FactAmountRow[] = result.rows.map(row => ({
                dimensionId: row.dimensionId,
                currency: row.currency,
                amount: filters.lineMode ? row.productAmount : row.turnover,
            }));
            return {
                values: minorByDimension(rows),
                complete: !result.limitedToVisibleCustomers,
                currency: dominantCurrency(rows),
            };
        }
        const result = await this.sales.query(ctx, {
            ...common,
            dimension: by === 'manager' ? 'COUNTERPARTY_MANAGER' : 'COUNTERPARTY',
            groupFilters: filters.groupFilters,
        });
        if (result.state !== 'OK') return null;
        const rows: FactAmountRow[] = result.rows.map(row => ({
            dimensionId: row.dimensionId,
            currency: row.currency,
            amount: row.netSales.amount,
        }));
        return {
            values: minorByDimension(rows),
            complete: !result.limitedToVisibleCustomers,
            currency: dominantCurrency(rows),
        };
    }
}
