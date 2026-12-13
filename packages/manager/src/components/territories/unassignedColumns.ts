import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territories.coverage.columns.${field}`);

// Widths sum 1020.
export function buildUnassignedColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('name'),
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
            field: 'group',
            header: col('group'),
            sortField: 'groupName',
            width: 260,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'groupName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        {
            field: 'reason',
            header: col('reason'),
            width: 260,
            minWidth: 180,
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'daysWithout',
            header: col('daysWithout'),
            sortField: 'daysWithout',
            width: 160,
            minWidth: 130,
            priority: 9,
            align: 'end',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterOperators: ['eq', 'gt', 'gte', 'lt', 'lte', 'between'],
            mobile: { badge: true },
        },
    ];
}
