import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';
import { TERRITORY_STATUSES, territoryStatusKey } from '../../api/territories';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`territories.list.columns.${field}`);

// The stored `inactive` is filtered by its server value and shown as "closed".
const statusOptions = (): { value: string; label: string }[] =>
    TERRITORY_STATUSES.map(key => ({
        value: key === 'active' ? 'active' : 'inactive',
        label: tr(`territories.status.${territoryStatusKey(key)}`),
    }));

const typeOptions = (): { value: string; label: string }[] =>
    (['primary', 'product'] as const).map(value => ({
        value,
        label: tr(`territories.type.${value}`),
    }));

// Widths sum 1250; the picker options of department, channel and assignee are injected by the table.
export function buildTerritoryColumns(): AdvancedDataTableColumn[] {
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
            filterOperators: [...TEXT_OPERATORS],
            mobile: { primary: true },
        },
        {
            field: 'type',
            header: col('type'),
            width: 130,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: typeOptions(),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'department',
            header: col('department'),
            width: 190,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
            ...entityFilter('department', {
                options: [],
                serverField: 'departmentErpId',
                nullable: false,
            }),
        },
        {
            field: 'salesChannel',
            header: col('channel'),
            sortField: 'channelName',
            width: 150,
            minWidth: 130,
            priority: 6,
            filterConfig: NOT_FILTERED,
            ...entityFilter('salesChannel', {
                options: [],
                serverField: 'channelId',
                nullable: false,
            }),
        },
        {
            field: 'status',
            header: col('status'),
            sortField: 'status',
            width: 130,
            minWidth: 130,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: statusOptions(),
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
        {
            field: 'head',
            header: col('head'),
            width: 190,
            minWidth: 160,
            priority: 6,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customerManager', {
                options: [],
                serverField: 'headId',
                nullable: false,
            }),
        },
        {
            field: 'assignee',
            header: col('assignee'),
            width: 190,
            minWidth: 160,
            priority: 5,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customerManager', {
                options: [],
                serverField: 'assigneeId',
                nullable: false,
            }),
        },
        {
            field: 'members',
            header: col('members'),
            width: 120,
            minWidth: 120,
            priority: 4,
            filterConfig: NOT_FILTERED,
        },
    ];
}
