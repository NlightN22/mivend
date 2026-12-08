import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, UserInputError } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { loggerCtx } from '../types';
import { resolveGroupFilters } from '../order-analytics/order-analytics-group-filters';
import { OrderAnalyticsGroupsService } from '../order-analytics/order-analytics-groups.service';
import { OrderAnalyticsScopeService } from '../order-analytics/order-analytics-scope.service';
import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import type { OrderGranularity } from '../order-analytics/order-metrics.types';
import { sumDecimals } from '../order-analytics/order-turnover-merge';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { OrganizationSplitService, overGroups } from './organization-split.service';
import { OrderSlicesClient } from './order-slices.client';
import { expandSlices, packCalls } from './order-slices-plan';
import { cutToScope } from './order-slices-scope';
import type { WireSlice } from './order-slices-plan';
import {
    MAX_ABORT_ATTEMPTS,
    MAX_CALLS_PER_READ,
    MAX_SALES_SLICES_PER_CALL,
    MAX_SLICES_PER_CALL,
} from './order-slices.types';
import type {
    SliceBasis,
    SliceCallBudget,
    SliceScope,
    SliceTurnoverRow,
    TurnoverSlice,
} from './order-slices.types';

export interface SliceGroupFilter {
    kind: 'PRODUCT_CATEGORY' | 'CUSTOMER_GROUP';
    // Our own entity ids, as a slice set stores them.
    ids: string[];
}

export type OrderSliceAnalyticsState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';

export interface OrderSliceAnalyticsInput {
    from: Date;
    to: Date;
    granularity?: OrderGranularity;
    timeZone?: string | null;
    basis?: SliceBasis;
    organizationIds?: string[];
    // Ids are ERP ids; customers and managers are cut to what the viewer may see here.
    slices: TurnoverSlice[];
    // Shared by the queries of one read: the scope is read once, the call budget is spent across all of them.
    scope?: SliceScope;
    budget?: SliceCallBudget;
}

// The ERP ids of picked groups; `empty` when a requested filter resolved to no group, which must never mean "no filter".
export type SliceGroups =
    | { state: 'OK'; productCategoryIds: string[]; customerGroupIds: string[]; empty: boolean }
    | { state: 'TOO_LARGE' };

export interface OrderSliceAnalyticsResult {
    state: OrderSliceAnalyticsState;
    rows: SliceTurnoverRow[];
    limitedToVisibleCustomers: boolean;
}

const RETRY_DELAY_MS = 50;
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

const STATE_BY_ERROR: Record<string, OrderSliceAnalyticsState> = {
    NOT_CONFIGURED: 'NOT_CONFIGURED',
    TOO_LARGE: 'TOO_LARGE',
};

@Injectable()
export class OrderSliceAnalyticsService {
    constructor(
        private readonly client: OrderSlicesClient,
        private readonly scope: OrderAnalyticsScopeService,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly groups: OrderAnalyticsGroupsService,
        private readonly organizations: OrganizationSplitService,
    ) {}

    // The same translation and caps as the order report; the service expands the subtrees.
    async resolveGroups(ctx: RequestContext, filters: SliceGroupFilter[]): Promise<SliceGroups> {
        try {
            const resolved = await resolveGroupFilters(ctx, this.groups, filters, [
                'PRODUCT_CATEGORY',
                'CUSTOMER_GROUP',
            ]);
            const { productCategoryIds, customerGroupIds } = resolved;
            const empty = filters.some(
                ({ kind }) =>
                    (kind === 'PRODUCT_CATEGORY' ? productCategoryIds : customerGroupIds).length ===
                    0,
            );
            return { state: 'OK', productCategoryIds, customerGroupIds, empty };
        } catch (error) {
            if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE' };
            throw error;
        }
    }

    async visibleScope(ctx: RequestContext): Promise<SliceScope> {
        const [visible, managers] = await Promise.all([
            this.scope.visibleCustomerErpIds(ctx),
            this.scope.visibleManagerErpIds(ctx),
        ]);
        const set = (ids: string[] | null): Set<string> | null =>
            ids === null ? null : new Set(ids);
        return { visible: set(visible), managers: set(managers) };
    }

    // Calls these slices take; infinite when they do not fit the limits of the service at all.
    callsFor(slices: readonly TurnoverSlice[], basis?: SliceBasis): number {
        try {
            return packCalls(expandSlices(slices), maxSlices(basis)).length;
        } catch (error) {
            if (error instanceof QueryTooLargeError) return Number.POSITIVE_INFINITY;
            throw error;
        }
    }

