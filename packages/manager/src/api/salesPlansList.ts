import {
    sanitizeConditions,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    SalesPlansPageDocument,
    SalesPlanStatusCountsDocument,
    type SalesPlanVersionStatus,
    type SalesPlanSortParameter,
} from './generated/graphql';
import { SALES_PLANS_FILTER_COLUMNS, conditionsToSalesPlansFilter } from './salesPlansFilter';
import type { SalesPlanListItem } from './salesPlans';

export const ALL_SALES_PLANS = 'all';
// The chips: all plus the statuses people work with; the rest stay in the status filter.
export const SALES_PLAN_VIEWS = ['draft', 'submitted', 'approved', 'returned'] as const;

export interface SalesPlansListFilters {
    search: string;
    view: string;
    conditions: FilterCondition[];
}

export type SalesPlansSortField = keyof SalesPlanSortParameter;
export interface SalesPlansSort {
    field: SalesPlansSortField;
    dir: 'ASC' | 'DESC';
}
export const DEFAULT_SALES_PLANS_SORT: SalesPlansSort = { field: 'periodStart', dir: 'DESC' };
export const SALES_PLANS_SORT_FIELDS: SalesPlansSortField[] = [
    'number',
    'periodStart',
    'department',
    'status',
    'createdAt',
];

export const BLANK_SALES_PLANS_FILTERS: SalesPlansListFilters = {
    search: '',
    view: ALL_SALES_PLANS,
    conditions: [],
};

export function restoreSalesPlansFilters(raw: unknown): SalesPlansListFilters {
    const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
        search: typeof r.search === 'string' ? r.search : '',
        view: typeof r.view === 'string' && r.view ? r.view : ALL_SALES_PLANS,
        conditions: sanitizeConditions(r.conditions, SALES_PLANS_FILTER_COLUMNS),
    };
}

export async function fetchSalesPlansList(
    filters: SalesPlansListFilters,
    page: number,
    pageSize: number,
    sort: SalesPlansSort,
): Promise<{ items: SalesPlanListItem[]; totalItems: number }> {
    const result = await adminApi(SalesPlansPageDocument, {
        options: {
            skip: (page - 1) * pageSize,
            take: pageSize,
            search: filters.search || undefined,
            status:
                filters.view === ALL_SALES_PLANS
                    ? undefined
                    : (filters.view as SalesPlanVersionStatus),
            filter: conditionsToSalesPlansFilter(filters.conditions),
            sort: { [sort.field]: sort.dir },
        },
    });
    return result.salesPlans;
}

export type SalesPlansViewCounts = Record<string, number>;

// One request: the server ignores the chip's own status and counts the rest by status.
export async function fetchSalesPlansViewCounts(
    filters: SalesPlansListFilters,
): Promise<SalesPlansViewCounts> {
    const result = await adminApi(SalesPlanStatusCountsDocument, {
        options: {
            search: filters.search || undefined,
            filter: conditionsToSalesPlansFilter(filters.conditions),
        },
    });
    return Object.fromEntries(result.counts.map(c => [c.status, c.count]));
}

// The plans of one territory, newest period first; the server filters inside the caller's visible plans.
export async function fetchTerritoryPlans(
    territoryId: string,
    page: number,
    pageSize: number,
): Promise<{ items: SalesPlanListItem[]; totalItems: number }> {
    const result = await adminApi(SalesPlansPageDocument, {
        options: {
            skip: (page - 1) * pageSize,
            take: pageSize,
            filter: { territoryId: { eq: territoryId } },
            sort: { periodStart: 'DESC' },
        },
    });
    return result.salesPlans;
}
