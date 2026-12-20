import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;

export function buildHierarchyGapColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`partners.defects.hierarchy.columns.${field}`);
    return [
        {
            field: 'name',
            header: col('name'),
            width: 280,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            filterType: 'string',
            filterOperators: ['contains'],
            mobile: { primary: true },
        },
        { field: 'erpId', header: col('erpId'), width: 200, minWidth: 140, priority: 6, ...PLAIN },
        { field: 'state', header: col('state'), width: 220, minWidth: 160, priority: 8, ...PLAIN },
        {
            field: 'subordinates',
            header: col('subordinates'),
            width: 160,
            minWidth: 130,
            priority: 9,
            ...PLAIN,
        },
        {
            field: 'nextHead',
            header: col('nextHead'),
            width: 260,
            minWidth: 180,
            priority: 7,
            ...PLAIN,
        },
    ];
}
