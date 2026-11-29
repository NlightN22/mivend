import {
    conditionsFromQuery,
    conditionsToQuery,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    ALL_SALES_PLANS,
    BLANK_SALES_PLANS_FILTERS,
    DEFAULT_SALES_PLANS_SORT,
    SALES_PLANS_SORT_FIELDS,
    type SalesPlansListFilters,
    type SalesPlansSort,
} from '../api/salesPlansList';
import { SALES_PLANS_FILTER_COLUMNS } from '../api/salesPlansFilter';

export interface SalesPlansUrlState {
    [key: string]: string;
    search: string;
    view: string;
    filters: string;
    sortField: string;
    sortDir: string;
    pageSize: string;
}

export const SALES_PLANS_URL_DEFAULTS: SalesPlansUrlState = {
    search: '',
    view: ALL_SALES_PLANS,
    filters: '',
    sortField: DEFAULT_SALES_PLANS_SORT.field,
    sortDir: DEFAULT_SALES_PLANS_SORT.dir,
    pageSize: '10',
};

export function toSalesPlansUrlState(
    filters: SalesPlansListFilters,
    sort: SalesPlansSort,
    pageSize: number,
): SalesPlansUrlState {
    return {
        search: filters.search,
        view: filters.view,
        filters: conditionsToQuery(filters.conditions),
        sortField: sort.field,
        sortDir: sort.dir,
        pageSize: String(pageSize),
    };
}

export function fromSalesPlansUrlState(url: SalesPlansUrlState): {
    filters: SalesPlansListFilters;
    sort: SalesPlansSort;
    pageSize: number;
} {
    const pageSize = Number(url.pageSize);
    return {
        filters: {
            ...BLANK_SALES_PLANS_FILTERS,
            search: url.search,
            view: url.view || ALL_SALES_PLANS,
            conditions: conditionsFromQuery(url.filters, SALES_PLANS_FILTER_COLUMNS),
        },
        sort: {
            field:
                SALES_PLANS_SORT_FIELDS.find(f => f === url.sortField) ??
                DEFAULT_SALES_PLANS_SORT.field,
            dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC',
        },
        pageSize: pageSize > 0 ? pageSize : 10,
    };
}
