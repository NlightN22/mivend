import {
    conditionsFromQuery,
    conditionsToQuery,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    BLANK_CREDIT_TERM_FILTERS,
    CREDIT_TERM_FILTER_COLUMNS,
    CREDIT_TERM_SORT_FIELDS,
    CREDIT_TERM_VIEWS,
    DEFAULT_CREDIT_TERM_SORT,
    type CreditTermListFilters,
    type CreditTermSort,
} from '../api/creditTermList';

export interface CreditTermUrlState {
    [key: string]: string;
    search: string;
    view: string;
    filters: string;
    sortField: string;
    sortDir: string;
    pageSize: string;
}

export const CREDIT_TERM_URL_DEFAULTS: CreditTermUrlState = {
    search: '',
    view: 'all',
    filters: '',
    sortField: DEFAULT_CREDIT_TERM_SORT.field,
    sortDir: DEFAULT_CREDIT_TERM_SORT.dir,
    pageSize: '10',
};

export function toCreditTermUrlState(
    filters: CreditTermListFilters,
    sort: CreditTermSort,
    pageSize: number,
): CreditTermUrlState {
    return {
        search: filters.search,
        view: filters.view,
        filters: conditionsToQuery(filters.conditions),
        sortField: sort.field,
        sortDir: sort.dir,
        pageSize: String(pageSize),
    };
}

export function fromCreditTermUrlState(url: CreditTermUrlState): {
    filters: CreditTermListFilters;
    sort: CreditTermSort;
    pageSize: number;
} {
    const pageSize = Number(url.pageSize);
    return {
        filters: {
            ...BLANK_CREDIT_TERM_FILTERS,
            search: url.search,
            view: CREDIT_TERM_VIEWS.some(v => v.key === url.view) ? url.view : 'all',
            conditions: conditionsFromQuery(url.filters, CREDIT_TERM_FILTER_COLUMNS),
        },
        sort: {
            field:
                CREDIT_TERM_SORT_FIELDS.find(f => f === url.sortField) ??
                DEFAULT_CREDIT_TERM_SORT.field,
            dir: url.sortDir === 'ASC' ? 'ASC' : 'DESC',
        },
        pageSize: pageSize > 0 ? pageSize : 10,
    };
}
