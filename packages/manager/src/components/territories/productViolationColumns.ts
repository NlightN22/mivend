import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { VIOLATION_STATUSES, VIOLATION_TYPES } from '../../api/territoryProductCoverage';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territoryProduct.productCoverage.columns.${field}`);

const typeOptions = (): { value: string; label: string }[] =>
    VIOLATION_TYPES.map(value => ({
        value,
        label: tr(`territoryProduct.productCoverage.types.${value}`),
    }));
const statusOptions = (): { value: string; label: string }[] =>
    VIOLATION_STATUSES.map(value => ({
        value,
        label: tr(`territoryProduct.productCoverage.statuses.${value}`),
    }));

// Widths sum 1370; the territory options are injected by the table.
export function buildProductViolationColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'type',
            header: col('type'),
            sortField: 'type',
            width: 200,
            minWidth: 190,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: typeOptions(),
            filterOperators: ['in', 'notIn'],
            mobile: { primary: true },
        },
        {
            field: 'status',
            header: col('status'),
            width: 130,
            minWidth: 120,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: statusOptions(),
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
        {
            field: 'territory',
            header: col('territory'),
            width: 220,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterField: 'territoryId',
            filterOptions: [],
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'otherTerritory',
            header: col('otherTerritory'),
            width: 220,
            minWidth: 160,
            priority: 6,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'counterparty',
            header: col('counterparty'),
            width: 220,
            minWidth: 160,
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'productCount',
            header: col('productCount'),
            sortField: 'productCount',
            width: 120,
            minWidth: 100,
            priority: 5,
            align: 'end',
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'detectedAt',
            header: col('detectedAt'),
            sortField: 'detectedAt',
            width: 140,
            minWidth: 120,
            priority: 4,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
        },
        {
            field: 'actions',
            header: col('actions'),
            width: 120,
            minWidth: 100,
            priority: 3,
            filterConfig: NOT_FILTERED,
        },
    ];
}
