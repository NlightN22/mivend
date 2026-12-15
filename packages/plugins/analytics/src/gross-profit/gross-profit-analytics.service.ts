import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { OrderMetricsError, MAX_FILTER_VALUES } from '../order-analytics/order-metrics.types';
import { sumDecimals } from '../order-analytics/order-turnover-merge';
import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import type { SliceCallBudget } from '../order-slices/order-slices.types';
import { MAX_CALLS_PER_READ } from '../order-slices/order-slices.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { loggerCtx } from '../types';
import { OrganizationSplitService, overGroups } from '../order-slices/organization-split.service';
import { GrossProfitClient } from './gross-profit.client';
import type { GrossProfitFilters, GrossProfitRow } from './gross-profit.types';

export type GrossProfitState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

export interface GrossProfitInput extends GrossProfitFilters {
    from: Date;
    to: Date;
    timeZone?: string | null;
    // The customers are required: gross profit is read per customer and cut to the viewer's visible ones.
    budget?: SliceCallBudget;
}

export interface GrossProfitResult {
    state: GrossProfitState;
    rows: GrossProfitRow[];
    limitedToVisibleCustomers: boolean;
}

const STATE_BY_ERROR: Record<string, GrossProfitState> = {
    NOT_CONFIGURED: 'NOT_CONFIGURED',
    TOO_LARGE: 'TOO_LARGE',
};

const chunk = <T>(items: T[], size: number): T[][] => {
    const parts: T[][] = [];
    for (let i = 0; i < items.length; i += size) parts.push(items.slice(i, i + size));
    return parts;
};

const add = (a: string | null, b: string | null): string | null =>
    a === null || b === null ? null : sumDecimals(a, b, 2);

// Customer and product id lists above the per-call limit go in disjoint parts, so figures and counters add up exactly.
@Injectable()
export class GrossProfitAnalyticsService {
    constructor(
        private readonly client: GrossProfitClient,
        private readonly scope: OrderAnalyticsScopeService,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly organizations: OrganizationSplitService,
    ) {}

    async query(ctx: RequestContext, input: GrossProfitInput): Promise<GrossProfitResult> {
        try {
            const visible = await this.scope.visibleCustomerErpIds(ctx);
            const limited = visible !== null;
            const allowed = visible && new Set(visible);
            const customers = allowed
                ? input.counterpartyIds.filter(id => allowed.has(id))
                : input.counterpartyIds;
            if (customers.length === 0)
                return { state: 'OK', rows: [], limitedToVisibleCustomers: limited };
            const parts = await this.organizations.groups(ctx, input.organizationIds);
            const rows: GrossProfitRow[] = [];
            const products = chunk(input.productIds, MAX_FILTER_VALUES);
            for (const counterpartyIds of chunk(customers, MAX_FILTER_VALUES)) {
                for (const productIds of products.length ? products : [[]]) {
                    this.spend(input.budget);
                    rows.push(
                        ...(await overGroups(parts, organizationIds => {
                            return this.client.getGrossProfit({
                                ...input,
                                organizationIds,
                                counterpartyIds,
                                productIds,
                                granularity: 'NONE',
                                dimension: 'COUNTERPARTY',
                                timeZone: input.timeZone ?? '',
                            });
                        })),
                    );
                }
            }
            const toCode = await this.currencies.resolver(
                ctx,
                rows.map(r => r.currency),
            );
            return {
                state: 'OK',
                rows: mergeRows(rows.map(r => ({ ...r, currency: toCode(r.currency) }))),
                limitedToVisibleCustomers: limited,
            };
        } catch (error) {
            return this.failure(error);
        }
    }

    private spend(budget?: SliceCallBudget): void {
        if (!budget) return;
        if (budget.remaining < 1) {
            budget.exceeded = true;
            throw new QueryTooLargeError(MAX_CALLS_PER_READ);
        }
        budget.remaining -= 1;
    }

    private failure(error: unknown): GrossProfitResult {
        const empty = { rows: [], limitedToVisibleCustomers: false };
        if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE', ...empty };
        if (error instanceof OrderMetricsError) {
            if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
            const state = STATE_BY_ERROR[error.kind] ?? 'UNAVAILABLE';
            if (state === 'UNAVAILABLE')
                Logger.warn(`Gross profit analytics: ${error.message}`, loggerCtx);
            return { state, ...empty };
        }
        throw error;
    }
}

// Parts of one customer and codes of one currency add up; a row in another currency stays without profit.
function mergeRows(rows: GrossProfitRow[]): GrossProfitRow[] {
    const merged = new Map<string, GrossProfitRow>();
    for (const row of rows) {
        const key = `${row.dimensionId}|${row.currency}`;
        const old = merged.get(key);
        merged.set(
            key,
            old
                ? {
                      ...old,
                      revenueNet: sumDecimals(old.revenueNet, row.revenueNet, 2),
                      coveredRevenueNet: add(old.coveredRevenueNet, row.coveredRevenueNet),
                      cost: add(old.cost, row.cost),
                      grossProfit: add(old.grossProfit, row.grossProfit),
                      retroBonus: add(old.retroBonus, row.retroBonus),
                      coveredRetroBonus: add(old.coveredRetroBonus, row.coveredRetroBonus),
                      grossProfitBeforeRetroBonus: add(
                          old.grossProfitBeforeRetroBonus,
                          row.grossProfitBeforeRetroBonus,
                      ),
                      discount: add(old.discount, row.discount),
                      discountLinesUnknown: old.discountLinesUnknown + row.discountLinesUnknown,
                      coverage: {
                          linesTotal: old.coverage.linesTotal + row.coverage.linesTotal,
                          linesWithCost: old.coverage.linesWithCost + row.coverage.linesWithCost,
                          linesEstimated: old.coverage.linesEstimated + row.coverage.linesEstimated,
                      },
                  }
                : row,
        );
    }
    return [...merged.values()];
}
