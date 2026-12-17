import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';
import {
    REBATE_INTERVALS,
    REBATE_REVIEW_STATUSES,
    REBATE_SETTLEMENT_KINDS,
    REBATE_STATUSES,
    REBATE_TRANSFER_STATUSES,
} from '../../utils/rebateRegisterView';

const NOT_FILTERED = { type: 'none' } as const;
const NUMBER_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`commercialTerms.rebates.columns.${field}`);

const options = (prefix: string, values: readonly string[]): { value: string; label: string }[] =>
    values.map(value => ({ value, label: tr(`${prefix}.${value}`) }));

const numberColumn = (): AdvancedDataTableColumn => ({
    field: 'number',
    header: col('number'),
    sortField: 'number',
    width: 140,
    minWidth: 120,
    priority: 10,
    required: true,
    filterConfig: NOT_FILTERED,
    filterType: 'string',
    filterOperators: [...NUMBER_OPERATORS],
    mobile: { primary: true },
});

const partnerColumn = (): AdvancedDataTableColumn => ({
    field: 'partner',
    header: col('partner'),
    sortField: 'partnerName',
    width: 220,
    minWidth: 160,
    priority: 9,
    filterConfig: NOT_FILTERED,
    ...entityFilter('partner'),
});

const recipientColumn = (): AdvancedDataTableColumn => ({
    field: 'recipient',
    header: col('recipient'),
    width: 220,
    minWidth: 160,
    priority: 4,
    filterConfig: NOT_FILTERED,
});

const period = (
    field: 'periodFrom' | 'periodTo',
    priority: number,
    sortable = true,
): AdvancedDataTableColumn => ({
    field,
    header: col(field),
    sortField: sortable ? field : undefined,
    width: 130,
    minWidth: 120,
    priority,
    filterConfig: NOT_FILTERED,
    filterType: 'date',
});

// Number first, then the partner; the figures come from the accrual and the linked commitment.
export function buildAgreementColumns(): AdvancedDataTableColumn[] {
    return [
        numberColumn(),
        partnerColumn(),
        recipientColumn(),
        {
            field: 'partnerTerritory',
            header: col('territory'),
            width: 170,
            minWidth: 140,
            priority: 3,
            filterConfig: NOT_FILTERED,
            ...entityFilter('territory'),
            mobile: { hidden: true },
        },
        {
            field: 'brand',
            header: col('brand'),
            width: 150,
            minWidth: 130,
            priority: 2,
            filterConfig: NOT_FILTERED,
            ...entityFilter('brand'),
            mobile: { hidden: true },
        },
        {
            field: 'status',
            header: col('status'),
            sortField: 'status',
            width: 140,
            minWidth: 120,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options('partners.rebate.status', REBATE_STATUSES),
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
        period('periodFrom', 3),
        period('periodTo', 8),
        {
            field: 'settlementInterval',
            header: col('interval'),
            width: 150,
            minWidth: 130,
            priority: 2,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options('partners.rebate.interval', REBATE_INTERVALS),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'rate',
            header: col('rate'),
            width: 150,
            minWidth: 130,
            priority: 5,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'goal',
            header: col('goal'),
            width: 150,
            minWidth: 130,
            align: 'end',
            priority: 6,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'fulfilment',
            header: col('fulfilment'),
            width: 120,
            minWidth: 110,
            align: 'end',
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'expectedBonus',
            header: col('expectedBonus'),
            width: 160,
            minWidth: 140,
            align: 'end',
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'owner',
            header: col('responsible'),
            width: 180,
            minWidth: 150,
            priority: 4,
            filterConfig: NOT_FILTERED,
            ...entityFilter('administrator', { serverField: 'responsibleId' }),
        },
        {
            field: 'lastSettlement',
            header: col('lastSettlement'),
            width: 240,
            minWidth: 200,
            priority: 1,
            filterConfig: NOT_FILTERED,
        },
    ];
}

export function buildSettlementColumns(): AdvancedDataTableColumn[] {
    return [
        numberColumn(),
        {
            field: 'sourceNumber',
            header: col('source'),
            width: 140,
            minWidth: 120,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...NUMBER_OPERATORS],
        },
        partnerColumn(),
        recipientColumn(),
        period('periodFrom', 7, false),
        period('periodTo', 8),
        {
            field: 'factBase',
            header: col('base'),
            sortField: 'factBase',
            width: 160,
            minWidth: 140,
            align: 'end',
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterScale: 100,
        },
        {
            field: 'amount',
            header: col('amount'),
            sortField: 'amount',
            width: 150,
            minWidth: 130,
            align: 'end',
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'number',
            filterScale: 100,
        },
        {
            field: 'kind',
            header: col('kind'),
            sortField: undefined,
            width: 140,
            minWidth: 120,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options('rebatePages.settlement.kinds', REBATE_SETTLEMENT_KINDS),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'status',
            header: col('review'),
            sortField: 'status',
            width: 140,
            minWidth: 130,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options('rebatePages.settlement.statusNames', REBATE_REVIEW_STATUSES),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'erpTransferStatus',
            header: col('transfer'),
            width: 150,
            minWidth: 130,
            priority: 5,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options('partners.rebate.transfer', REBATE_TRANSFER_STATUSES),
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
    ];
}
