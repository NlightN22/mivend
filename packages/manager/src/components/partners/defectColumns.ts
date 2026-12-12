import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { entityFilter } from '../../api/entityFilters';
import { tr } from '../../utils/lazyLabels';

const NOT_FILTERED = { type: 'none' } as const;
const PLAIN = { filterConfig: NOT_FILTERED } as const;

// The group filter reaches the whole subtree of the chosen group; `serverField` is the list's own name for it.
const groupColumn = (header: string, serverField?: string): AdvancedDataTableColumn => ({
    field: 'group',
    header,
    width: 200,
    minWidth: 140,
    priority: 6,
    ...PLAIN,
    ...entityFilter('customerGroup', serverField ? { serverField } : {}),
});

export function buildUnmanagedColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`partners.defects.unmanaged.columns.${field}`);
    return [
        {
            field: 'name',
            header: col('name'),
            width: 280,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            mobile: { primary: true },
        },
        {
            field: 'number',
            header: col('number'),
            width: 140,
            minWidth: 110,
            priority: 9,
            ...PLAIN,
        },
        groupColumn(col('group'), 'counterpartyName'),
        {
            field: 'erpManagers',
            header: col('erpManagers'),
            width: 260,
            minWidth: 180,
            priority: 7,
            ...PLAIN,
        },
        {
            field: 'counterparties',
            header: col('counterparties'),
            width: 140,
            minWidth: 110,
            priority: 5,
            ...PLAIN,
        },
    ];
}

export function buildPortalUserColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`partners.defects.portalUsers.columns.${field}`);
    return [
        {
            field: 'counterparty',
            header: col('counterparty'),
            width: 260,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            mobile: { primary: true },
        },
        groupColumn(col('group')),
        { field: 'email', header: col('email'), width: 240, minWidth: 180, priority: 9, ...PLAIN },
        { field: 'name', header: col('name'), width: 180, minWidth: 140, priority: 7, ...PLAIN },
        { field: 'role', header: col('role'), width: 150, minWidth: 130, priority: 5, ...PLAIN },
    ];
}

export function buildSiteDefectColumns(): AdvancedDataTableColumn[] {
    const col = (field: string): string => tr(`partners.sites.defects.columns.${field}`);
    return [
        {
            field: 'address',
            header: col('address'),
            width: 300,
            minWidth: 200,
            priority: 10,
            required: true,
            ...PLAIN,
            mobile: { primary: true },
        },
        {
            field: 'problem',
            header: col('problem'),
            width: 190,
            minWidth: 150,
            priority: 9,
            ...PLAIN,
        },
        { field: 'owner', header: col('owner'), width: 240, minWidth: 180, priority: 8, ...PLAIN },
        groupColumn(col('group'), 'counterpartyName'),
        {
            field: 'source',
            header: col('source'),
            width: 170,
            minWidth: 140,
            priority: 4,
            ...PLAIN,
        },
    ];
}
