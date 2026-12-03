import { i18n } from '../../i18n';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { customerGroupSuggest, customerSuggest } from '../../api/customersSuggest';
import type { FilterOption } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterBuilderTypes';
import { entityFilter } from '../../api/entityFilters';

const col = (field: string): string => i18n.global.t(`customers.list.columns.${field}`);

const NOT_FILTERED = { type: 'none' } as const;
const NUMBER_OPERATORS = ['eq', 'gt', 'gte', 'lt', 'lte', 'between'] as const;
const PICK_OPERATORS = ['in', 'notIn'] as const;

// The server computes these; the labels only name them.
export function innStatusOptions(): FilterOption[] {
    const t = i18n.global.t;
    return [
        { value: 'ok', label: t('customers.list.innStatusFilter.ok') },
        { value: 'missing', label: t('customers.list.innStatusFilter.missing') },
        { value: 'duplicate', label: t('customers.list.innStatusFilter.duplicate') },
    ];
}

export const PORTAL_STATES = ['none', 'invited', 'verified', 'active'] as const;
export type PortalState = (typeof PORTAL_STATES)[number];

export function portalStateOptions(): FilterOption[] {
    return PORTAL_STATES.map(value => ({
        value,
        label: i18n.global.t(`customers.list.portalState.${value}`),
    }));
}

export interface CustomersColumnOptions {
    managers?: FilterOption[];
    branches?: FilterOption[];
}

// Group and INN status default to hidden via CUSTOMERS_DEFAULT_HIDDEN.
// Discounts live in another plugin and cannot be filtered here.
export function buildCustomersColumns(
    options: CustomersColumnOptions = {},
): AdvancedDataTableColumn[] {
    return [
        {
            field: 'shortName',
            header: col('shortName'),
            sortField: 'shortName',
            width: 230,
            minWidth: 170,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            ...entityFilter('customer', {
                lookup: customerSuggest('shortName'),
                groupsLookup: customerGroupSuggest(),
            }),
            mobile: { primary: true },
        },
        {
            field: 'inn',
            header: col('inn'),
            sortField: 'inn',
            width: 120,
            minWidth: 120,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'reference',
            filterSuggest: customerSuggest('inn'),
            filterOperators: [...PICK_OPERATORS],
            filterNullable: true,
        },
        {
            field: 'manager',
            header: col('manager'),
            sortField: 'managerErpId',
            width: 150,
            minWidth: 110,
            priority: 6,
            filterConfig: NOT_FILTERED,
            ...(options.managers
                ? entityFilter('customerManager', {
                      options: options.managers,
                      serverField: 'managerErpId',
                  })
                : {}),
        },
        {
            field: 'branch',
            header: col('branch'),
            width: 130,
            minWidth: 100,
            priority: 4,
            filterConfig: NOT_FILTERED,
            ...entityFilter('branch', {
                options: options.branches ?? [],
                serverField: 'branchId',
            }),
            mobile: { hidden: true },
        },
        {
            field: 'group',
            header: col('group'),
            width: 140,
            minWidth: 110,
            priority: 1,
            filterConfig: NOT_FILTERED,
            filterType: 'reference',
            filterSuggest: customerGroupSuggest(),
            filterGroupSuggest: customerGroupSuggest(),
            filterTokenValues: true,
            filterField: 'erpGroupLabel',
            filterOperators: ['inGroup', 'notInGroup'],
            mobile: { hidden: true },
        },
        {
            field: 'innStatus',
            header: col('innStatus'),
            width: 130,
            minWidth: 110,
            priority: 1,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOperators: [...PICK_OPERATORS],
            filterOptions: innStatusOptions(),
            mobile: { hidden: true },
        },
        {
            field: 'portalState',
            header: col('portalState'),
            sortField: 'portalState',
            width: 160,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterField: 'portalState',
            filterOperators: [...PICK_OPERATORS],
            filterOptions: portalStateOptions(),
            mobile: { hidden: true },
        },
        {
            field: 'contact',
            header: col('contact'),
            width: 160,
            minWidth: 120,
            priority: 3,
            filterConfig: NOT_FILTERED,
            mobile: { hidden: true },
        },
        {
            field: 'creditLimit',
            header: col('creditLimit'),
            width: 120,
            minWidth: 110,
            priority: 5,
            align: 'end',
            sortField: 'creditLimit',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterOperators: [...NUMBER_OPERATORS],
            mobile: { hidden: true },
        },
        {
            field: 'creditBalance',
            header: col('creditBalance'),
            width: 160,
            minWidth: 150,
            priority: 7,
            sortField: 'creditBalance',
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterOperators: [...NUMBER_OPERATORS],
        },
        {
            field: 'discounts',
            header: col('discounts'),
            width: 140,
            minWidth: 130,
            priority: 2,
            filterConfig: NOT_FILTERED,
            mobile: { hidden: true },
        },
        {
            field: 'lastOrder',
            header: col('lastOrder'),
            sortField: 'lastOrderAt',
            filterField: 'lastOrderAt',
            width: 110,
            minWidth: 100,
            priority: 4,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
        },
        {
            field: 'isActive',
            header: col('isActive'),
            width: 110,
            minWidth: 110,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'boolean',
            mobile: { badge: true },
        },
        {
            field: 'contractScan',
            header: col('contractScan'),
            width: 150,
            minWidth: 130,
            priority: 1,
            filterConfig: NOT_FILTERED,
            filterType: 'boolean',
            filterField: 'hasUnscannedActiveContract',
            filterOperators: ['eq'],
            mobile: { hidden: true },
        },
    ];
}

export const CUSTOMERS_DEFAULT_HIDDEN = ['group', 'innStatus', 'contractScan'];
