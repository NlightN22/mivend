import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';
import { SITE_CHECK_CODES, checkKey } from '../../api/siteRegistry';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`sites.columns.${field}`);

const checkOptions = (): { value: string; label: string }[] =>
    SITE_CHECK_CODES.map(value => ({ value, label: tr(checkKey(value)) }));

// Name first; the partner and counterparty columns filter through the entity registry.
export function buildSiteColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('name'),
            sortField: 'name',
            width: 200,
            minWidth: 150,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
            mobile: { primary: true },
        },
        {
            field: 'number',
            header: col('number'),
            sortField: 'number',
            width: 130,
            minWidth: 110,
            priority: 4,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'address',
            header: col('address'),
            sortField: 'address',
            width: 280,
            minWidth: 200,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT_OPERATORS],
        },
        {
            field: 'customer',
            header: col('counterparty'),
            sortField: 'counterpartyName',
            width: 220,
            minWidth: 160,
            priority: 8,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customer', { serverField: 'counterpartyName' }),
        },
        {
            field: 'partner',
            header: col('partners'),
            width: 220,
            minWidth: 160,
            priority: 7,
            filterConfig: NOT_FILTERED,
            ...entityFilter('partner'),
        },
        {
            field: 'check',
            header: col('check'),
            width: 200,
            minWidth: 160,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterField: 'defects',
            filterOptions: checkOptions(),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'lastCheckedAt',
            header: col('lastCheckedAt'),
            sortField: 'lastCheckedAt',
            width: 150,
            minWidth: 130,
            priority: 3,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
        },
    ];
}
