import {
    sanitizeConditions,
    toVendureFilter,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { adminApi } from './client';
import {
    CreditTermRequestViewCountsDocument,
    CreditTermRequestsPageDocument,
    type CreditTermExtensionFilterParameter,
    type CreditTermExtensionSortParameter,
    type CreditTermRequestRowFieldsFragment,
} from './generated/graphql';
import { CREDIT_TERM_COLUMNS } from '../components/credit-term/creditTermColumns';

export type CreditTermRow = CreditTermRequestRowFieldsFragment;

export const CREDIT_TERM_FILTER_COLUMNS = toFilterColumns(CREDIT_TERM_COLUMNS);

export const CREDIT_TERM_VIEWS = [
    { key: 'all', status: '' },
    { key: 'submitted', status: 'submitted' },
    { key: 'approved', status: 'approved' },
    { key: 'rejected', status: 'rejected' },
] as const;

export const CREDIT_TERM_STATUS_VARIANT: Record<
    string,
    'neutral' | 'warning' | 'success' | 'danger'
> = {
    submitted: 'warning',
    approved: 'success',
    rejected: 'danger',
    returned: 'neutral',
    cancelled: 'neutral',
};

export interface CreditTermListFilters {
    search: string;
    view: string;
    conditions: FilterCondition[];
}

export type CreditTermSortField = keyof CreditTermExtensionSortParameter;
export interface CreditTermSort {
    field: CreditTermSortField;
    dir: 'ASC' | 'DESC';
}

export const DEFAULT_CREDIT_TERM_SORT: CreditTermSort = { field: 'createdAt', dir: 'DESC' };
export const CREDIT_TERM_SORT_FIELDS: CreditTermSortField[] = [
    'number',
    'status',
    'counterpartyName',
    'requestedExtraDays',
    'createdAt',
    'decidedAt',
];

export const BLANK_CREDIT_TERM_FILTERS: CreditTermListFilters = {
    search: '',
    view: 'all',
    conditions: [],
};

export function restoreCreditTermFilters(raw: unknown): CreditTermListFilters {
    const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    return {
        search: typeof r.search === 'string' ? r.search : '',
        view: CREDIT_TERM_VIEWS.some(v => v.key === r.view) ? (r.view as string) : 'all',
        conditions: sanitizeConditions(r.conditions, CREDIT_TERM_FILTER_COLUMNS),
    };
}

// The search box matches the request number by contains; a chip narrows the status.
export function toCreditTermFilter(
    filters: CreditTermListFilters,
    view: string = filters.view,
): CreditTermExtensionFilterParameter | undefined {
    const filter: CreditTermExtensionFilterParameter = {
        ...toVendureFilter(filters.conditions, CREDIT_TERM_FILTER_COLUMNS),
    };
    const status = CREDIT_TERM_VIEWS.find(v => v.key === view)?.status;
    const digits = filters.search.replace(/\D/g, '');
    if (digits) filter.number = { contains: digits };
    if (status && !filter.status) filter.status = { eq: status };
    return Object.keys(filter).length ? filter : undefined;
}

export async function fetchCreditTermRequests(
    filters: CreditTermListFilters,
    page: number,
    pageSize: number,
    sort: CreditTermSort,
): Promise<{ items: CreditTermRow[]; totalItems: number }> {
    const result = await adminApi(CreditTermRequestsPageDocument, {
        options: {
            skip: (page - 1) * pageSize,
            take: pageSize,
            filter: toCreditTermFilter(filters),
            sort: { [sort.field]: sort.dir },
        },
    });
    return result.page;
}

// Each chip counts what clicking it would show, under the other active filters.
export async function fetchCreditTermViewCounts(
    filters: CreditTermListFilters,
): Promise<Record<string, number>> {
    const f = (view: string): CreditTermExtensionFilterParameter | undefined =>
        toCreditTermFilter(filters, view);
    const r = await adminApi(CreditTermRequestViewCountsDocument, {
        all: f('all'),
        submitted: f('submitted'),
        approved: f('approved'),
        rejected: f('rejected'),
    });
    return {
        all: r.all.totalItems,
        submitted: r.submitted.totalItems,
        approved: r.approved.totalItems,
        rejected: r.rejected.totalItems,
    };
}
