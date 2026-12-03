import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territoryProduct.uncovered.columns.${field}`);

// Widths sum 760; the channel options are injected by the table.
export function buildProductUncoveredColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('customer'),
            sortField: 'name',
            width: 340,
            minWidth: 180,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
            mobile: { primary: true },
        },
        {
            field: 'channel',
            header: col('channel'),
            width: 240,
            minWidth: 140,
            priority: 8,
            filterConfig: NOT_FILTERED,
            ...entityFilter('salesChannel', {
                options: [],
                serverField: 'channelId',
                nullable: false,
            }),
        },
        {
            field: 'products',
            header: col('products'),
            sortField: 'uncovered',
            width: 180,
            minWidth: 130,
            priority: 9,
            align: 'end',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterField: 'uncovered',
            filterOperators: ['eq', 'gt', 'gte', 'lt', 'lte', 'between'],
            mobile: { badge: true },
        },
    ];
}
