import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { DISCOUNT_STATUS_OPTIONS } from '../../api/discounts';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`marketing.columns.${field}`);

export const MARKETING_SCOPES = ['all', 'customers'] as const;

// Field names equal the server's filter whitelist; the product group options are filled by the table once they load.
export function buildMarketingColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'number',
            header: col('number'),
            sortField: 'number',
            width: 150,
            minWidth: 130,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
            mobile: { primary: true },
        },
        {
            field: 'title',
            header: col('title'),
            sortField: 'title',
            width: 240,
            minWidth: 170,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'createdAt',
            header: col('createdAt'),
            sortField: 'createdAt',
            width: 120,
            minWidth: 120,
            priority: 3,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
            mobile: { hidden: true },
        },
        {
            field: 'kind',
            header: col('kind'),
            sortField: 'kind',
            width: 140,
            minWidth: 120,
            priority: 4,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: [{ value: 'discount', label: tr('marketing.kind.discount') }],
            mobile: { hidden: true },
        },
        {
            field: 'productGroup',
            header: col('productGroup'),
            sortField: 'productGroup',
            width: 160,
            minWidth: 130,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: [],
        },
        {
            field: 'percent',
            header: col('percent'),
            sortField: 'percent',
            width: 110,
            minWidth: 100,
            priority: 8,
            align: 'end',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
        },
        {
            field: 'scope',
            header: col('scope'),
            sortField: 'scope',
            width: 150,
            minWidth: 130,
            priority: 5,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: MARKETING_SCOPES.map(value => ({
                value,
                label: tr(`marketing.scope.${value}`),
            })),
            mobile: { hidden: true },
        },
        {
            field: 'periodFrom',
            header: col('periodFrom'),
            sortField: 'periodFrom',
            width: 120,
            minWidth: 120,
            priority: 2,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
            mobile: { hidden: true },
        },
        {
            field: 'periodTo',
            header: col('periodTo'),
            sortField: 'periodTo',
            width: 120,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
        },
        {
            field: 'status',
            header: col('status'),
            sortField: 'status',
            width: 160,
            minWidth: 150,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: DISCOUNT_STATUS_OPTIONS.map(o => ({ ...o })),
            mobile: { badge: true },
        },
    ];
}

export const MARKETING_HIDDEN_BY_DEFAULT = ['createdAt', 'periodFrom'];
