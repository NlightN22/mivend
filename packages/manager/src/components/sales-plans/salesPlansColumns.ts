import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { lazyOptions, tr } from '../../utils/lazyLabels';
import { SALES_PLAN_STATUSES } from '../../api/salesPlans';
import { entityFilter } from '../../api/entityFilters';

const col = (field: string): string => tr(`salesPlans.list.columns.${field}`);

const SELECT_OPERATORS = ['eq', 'notEq'] as const;
const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq', 'isNull', 'notNull'] as const;

// Filtering is the toolbar Filter builder; the search box covers the plan number and the department.
export const SALES_PLANS_COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'number',
        get header() {
            return col('number');
        },
        sortField: 'number',
        width: 130,
        priority: 10,
        minWidth: 130,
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
        width: 130,
        priority: 4,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        filterType: 'date',
    },
    {
        field: 'period',
        get header() {
            return col('period');
        },
        sortField: 'periodStart',
        width: 190,
        priority: 9,
        minWidth: 170,
        filterConfig: NOT_FILTERED,
        filterType: 'date',
        filterField: 'periodStart',
    },
    {
        field: 'department',
        get header() {
            return col('department');
        },
        sortField: 'department',
        width: 220,
        priority: 8,
        minWidth: 160,
        filterConfig: NOT_FILTERED,
        ...entityFilter('department', { options: [], serverField: 'departmentErpId' }),
    },
    {
        field: 'owner',
        get header() {
            return col('owner');
        },
        width: 180,
        priority: 5,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        ...entityFilter('customerManager', {
            options: [],
            serverField: 'departmentManagerId',
            nullable: false,
        }),
        mobile: { hidden: true },
    },
    {
        field: 'basis',
        get header() {
            return col('basis');
        },
        width: 150,
        priority: 3,
        minWidth: 130,
        filterConfig: NOT_FILTERED,
        filterType: 'select',
        filterOptions: lazyOptions('salesPlans.basis', ['orders', 'sales']),
        filterOperators: [...SELECT_OPERATORS],
        mobile: { hidden: true },
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        sortField: 'status',
        width: 160,
        priority: 7,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        filterType: 'select',
        filterOptions: lazyOptions('salesPlans.status', SALES_PLAN_STATUSES),
        filterOperators: [...SELECT_OPERATORS],
        mobile: { badge: true },
    },
];

export const SALES_PLANS_DEFAULT_HIDDEN = ['basis'];
