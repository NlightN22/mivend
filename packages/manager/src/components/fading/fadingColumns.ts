import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`fadingCustomers.columns.${field}`);

const plain = (field: string, width: number, priority: number): AdvancedDataTableColumn => ({
    field,
    header: col(field),
    width,
    minWidth: width,
    priority,
    filterConfig: NOT_FILTERED,
});

export function buildFadingColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'customer',
            header: col('customer'),
            width: 240,
            minWidth: 180,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            mobile: { primary: true },
            ...entityFilter('customer'),
        },
        {
            ...plain('territory', 150, 7),
            filterType: 'string',
            filterField: 'territoryName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        {
            ...plain('assignee', 160, 8),
            ...entityFilter('territoryAssignee', { serverField: 'assigneeId', nullable: false }),
        },
        { ...plain('lastShipment', 130, 9), sortField: 'lastShipmentDate' },
        { ...plain('daysSince', 100, 9), align: 'end', sortField: 'daysSince' },
        { ...plain('medianGap', 110, 5), align: 'end' },
        { ...plain('shipmentDays', 110, 4), align: 'end' },
        { ...plain('amount', 130, 6), align: 'end' },
        { ...plain('state', 110, 10), mobile: { badge: true } },
    ];
}
