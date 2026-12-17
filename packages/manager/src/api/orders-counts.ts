import { adminApi } from './client';
import {
    OrdersViewCountsDocument,
    type OrderCountFilterInput,
    type OrderListFilter,
    type OrdersViewCountsQueryVariables,
} from './generated/graphql';
import { withoutManagerCondition } from './orders-filter';
import {
    buildOrdersListQuery,
    ORDERS_VIEWS,
    type OrdersListFilters,
    type OrdersView,
} from './orders-list';

export type OrdersViewCounts = Record<OrdersView, number>;

export interface OrdersViewCountsResult {
    counts: OrdersViewCounts;
}

// A chip's own view replaces the selected one; search and builder conditions stay, as in the list.
export function countsQueryVariables(
    filters: OrdersListFilters,
    customerId: string | undefined,
    rejectedCodes: string[],
    now: Date,
    presetManagerId?: string,
    noReserveCodes: string[] = [],
): OrdersViewCountsQueryVariables {
    const effective = presetManagerId
        ? { ...filters, conditions: withoutManagerCondition(filters.conditions) }
        : filters;
    const forView = (view: OrdersView): OrderCountFilterInput => {
        const { filter } = buildOrdersListQuery(
            { ...effective, view },
            rejectedCodes,
            now,
            noReserveCodes,
        );
        return Object.keys(filter).length
            ? { key: view, filter: filter as OrderListFilter }
            : { key: view };
    };
    const { search } = buildOrdersListQuery(effective, rejectedCodes, now, noReserveCodes);
    return {
        customerId,
        managerId: presetManagerId,
        search,
        filters: ORDERS_VIEWS.map(chip => forView(chip.key)),
    };
}

// One request: one COUNT per chip over a single scan, each filtered by the same builder the list uses.
export async function fetchOrdersViewCounts(
    filters: OrdersListFilters,
    customerId: string | undefined,
    rejectedCodes: string[],
    now: Date = new Date(),
    presetManagerId?: string,
    noReserveCodes: string[] = [],
): Promise<OrdersViewCountsResult> {
    const result = await adminApi(
        OrdersViewCountsDocument,
        countsQueryVariables(
            filters,
            customerId,
            rejectedCodes,
            now,
            presetManagerId,
            noReserveCodes,
        ),
    );
    const counts = Object.fromEntries(ORDERS_VIEWS.map(chip => [chip.key, 0])) as OrdersViewCounts;
    for (const { key, count } of result.visibleOrdersCounts) counts[key as OrdersView] = count;
    return { counts };
}
