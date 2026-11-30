import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territories.plans.columns.${field}`);

export function buildPlanColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'number',
            header: col('number'),
            width: 180,
            minWidth: 140,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            mobile: { primary: true },
        },
        {
            field: 'period',
            header: col('period'),
            width: 240,
            minWidth: 180,
            priority: 8,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'status',
            header: col('status'),
            width: 160,
            minWidth: 120,
            priority: 9,
            filterConfig: NOT_FILTERED,
            mobile: { badge: true },
        },
        {
            field: 'warning',
            header: col('warning'),
            width: 320,
            minWidth: 160,
            priority: 5,
            filterConfig: NOT_FILTERED,
        },
    ];
}
