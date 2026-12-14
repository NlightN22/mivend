import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';

const PLAIN = { filterConfig: { type: 'none' } } as const;

export function buildVacancyColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`positions.vacancies.columns.${field}`);
    return [
        {
            field: 'position',
            header: col('position'),
            width: 260,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            filterType: 'string',
            filterField: 'positionName',
            mobile: { primary: true },
        },
        {
            field: 'heads',
            header: col('heads'),
            width: 240,
            minWidth: 160,
            priority: 8,
            ...PLAIN,
            ...entityFilter('territoryHead', { serverField: 'headId' }),
        },
        { field: 'since', header: col('since'), width: 150, minWidth: 120, priority: 7, ...PLAIN },
        {
            field: 'territories',
            header: col('territories'),
            width: 320,
            minWidth: 200,
            priority: 9,
            ...PLAIN,
        },
        {
            field: 'actions',
            header: col('actions'),
            width: 140,
            minWidth: 120,
            priority: 10,
            ...PLAIN,
        },
    ];
}
