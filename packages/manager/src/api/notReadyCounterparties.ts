import {
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    NotReadyCounterpartiesPageDocument,
    type CounterpartyFilterParameter,
    type NotReadyCounterpartiesPageQuery,
} from './generated/graphql';

export type NotReadyItem =
    NotReadyCounterpartiesPageQuery['counterpartiesNotReadyForOrder']['items'][number];

export interface NotReadyFilters {
    search: string;
    conditions: FilterCondition[];
}

export const BLANK_NOT_READY_FILTERS: NotReadyFilters = { search: '', conditions: [] };

export const NOT_READY_REASONS = ['no-usable-contract', 'counterparty-without-erp-id'];

// An unknown code from a newer server falls back to the neutral label, never to the raw code.
export function notReadyReasonKey(code: string): string {
    return `partners.notReady.reason.${NOT_READY_REASONS.includes(code) ? code : 'unknown'}`;
}

export interface NotReadyQuery {
    filter: Record<string, unknown>;
    reason: string | null;
    hadOrders: boolean | null;
}

type Operators = { in?: string[] } | undefined;
const firstValue = (ops: unknown): string | null => {
    const list = (ops as Operators)?.in;
    return Array.isArray(list) && list.length === 1 ? list[0] : null;
};

// The reason and the orders flag are server arguments, not counterparty fields: lifted out of the builder filter.
export function toNotReadyQuery(filters: NotReadyFilters, columns: FilterColumn[]): NotReadyQuery {
    const filter = toVendureFilter(filters.conditions, columns);
    const reason = firstValue(filter.reason);
    const orders = firstValue(filter.hadOrders);
    delete filter.reason;
    delete filter.hadOrders;
    const search = filters.search.trim();
    if (search)
        filter._and = [...((filter._and as unknown[]) ?? []), { shortName: { contains: search } }];
    return { filter, reason, hadOrders: orders === null ? null : orders === 'true' };
}

export async function fetchNotReadyCounterparties(
    query: NotReadyQuery,
    take: number,
    skip: number,
): Promise<NotReadyCounterpartiesPageQuery['counterpartiesNotReadyForOrder']> {
    return (
        await adminApi(NotReadyCounterpartiesPageDocument, {
            filter: query.filter as CounterpartyFilterParameter,
            reason: query.reason,
            hadOrders: query.hadOrders,
            take,
            skip,
        })
    ).counterpartiesNotReadyForOrder;
}
