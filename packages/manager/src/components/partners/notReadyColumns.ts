import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import { entityFilter } from '../../api/entityFilters';
import { NOT_READY_REASONS, notReadyReasonKey } from '../../api/notReadyCounterparties';

const NOT_FILTERED = { type: 'none' } as const;
const TEXT_OPERATORS = ['contains', 'notContains', 'eq', 'notEq'] as const;
const col = (field: string): string => tr(`partners.notReady.columns.${field}`);

// Reason and the orders flag are filtered as select columns; the query lifts them into server arguments.
export function buildNotReadyColumns(): AdvancedDataTableColumn[] {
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
            field: 'taxId',
            header: col('taxId'),
            width: 140,
            minWidth: 110,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterField: 'inn',
            filterOperators: [...TEXT_OPERATORS, 'isNull', 'notNull'],
        },
        {
            field: 'partner',
            header: col('partner'),
            width: 220,
            minWidth: 150,
            priority: 8,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'reason',
            header: col('reason'),
            width: 260,
            minWidth: 180,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterField: 'reason',
            filterOptions: NOT_READY_REASONS.map(value => ({
                value,
                get label() {
                    return tr(notReadyReasonKey(value));
                },
            })),
            filterOperators: ['in'],
        },
        {
            field: 'lastOrder',
            header: col('lastOrder'),
            width: 150,
            minWidth: 120,
            priority: 6,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'orders12',
            header: col('orders12'),
            width: 150,
            minWidth: 110,
            priority: 5,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterField: 'hadOrders',
            filterOptions: ['true', 'false'].map(value => ({
                value,
                get label() {
                    return tr(`partners.notReady.hadOrders.${value}`);
                },
            })),
            filterOperators: ['in'],
        },
    ];
}
