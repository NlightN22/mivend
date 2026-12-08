import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const col = (field: string): string => tr(`creditTerm.columns.${field}`);
const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;

const STATUSES = ['submitted', 'approved', 'rejected', 'returned', 'cancelled'] as const;

// Number first, then the creation date; the toolbar search box finds by the number.
export const CREDIT_TERM_COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'number',
        get header() {
            return col('number');
        },
        sortField: 'number',
        width: 130,
        priority: 10,
        minWidth: 120,
        required: true,
        filterConfig: NOT_FILTERED,
        filterType: 'string',
        filterOperators: [...TEXT_OPERATORS],
        mobile: { primary: true },
    },
    {
        field: 'createdAt',
        get header() {
            return col('createdAt');
        },
        sortField: 'createdAt',
        width: 150,
        priority: 9,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        filterType: 'date',
    },
    {
        field: 'customer',
        get header() {
            return col('customer');
        },
        sortField: 'counterpartyName',
        width: 220,
        priority: 8,
        minWidth: 160,
        filterConfig: NOT_FILTERED,
        filterType: 'string',
        filterField: 'counterpartyName',
        filterOperators: [...TEXT_OPERATORS],
    },
    {
        field: 'extraDays',
        get header() {
            return col('extraDays');
        },
        sortField: 'requestedExtraDays',
        width: 140,
        priority: 6,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        filterType: 'number',
        filterField: 'requestedExtraDays',
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        sortField: 'status',
        width: 150,
        priority: 7,
        minWidth: 130,
        filterConfig: NOT_FILTERED,
        filterType: 'select',
        filterOptions: STATUSES.map(value => ({
            value,
            get label() {
                return tr(`creditTerm.status.${value}`);
            },
        })),
        filterOperators: ['in', 'notIn'],
        mobile: { badge: true },
    },
    {
        field: 'decidedAt',
        get header() {
            return col('decidedAt');
        },
        sortField: 'decidedAt',
        width: 150,
        priority: 4,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        filterType: 'date',
        mobile: { hidden: true },
    },
    {
        field: 'justification',
        get header() {
            return col('justification');
        },
        width: 260,
        priority: 3,
        minWidth: 160,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
];
