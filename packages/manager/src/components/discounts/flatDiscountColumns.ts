import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { i18n } from '../../i18n';

const col = (field: string): string => i18n.global.t(`discounts.flat.columns.${field}`);
const NOT_FILTERED = { type: 'none' } as const;

// Filtering is the toolbar Filter builder (partner, counterparty); the server fixes the order, so nothing sorts.
export function buildFlatDiscountColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('name'),
            width: 280,
            priority: 10,
            minWidth: 200,
            required: true,
            filterConfig: NOT_FILTERED,
            ...entityFilter('partner'),
            mobile: { primary: true },
        },
        {
            field: 'customer',
            header: col('customer'),
            width: 120,
            priority: 3,
            minWidth: 100,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customer'),
        },
        {
            field: 'percent',
            header: col('percent'),
            width: 120,
            priority: 9,
            minWidth: 100,
            align: 'end',
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'source',
            header: col('source'),
            width: 190,
            priority: 6,
            minWidth: 150,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'validFrom',
            header: col('validFrom'),
            width: 140,
            priority: 7,
            minWidth: 130,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'lastOrderAt',
            header: col('lastOrderAt'),
            width: 150,
            priority: 8,
            minWidth: 140,
            filterConfig: NOT_FILTERED,
        },
    ];
}
