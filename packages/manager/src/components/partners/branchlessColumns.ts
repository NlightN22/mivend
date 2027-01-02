import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`partners.defects.branchless.columns.${field}`);

export function buildBranchlessColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('name'),
            width: 260,
            minWidth: 180,
            priority: 10,
            required: true,
            ...PLAIN,
            ...entityFilter('customer'),
            mobile: { primary: true },
        },
        {
            field: 'taxId',
            header: col('taxId'),
            width: 140,
            minWidth: 110,
            priority: 6,
            ...PLAIN,
            filterType: 'string',
            filterField: 'inn',
            filterOperators: [...TEXT_OPERATORS, 'isNull', 'notNull'],
        },
        {
            field: 'partner',
            header: col('partner'),
            width: 240,
            minWidth: 160,
            priority: 8,
            ...PLAIN,
        },
        {
            field: 'manager',
            header: col('manager'),
            width: 180,
            minWidth: 130,
            priority: 7,
            ...PLAIN,
        },
        {
            field: 'actions',
            header: col('actions'),
            width: 200,
            minWidth: 190,
            priority: 9,
            required: true,
            ...PLAIN,
        },
    ];
}
