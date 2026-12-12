import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;

// A group is contiguous because the server orders by the shared name; the key column names it.
export function buildSimilarNameColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`partners.defects.similar.columns.${field}`);
    return [
        {
            field: 'name',
            header: col('name'),
            width: 260,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
            mobile: { primary: true },
        },
        {
            field: 'groupKey',
            header: col('groupKey'),
            width: 220,
            minWidth: 160,
            priority: 9,
            ...PLAIN,
        },
        {
            field: 'groupSize',
            header: col('groupSize'),
            width: 120,
            minWidth: 100,
            priority: 8,
            ...PLAIN,
            filterType: 'number',
            filterOperators: ['gte', 'lte', 'eq'],
        },
        {
            field: 'number',
            header: col('number'),
            width: 140,
            minWidth: 110,
            priority: 7,
            ...PLAIN,
        },
        {
            field: 'responsible',
            header: col('responsible'),
            width: 180,
            minWidth: 130,
            priority: 6,
            ...PLAIN,
            ...entityFilter('administrator', { serverField: 'responsibleId' }),
        },
        {
            field: 'taxIds',
            header: col('taxIds'),
            width: 220,
            minWidth: 150,
            priority: 5,
            ...PLAIN,
            filterType: 'string',
            filterField: 'inn',
            filterOperators: ['contains'],
        },
        {
            field: 'counterparties',
            header: col('counterparties'),
            width: 140,
            minWidth: 110,
            priority: 4,
            ...PLAIN,
        },
        {
            field: 'group',
            header: col('group'),
            width: 200,
            minWidth: 140,
            priority: 3,
            ...PLAIN,
            ...entityFilter('customerGroup', { serverField: 'counterpartyName' }),
        },
        {
            field: 'createdAt',
            header: col('createdAt'),
            width: 130,
            minWidth: 110,
            priority: 2,
            ...PLAIN,
        },
    ];
}
