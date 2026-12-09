import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`partners.list.columns.${field}`);

// Number first, then the name; the counterparties column only counts the linked ones.
export function buildPartnerColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'number',
            header: col('number'),
            sortField: 'number',
            width: 140,
            minWidth: 120,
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
            width: 300,
            minWidth: 180,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'responsible',
            header: col('responsible'),
            width: 200,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
            ...entityFilter('administrator', { serverField: 'responsibleId' }),
        },
        {
            field: 'segment',
            header: col('segment'),
            sortField: 'segment',
            width: 160,
            minWidth: 120,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'relationshipType',
            header: col('relationshipType'),
            width: 170,
            minWidth: 130,
            priority: 5,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'counterparties',
            header: col('counterparties'),
            width: 140,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
    ];
}
