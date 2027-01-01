import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';
import { contractTypeLabel, nonCreditTypes } from './contractTypes';

const col = (field: string): string => tr(`contracts.columns.${field}`);
const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;

const flag = (
    field: string,
    filterField: string,
    priority: number,
    hideOnMobile = true,
): AdvancedDataTableColumn => ({
    field,
    get header() {
        return col(field);
    },
    width: 120,
    priority,
    minWidth: 100,
    filterConfig: NOT_FILTERED,
    filterType: 'boolean',
    filterField,
    mobile: { hidden: hideOnMobile },
});

const figure = (
    field: string,
    sortField: string,
    priority: number,
    filterField = sortField,
): AdvancedDataTableColumn => ({
    field,
    get header() {
        return col(field);
    },
    sortField,
    width: 140,
    align: 'end',
    priority,
    minWidth: 110,
    filterConfig: NOT_FILTERED,
    filterType: 'number',
    filterField,
});

const day = (field: string, priority: number): AdvancedDataTableColumn => ({
    field,
    get header() {
        return col(field);
    },
    sortField: field,
    width: 150,
    priority,
    minWidth: 140,
    filterConfig: NOT_FILTERED,
    filterType: 'date',
});

// The register of every contract in the caller's scope; the search box matches the contract number.
export const REGISTER_COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'number',
        get header() {
            return col('number');
        },
        sortField: 'number',
        width: 140,
        priority: 10,
        minWidth: 130,
        required: true,
        filterConfig: NOT_FILTERED,
        filterType: 'string',
        filterOperators: [...TEXT_OPERATORS],
        mobile: { primary: true },
    },
    day('contractDate', 5),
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
        field: 'organization',
        get header() {
            return col('organization');
        },
        width: 200,
        priority: 7,
        minWidth: 140,
        filterConfig: NOT_FILTERED,
        ...entityFilter('organizationByErpId', { serverField: 'organizationId' }),
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        width: 160,
        priority: 9,
        minWidth: 150,
        filterConfig: NOT_FILTERED,
        mobile: { badge: true },
    },
    day('validFrom', 4),
    day('validTo', 9),
    flag('noTerm', 'noTerm', 3),
    flag('scanPresent', 'scanPresent', 8, false),
    flag('scanConfirmed', 'scanConfirmed', 2),
    figure('creditLimit', 'creditLimit', 7),
    figure('debtDaysLimit', 'debtDaysLimit', 3),
    figure('debt', 'debt', 6),
    {
        field: 'manager',
        get header() {
            return col('manager');
        },
        width: 180,
        priority: 2,
        minWidth: 130,
        filterConfig: NOT_FILTERED,
        ...entityFilter('customerManager', { serverField: 'managerErpId' }),
        mobile: { hidden: true },
    },
    {
        field: 'contractType',
        get header() {
            return col('contractType');
        },
        width: 160,
        priority: 3,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        filterType: 'select',
        filterOperators: ['eq', 'notEq'],
        get filterOptions() {
            return nonCreditTypes.value.map(value => ({ value, label: contractTypeLabel(value) }));
        },
    },
    flag('isActive', 'isActive', 1),
    {
        field: 'actions',
        get header() {
            return col('actions');
        },
        width: 220,
        priority: 10,
        minWidth: 200,
        filterConfig: NOT_FILTERED,
    },
];
