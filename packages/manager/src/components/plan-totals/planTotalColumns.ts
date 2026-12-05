import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`planTotals.columns.${field}`);

const money = (field: string, width: number, priority: number): AdvancedDataTableColumn => ({
    field,
    header: col(field),
    width,
    minWidth: width,
    priority,
    align: 'end',
    filterConfig: NOT_FILTERED,
});

const name = (field: string, header: string): AdvancedDataTableColumn => ({
    field,
    header: col(header),
    width: 260,
    minWidth: 180,
    priority: 10,
    required: true,
    filterConfig: NOT_FILTERED,
    mobile: { primary: true },
});

const marks = (): AdvancedDataTableColumn => ({
    field: 'marks',
    header: col('marks'),
    width: 300,
    minWidth: 220,
    priority: 7,
    filterConfig: NOT_FILTERED,
});

export function buildCustomerTotalColumns(): AdvancedDataTableColumn[] {
    return [
        {
            ...name('customer', 'customer'),
            sortField: 'counterpartyName',
            filterType: 'string',
            filterField: 'counterpartyName',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        { ...money('total', 180, 9), sortField: 'total' },
        money('primaryAmount', 200, 6),
        money('productAmount', 210, 5),
        marks(),
    ];
}

export function buildTeamTotalColumns(): AdvancedDataTableColumn[] {
    return [
        name('person', 'person'),
        { ...money('customers', 120, 6) },
        money('total', 150, 9),
        money('primaryAmount', 200, 5),
        money('productAmount', 210, 4),
        marks(),
    ];
}
