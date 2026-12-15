import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';
import { contractTypeLabel, nonCreditTypes } from './contractTypes';

const col = (field: string): string => tr(`contracts.columns.${field}`);
const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;

// The worklist is ordered by the end of the term; the search box matches the contract number.
export const EXPIRING_COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'number',
        get header() {
            return col('number');
        },
        sortField: 'number',
        width: 140,
        priority: 10,
        minWidth: 120,
        required: true,
        filterConfig: NOT_FILTERED,
        filterType: 'string',
        filterOperators: [...TEXT_OPERATORS],
        mobile: { primary: true },
    },
    {
        field: 'validTo',
        get header() {
            return col('validTo');
        },
        sortField: 'validTo',
        width: 130,
        priority: 9,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        filterType: 'date',
        mobile: { badge: true },
    },
    {
        field: 'counterparty',
        get header() {
            return col('counterparty');
        },
        sortField: 'counterpartyName',
        width: 240,
        priority: 8,
        minWidth: 160,
        filterConfig: NOT_FILTERED,
        ...entityFilter('customer', { serverField: 'counterpartyName' }),
        filterOperators: ['in', 'notIn'],
    },
    {
        field: 'name',
        get header() {
            return col('name');
        },
        sortField: 'name',
        width: 220,
        priority: 6,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        filterType: 'string',
        filterOperators: [...TEXT_OPERATORS],
    },
    {
        field: 'organization',
        get header() {
            return col('organization');
        },
        width: 200,
        priority: 5,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        ...entityFilter('organizationByErpId', { serverField: 'organizationId' }),
    },
    {
        field: 'contractType',
        get header() {
            return col('contractType');
        },
        width: 160,
        priority: 4,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        filterType: 'select',
        filterOperators: ['eq', 'notEq'],
        get filterOptions() {
            return nonCreditTypes.value.map(value => ({ value, label: contractTypeLabel(value) }));
        },
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        width: 130,
        priority: 7,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'actions',
        get header() {
            return col('actions');
        },
        width: 130,
        priority: 8,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
    },
];
