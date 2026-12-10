import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`partners.taxIdDefects.columns.${field}`);

// Name first; the reason is computed by the server and is not filterable.
export function buildTaxIdDefectColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('name'),
            width: 260,
            minWidth: 180,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customer'),
            mobile: { primary: true },
        },
        {
            field: 'erpId',
            header: col('erpId'),
            width: 150,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'taxId',
            header: col('taxId'),
            width: 150,
            minWidth: 120,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'inn',
            filterOperators: [...TEXT_OPERATORS, 'isNull', 'notNull'],
        },
        {
            field: 'reason',
            header: col('reason'),
            width: 170,
            minWidth: 140,
            priority: 8,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'group',
            header: col('group'),
            width: 200,
            minWidth: 140,
            priority: 6,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customerGroup'),
        },
        {
            field: 'manager',
            header: col('manager'),
            width: 170,
            minWidth: 130,
            priority: 5,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customerManager', { serverField: 'managerErpId' }),
        },
    ];
}
