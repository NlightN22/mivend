import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';
import { PARTNER_STATUSES } from '../../api/partners';
import { LIFECYCLE_STATES } from '../../api/partnerLifecycle';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`partners.list.columns.${field}`);

const statusOptions = (): { value: string; label: string }[] =>
    PARTNER_STATUSES.map(value => ({ value, label: tr(`partners.status.${value}`) }));

const lifecycleOptions = (): { value: string; label: string }[] =>
    LIFECYCLE_STATES.map(value => ({ value, label: tr(`partners.lifecycle.states.${value}`) }));

// Number first, then the name; the counterparties column only counts the linked ones.
export function buildPartnerColumns(withCommitments = true): AdvancedDataTableColumn[] {
    const columns: AdvancedDataTableColumn[] = [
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
            field: 'name',
            header: col('name'),
            sortField: 'name',
            width: 190,
            minWidth: 150,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'responsible',
            header: col('responsible'),
            width: 120,
            minWidth: 110,
            priority: 8,
            filterConfig: NOT_FILTERED,
            ...entityFilter('administrator', { serverField: 'responsibleId' }),
        },
        {
            field: 'status',
            header: col('status'),
            sortField: 'status',
            width: 120,
            minWidth: 110,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: statusOptions(),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'lifecycleState',
            header: col('lifecycleState'),
            width: 150,
            minWidth: 130,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: lifecycleOptions(),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'reviewReason',
            header: col('reviewReason'),
            width: 210,
            minWidth: 190,
            priority: 5,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: ['isNull', 'notNull', 'eq', 'notEq'],
        },
        {
            field: 'counterparties',
            header: col('counterparties'),
            width: 150,
            minWidth: 140,
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'commitments',
            header: col('commitments'),
            width: 170,
            minWidth: 150,
            priority: 4,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'createdAt',
            header: col('createdAt'),
            sortField: 'createdAt',
            width: 140,
            minWidth: 130,
            priority: 3,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
        },
    ];
    return withCommitments ? columns : columns.filter(c => c.field !== 'commitments');
}
