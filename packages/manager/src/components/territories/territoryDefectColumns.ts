import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;

export function buildTerritoryDefectColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`territories.defects.columns.${field}`);
    return [
        {
            field: 'name',
            header: col('name'),
            width: 420,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            mobile: { primary: true },
        },
        {
            field: 'channel',
            header: col('channel'),
            width: 220,
            minWidth: 140,
            priority: 7,
            ...PLAIN,
        },
        {
            field: 'problem',
            header: col('problem'),
            width: 380,
            minWidth: 200,
            priority: 9,
            ...PLAIN,
            mobile: { badge: true },
        },
    ];
}
