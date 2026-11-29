import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';
import {
    EXTERNAL_STATES,
    EXTERNAL_TYPES,
    externalStateLabelKey,
    externalTypeLabelKey,
} from '../../api/externalApprovalList';

const NOT_FILTERED = { type: 'none' } as const;
const options = (values: readonly string[], key: (v: string) => string) =>
    values.map(value => ({ value, label: tr(key(value)) }));

// Widths sum 1120, just under the ~1168px card at 1440px, so there is no horizontal scroll.
// Filtering is the toolbar Filter builder; the search box matches the document number.
export function buildExternalColumns(): AdvancedDataTableColumn[] {
    const header = (key: string): string => tr(`externalApprovals.list.columns.${key}`);
    return [
        {
            field: 'documentNumber',
            header: header('documentNumber'),
            sortField: 'documentNumber',
            width: 150,
            minWidth: 130,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
            mobile: { primary: true },
        },
        {
            field: 'createdAt',
            header: header('createdAt'),
            sortField: 'createdAt',
            width: 160,
            minWidth: 140,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
            filterOperators: ['before', 'after', 'between'],
        },
        {
            field: 'type',
            header: header('type'),
            sortField: 'type',
            width: 140,
            minWidth: 120,
            priority: 7,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options(EXTERNAL_TYPES, externalTypeLabelKey),
            filterOperators: ['in', 'notIn'],
        },
        {
            field: 'subject',
            header: header('subject'),
            sortField: 'subject',
            width: 240,
            minWidth: 180,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        {
            field: 'state',
            header: header('state'),
            sortField: 'state',
            width: 220,
            minWidth: 160,
            priority: 6,
            filterConfig: NOT_FILTERED,
            filterType: 'select',
            filterOptions: options(EXTERNAL_STATES, externalStateLabelKey),
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
        {
            field: 'link',
            header: header('link'),
            width: 210,
            minWidth: 170,
            priority: 5,
            filterConfig: NOT_FILTERED,
        },
    ];
}
