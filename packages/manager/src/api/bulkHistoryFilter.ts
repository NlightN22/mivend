import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { entityColumn } from './entityFilters';
import type { BulkBatchFilter } from './generated/graphql';

export interface BulkHistoryFilters {
    search: string;
    view: string;
    conditions: FilterCondition[];
}

export const BLANK_HISTORY_FILTERS: BulkHistoryFilters = {
    search: '',
    view: 'all',
    conditions: [],
};

export const HISTORY_VIEWS = [
    { key: 'all', status: '' },
    { key: 'running', status: 'running' },
    { key: 'done', status: 'done' },
    { key: 'partial', status: 'partial' },
    { key: 'stopped', status: 'stopped' },
    { key: 'failed', status: 'failed' },
] as const;

export const HISTORY_SORT_FIELDS = ['createdAt', 'number', 'operationType', 'status'];

export const HISTORY_FILTER_COLUMNS: FilterColumn[] = [
    { key: 'date', label: 'Date', type: 'date', operators: ['before', 'after', 'between'] },
    {
        key: 'operation',
        label: 'Operation',
        type: 'select',
        operators: ['in', 'notIn'],
        options: [],
    },
    {
        key: 'result',
        label: 'Result',
        type: 'select',
        operators: ['in', 'notIn'],
        serverField: 'status',
    },
    entityColumn('orderManager', { key: 'createdBy', options: [], nullable: false }),
];

function nextDay(date: string): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
}

// The history query takes a small fixed filter, not the generic Vendure one; each condition maps by hand.
export function toBatchFilter(filters: BulkHistoryFilters): BulkBatchFilter {
    const filter: BulkBatchFilter = {};
    const view = HISTORY_VIEWS.find(v => v.key === filters.view);
    if (view?.status) filter.status = view.status;
    const digits = filters.search.replace(/\D/g, '');
    if (digits) filter.numberPrefix = digits;
    for (const c of filters.conditions) {
        const picked = Array.isArray(c.value) ? c.value : [c.value];
        const exclude = c.operator === 'notIn';
        if (c.columnKey === 'result' && picked.length) {
            delete filter.status;
            if (exclude) filter.excludeStatuses = picked;
            else filter.statuses = picked;
        } else if (c.columnKey === 'operation' && picked.length) {
            if (exclude) filter.excludeOperationTypes = picked;
            else filter.operationTypes = picked;
        } else if (c.columnKey === 'createdBy' && picked.length) {
            if (exclude) filter.excludeCreatedByIds = picked;
            else filter.createdByIds = picked;
        } else if (c.columnKey === 'date') {
            if (c.operator === 'after' && typeof c.value === 'string')
                filter.createdFrom = nextDay(c.value);
            else if (c.operator === 'before' && typeof c.value === 'string')
                filter.createdTo = c.value;
            else if (c.operator === 'between' && Array.isArray(c.value)) {
                filter.createdFrom = c.value[0];
                filter.createdTo = nextDay(c.value[1]);
            }
        }
    }
    return filter;
}

export function conditionsToUrl(conditions: FilterCondition[]): string {
    return conditionsToQuery(conditions);
}

export function conditionsFromUrl(value: string): FilterCondition[] {
    return conditionsFromQuery(value, HISTORY_FILTER_COLUMNS);
}
