import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territoryProduct.uncovered.columns.${field}`);

// Widths sum 760.
export function buildProductUncoveredColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('customer'),
            width: 340,
            minWidth: 180,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            mobile: { primary: true },
        },
        {
            field: 'channel',
            header: col('channel'),
            width: 240,
            minWidth: 140,
            priority: 8,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'products',
            header: col('products'),
            width: 180,
            minWidth: 130,
            priority: 9,
            align: 'end',
            filterConfig: NOT_FILTERED,
            mobile: { badge: true },
        },
    ];
}
