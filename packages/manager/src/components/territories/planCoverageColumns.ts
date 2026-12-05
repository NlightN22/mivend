import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { lazyOptions, tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';
import { ASSIGNEE_STATES, PLAN_STATES, type CoverageType } from '../../api/planCoverage';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`planCoverage.columns.${field}`);
const NUMBER_OPERATORS = ['eq', 'gt', 'gte', 'lt', 'lte', 'between'] as const;

const name = (field: string, sortField: string): AdvancedDataTableColumn => ({
    field,
    header: col(field),
    sortField,
    width: 260,
    minWidth: 170,
    priority: 10,
    required: true,
    filterConfig: NOT_FILTERED,
    filterType: 'string',
    filterField: sortField,
    filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
    mobile: { primary: true },
});

const channel = (): AdvancedDataTableColumn => ({
    field: 'channel',
    header: col('channel'),
    width: 170,
    minWidth: 120,
    priority: 5,
    filterConfig: NOT_FILTERED,
    ...entityFilter('salesChannel', { serverField: 'channelId', nullable: false }),
});

const count = (field: string, label: string, badge = false): AdvancedDataTableColumn => ({
    field,
    header: col(label),
    sortField: field,
    width: 150,
    minWidth: 120,
    priority: 8,
    align: 'end',
    filterConfig: NOT_FILTERED,
    filterType: 'number',
    filterOperators: [...NUMBER_OPERATORS],
    mobile: badge ? { badge: true } : undefined,
});

export const outsideField = (type: CoverageType): 'outsideCustomers' | 'outsidePairs' =>
    type === 'product' ? 'outsidePairs' : 'outsideCustomers';

export function buildPlanStateColumns(type: CoverageType): AdvancedDataTableColumn[] {
    return [
        name('territory', 'territoryName'),
        channel(),
        {
            field: 'planState',
            header: col('planState'),
            width: 180,
            minWidth: 150,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOperators: ['eq', 'notEq'],
            filterOptions: lazyOptions('planCoverage.state', PLAN_STATES),
            mobile: { badge: true },
        },
        count('members', 'members'),
        {
            // Not the territoryAssignee entity: only whether somebody is assigned.
            field: 'staffing',
            filterField: 'assignee',
            header: col('assignee'),
            width: 150,
            minWidth: 130,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOperators: ['eq', 'notEq'],
            filterOptions: lazyOptions('planCoverage.assignee', ASSIGNEE_STATES),
        },
        { ...count(outsideField(type), outsideField(type)), width: 200, minWidth: 190 },
    ];
}

export function buildOutsideColumns(type: CoverageType): AdvancedDataTableColumn[] {
    return [
        name('customer', 'counterpartyName'),
        {
            field: 'territory',
            header: col('territory'),
            sortField: 'territoryName',
            width: 230,
            minWidth: 150,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'territoryName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        channel(),
        {
            field: 'since',
            header: col('since'),
            sortField: 'since',
            width: 150,
            minWidth: 130,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
        },
        ...(type === 'product'
            ? [{ ...count('outsidePairs', 'outsidePairs', true), width: 190, minWidth: 180 }]
            : []),
    ];
}
