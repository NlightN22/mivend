import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { tr } from '../../utils/lazyLabels';

const col = (field: string): string => tr(`partners.sites.defects.columns.${field}`);

export function buildSiteDefectColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'address',
            header: col('address'),
            width: 320,
            minWidth: 200,
            priority: 10,
            required: true,
            filterConfig: { type: 'none' },
            mobile: { primary: true },
        },
        {
            field: 'problem',
            header: col('problem'),
            width: 200,
            minWidth: 150,
            priority: 9,
            filterConfig: { type: 'none' },
        },
        {
            field: 'owner',
            header: col('owner'),
            width: 260,
            minWidth: 180,
            priority: 8,
            filterConfig: { type: 'none' },
        },
        {
            field: 'source',
            header: col('source'),
            width: 180,
            minWidth: 140,
            priority: 6,
            filterConfig: { type: 'none' },
        },
    ];
}
