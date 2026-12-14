import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`territories.members.columns.${field}`);

export function buildMemberColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'name',
            header: col('name'),
            width: 360,
            minWidth: 200,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            mobile: { primary: true },
        },
        {
            field: 'number',
            header: col('number'),
            width: 140,
            minWidth: 110,
            priority: 9,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'kind',
            header: col('kind'),
            width: 130,
            minWidth: 100,
            priority: 5,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'counterparties',
            header: col('counterparties'),
            width: 170,
            minWidth: 130,
            priority: 6,
            align: 'end',
            filterConfig: NOT_FILTERED,
            mobile: { badge: true },
        },
        {
            field: 'validFrom',
            header: col('validFrom'),
            width: 150,
            minWidth: 130,
            priority: 8,
            filterConfig: NOT_FILTERED,
        },
        {
            field: 'validTo',
            header: col('validTo'),
            width: 150,
            minWidth: 130,
            priority: 7,
            filterConfig: NOT_FILTERED,
        },
    ];
}
