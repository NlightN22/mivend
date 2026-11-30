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
            field: 'erpId',
            header: col('erpId'),
            width: 200,
            minWidth: 140,
            priority: 6,
            filterConfig: NOT_FILTERED,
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
