import type {
    FilterColumn,
    FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { entityColumn } from './entityFilters';
import { memberLists, orUndefined } from './memberLists';

// Columns the grants list restores from the URL; the grantee and the manager are staff accounts.
export const GRANTS_FILTER_COLUMNS: FilterColumn[] = [
    { key: 'status', label: 'status', type: 'select', operators: ['in', 'notIn'], options: [] },
    entityColumn('orderManager', { key: 'granteeName', options: [], nullable: false }),
    entityColumn('customerManager', { key: 'managerName', options: [], nullable: false }),
];

export interface GrantLists {
    statuses?: string[];
    excludeStatuses?: string[];
    granteeIds?: string[];
    excludeGranteeIds?: string[];
    managerIds?: string[];
    excludeManagerIds?: string[];
}

export function conditionsToGrantLists(conditions: FilterCondition[]): GrantLists {
    const status = memberLists(conditions, 'status');
    const grantee = memberLists(conditions, 'granteeName');
    const manager = memberLists(conditions, 'managerName');
    return {
        statuses: orUndefined(status.in),
        excludeStatuses: orUndefined(status.notIn),
        granteeIds: orUndefined(grantee.in),
        excludeGranteeIds: orUndefined(grantee.notIn),
        managerIds: orUndefined(manager.in),
        excludeManagerIds: orUndefined(manager.notIn),
    };
}
