import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`salesPlanFrozen.columns.${field}`);

const partner = (width: number): AdvancedDataTableColumn => ({
    field: 'partner',
    header: col('partner'),
    sortField: 'partner',
    width,
    minWidth: 180,
    priority: 10,
    required: true,
    filterConfig: NOT_FILTERED,
    ...entityFilter('partner'),
    mobile: { primary: true },
});

const money = (field: string, priority: number, width: number): AdvancedDataTableColumn => ({
    field,
    header: col(field),
    width,
    minWidth: width,
    priority,
    align: 'end',
    filterConfig: NOT_FILTERED,
});

// A count KPI has no figures per partner: the list is the total base only.
export function buildFrozenPartnerColumns(
    withTotal = false,
    count = false,
    withCycle = false,
): AdvancedDataTableColumn[] {
    const columns: AdvancedDataTableColumn[] = [
        partner(220),
        {
            field: 'membership',
            header: col('membership'),
            width: 220,
            minWidth: 180,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOperators: ['in', 'notIn'],
            filterOptions: ['member', 'added'].map(value => ({
                value,
                label: tr(`salesPlanFrozen.membership.${value}`),
            })),
            mobile: { badge: true },
        },
        {
            ...money('amount', 9, 140),
            sortField: 'amount',
            filterType: 'number',
            filterScale: 100,
            filterOperators: ['eq', 'gt', 'gte', 'lt', 'lte', 'between'],
        },
        money('proposal', 5, 175),
        money('fact', 8, 120),
        money('gap', 7, 195),
        ...(withTotal ? [money('partnerTotal', 8, 175)] : []),
        ...(withCycle
            ? [
                  {
                      ...money('cycle', 4, 200),
                      header: tr('cycleWindows.column'),
                      align: 'start' as const,
                  },
              ]
            : []),
    ];
    return count ? columns.slice(0, 2) : columns;
}

export function buildFrozenPairColumns(): AdvancedDataTableColumn[] {
    const date = (field: string, priority: number): AdvancedDataTableColumn => ({
        field,
        header: col(field),
        width: 130,
        minWidth: 110,
        priority,
        filterConfig: NOT_FILTERED,
    });
    return [
        partner(220),
        {
            field: 'productName',
            header: col('product'),
            sortField: 'productName',
            width: 260,
            minWidth: 180,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT],
        },
        {
            field: 'productCode',
            header: col('productCode'),
            width: 180,
            minWidth: 150,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: [...TEXT],
        },
        {
            field: 'productTerritory',
            header: col('productTerritory'),
            width: 240,
            minWidth: 235,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterField: 'productTerritoryId',
            filterOptions: [],
            filterOperators: ['in', 'notIn'],
        },
        { ...date('validFrom', 7), sortField: 'validFrom', filterType: 'date' },
        date('validTo', 5),
    ];
}
