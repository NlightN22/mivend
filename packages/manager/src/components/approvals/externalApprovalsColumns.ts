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

// Widths sum past a 1440px page so the table fills the card; the fit logic shrinks the low priority ones.
// Filtering is the toolbar Filter builder; the search box matches the document number.
export function buildExternalColumns(): AdvancedDataTableColumn[] {
    const header = (key: string): string => tr(`externalApprovals.list.columns.${key}`);
    return [
        {
            field: 'documentNumber',
            header: header('documentNumber'),
            sortField: 'documentNumber',
            width: 170,
            minWidth: 140,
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
            width: 170,
            minWidth: 150,
            priority: 8,
            filterConfig: NOT_FILTERED,
            filterType: 'date',
            filterOperators: ['before', 'after', 'between'],
        },
        {
            field: 'type',
            header: header('type'),
            sortField: 'type',
            width: 170,
            minWidth: 130,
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
            width: 260,
            minWidth: 200,
            priority: 9,
            filterConfig: NOT_FILTERED,
            filterType: 'string',
            filterOperators: ['contains', 'notContains', 'eq', 'notEq'],
        },
        {
            field: 'state',
            header: header('state'),
            sortField: 'state',
            width: 230,
            minWidth: 170,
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
            width: 200,
            minWidth: 180,
            priority: 5,
            filterConfig: NOT_FILTERED,
        },
    ];
}
