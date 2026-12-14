import type { StatusBadgeVariant } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
    sanitizeConditions,
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildMarketingColumns } from '../components/marketing/marketingColumns';
import { i18n } from '../i18n';
import { adminApi } from './client';
import { DISCOUNT_STATUS_BADGE_VARIANT, camelKey } from './discounts';
import {
    MarketingActivityPageDocument,
    MarketingActivityViewCountsDocument,
    type MarketingActivityFieldsFragment,
    type MarketingActivityFilterParameter,
    type MarketingActivitySortParameter,
} from './generated/graphql';

export type MarketingActivityItem = MarketingActivityFieldsFragment;
export type MarketingView = 'all' | 'active' | 'expiring-soon' | 'pending' | 'rejected';

export const MARKETING_VIEWS: { key: MarketingView; readonly label: string }[] = (
    ['all', 'active', 'expiring-soon', 'pending', 'rejected'] as const
).map(key => ({
    key,
    get label(): string {
        return i18n.global.t(`marketing.views.${camelKey(key)}`);
    },
}));

export const MARKETING_VIEW_VARIANT: Partial<Record<MarketingView, StatusBadgeVariant>> = {
    active: DISCOUNT_STATUS_BADGE_VARIANT.active,
    'expiring-soon': DISCOUNT_STATUS_BADGE_VARIANT['expiring-soon'],
    pending: DISCOUNT_STATUS_BADGE_VARIANT.pending,
    rejected: DISCOUNT_STATUS_BADGE_VARIANT.rejected,
};

export interface MarketingFilters {
    search: string;
    view: MarketingView;
    conditions: FilterCondition[];
}

export type MarketingSortField = keyof MarketingActivitySortParameter;
export interface MarketingSort {
    field: MarketingSortField;
    dir: 'ASC' | 'DESC';
}
export const DEFAULT_MARKETING_SORT: MarketingSort = { field: 'createdAt', dir: 'DESC' };

export const BLANK_MARKETING_FILTERS: MarketingFilters = {
    search: '',
    view: 'all',
    conditions: [],
};

export const MARKETING_FILTER_COLUMNS = toFilterColumns(buildMarketingColumns());
export const MARKETING_SORT_FIELDS = buildMarketingColumns().flatMap(c =>
    c.sortField ? [c.sortField as MarketingSortField] : [],
);

export const isMarketingView = (value: unknown): value is MarketingView =>
    MARKETING_VIEWS.some(v => v.key === value);

export const marketingConditionsToUrl = conditionsToQuery;
export const marketingConditionsFromUrl = (value: string): FilterCondition[] =>
    conditionsFromQuery(value, MARKETING_FILTER_COLUMNS);

export function restoreMarketingFilters(raw: unknown): MarketingFilters {
    const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
        search: typeof r.search === 'string' ? r.search : '',
        view: isMarketingView(r.view) ? r.view : 'all',
        conditions: sanitizeConditions(r.conditions, MARKETING_FILTER_COLUMNS),
    };
}

function toFilter(conditions: FilterCondition[]): MarketingActivityFilterParameter | undefined {
    const filter = toVendureFilter(conditions, MARKETING_FILTER_COLUMNS);
    return Object.keys(filter).length ? (filter as MarketingActivityFilterParameter) : undefined;
}

export async function fetchMarketingList(
    filters: MarketingFilters,
    page: number,
    pageSize: number,
    sort: MarketingSort,
    ownership?: string,
): Promise<{ items: MarketingActivityItem[]; totalItems: number }> {
    const result = await adminApi(MarketingActivityPageDocument, {
        options: {
            skip: (page - 1) * pageSize,
            take: pageSize,
            status: filters.view === 'all' ? undefined : filters.view,
            search: filters.search || undefined,
            filter: toFilter(filters.conditions),
            ownership,
            sort: { [sort.field]: sort.dir },
        },
    });
    return result.marketingActivityPage;
}

export type MarketingViewCounts = Record<MarketingView, number>;

export async function fetchMarketingCounts(
    filters: MarketingFilters,
    ownership?: string,
): Promise<MarketingViewCounts> {
    const result = await adminApi(MarketingActivityViewCountsDocument, {
        search: filters.search || undefined,
        filter: toFilter(filters.conditions),
        ownership,
    });
    return {
        all: result.all.totalItems,
        active: result.active.totalItems,
        'expiring-soon': result.expiringSoon.totalItems,
        pending: result.pending.totalItems,
        rejected: result.rejected.totalItems,
    };
}