    async query(
        ctx: RequestContext,
        input: OrderSliceAnalyticsInput,
    ): Promise<OrderSliceAnalyticsResult> {
        try {
            const ids = input.slices.map(s => s.sliceId);
            if (new Set(ids).size !== ids.length)
                throw new UserInputError('slice ids must be unique');
            const scope = input.scope ?? (await this.visibleScope(ctx));
            const slices = input.slices.flatMap(slice => cutToScope(slice, scope) ?? []);
            const limited = scope.visible !== null;
            const calls = packCalls(expandSlices(slices), maxSlices(input.basis));
            const parts =
                input.basis === 'SALES'
                    ? await this.organizations.groups(ctx, input.organizationIds ?? [])
                    : [input.organizationIds ?? []];
            spend(input.budget, calls.length * parts.length);
            const rows = await overGroups(parts, async organizationIds => {
                const part: SliceTurnoverRow[] = [];
                for (const call of calls)
                    part.push(...(await this.callWithRetry({ ...input, organizationIds }, call)));
                return part;
            });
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

    private async callWithRetry(
        input: OrderSliceAnalyticsInput,
        call: WireSlice[],
    ): Promise<SliceTurnoverRow[]> {
        const origin = new Map(call.map(item => [item.slice.sliceId, item.origin]));
        for (let attempt = 1; ; attempt += 1) {
            try {
                const rows = await this.client.getOrderTurnoverBySlices({
                    basis: input.basis ?? 'ORDERS',
                    from: input.from,
                    to: input.to,
                    granularity: input.granularity ?? 'NONE',
                    timeZone: input.timeZone ?? '',
                    organizationIds: input.organizationIds ?? [],
                    slices: call.map(item => item.slice),
                });
                return rows.map(r => ({
                    ...r,
                    sliceId: origin.get(r.sliceId) ?? r.sliceId,
                    // Analytics can count sales documents slightly low (#460): no count rather than a wrong one.
                    orderCount: input.basis === 'SALES' ? null : r.orderCount,
                }));
            } catch (error) {
                const retry =
                    error instanceof OrderMetricsError &&
                    error.kind === 'ABORTED' &&
                    attempt < MAX_ABORT_ATTEMPTS;
                if (!retry) throw error;
                await sleep(RETRY_DELAY_MS * attempt);
            }
        }
    }

    private failure(error: unknown): OrderSliceAnalyticsResult {
        const empty = { rows: [], limitedToVisibleCustomers: false };
        if (error instanceof QueryTooLargeError) return { state: 'TOO_LARGE', ...empty };
        if (error instanceof OrderMetricsError) {
            if (error.kind === 'INVALID_ARGUMENT') throw new UserInputError(error.message);
            const state = STATE_BY_ERROR[error.kind] ?? 'UNAVAILABLE';
            if (state === 'UNAVAILABLE')
                Logger.warn(`Order slice analytics: ${error.message}`, loggerCtx);
            return { state, ...empty };
        }
        throw error;
    }
}

const maxSlices = (basis?: SliceBasis): number =>
    basis === 'SALES' ? MAX_SALES_SLICES_PER_CALL : MAX_SLICES_PER_CALL;

function spend(budget: SliceCallBudget | undefined, calls: number): void {
    if (!budget) return;
    if (calls > budget.remaining) {
        budget.exceeded = true;
        throw new QueryTooLargeError(MAX_CALLS_PER_READ);
    }
    budget.remaining -= calls;
}

// Chunks of one slice and codes of one currency add up exactly (decimal strings, never floats).
function mergeRows(rows: SliceTurnoverRow[]): SliceTurnoverRow[] {
    const merged = new Map<string, SliceTurnoverRow>();
    for (const row of rows) {
        const key = `${row.sliceId}|${row.periodStart?.getTime() ?? ''}|${row.currency}`;
        const existing = merged.get(key);
        merged.set(
            key,
            existing
                ? {
                      ...existing,
                      orderCount:
                          existing.orderCount === null || row.orderCount === null
                              ? null
                              : existing.orderCount + row.orderCount,
                      productQuantity: sumDecimals(
                          existing.productQuantity,
                          row.productQuantity,
                          3,
                      ),
                      productAmount: sumDecimals(existing.productAmount, row.productAmount, 2),
                      linesWithoutAmount: existing.linesWithoutAmount + row.linesWithoutAmount,
                  }
                : row,
        );
    }
    return [...merged.values()];
}
