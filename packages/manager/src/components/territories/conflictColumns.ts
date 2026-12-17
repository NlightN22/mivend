import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;

export function buildConflictColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`territoryConflicts.columns.${field}`);
    return [
        {
            field: 'partner',
            header: col('partner'),
            width: 280,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            mobile: { primary: true },
        },
        {
            field: 'channel',
            header: col('channel'),
            width: 160,
            minWidth: 120,
            priority: 7,
            ...PLAIN,
        },
        {
            field: 'member',
            header: col('member'),
            width: 220,
            minWidth: 160,
            priority: 9,
            ...PLAIN,
        },
        {
            field: 'territories',
            header: col('territories'),
            width: 380,
            minWidth: 220,
            priority: 8,
            ...PLAIN,
        },
    ];
}
