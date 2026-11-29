import type {
    FilterColumn,
    FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { entityColumn } from './entityFilters';
import { memberLists, orUndefined } from './memberLists';
import type { PortalUserStatus } from './generated/graphql';

// Columns the portal users list can restore from the URL; options only matter for display.
export const USERS_FILTER_COLUMNS: FilterColumn[] = [
    { key: 'status', label: 'status', type: 'select', operators: ['in', 'notIn'], options: [] },
    entityColumn('department', { options: [], serverField: 'departmentId' }),
    entityColumn('branch', { options: [], serverField: 'branchId' }),
];

export interface PortalUserLists {
    statuses?: PortalUserStatus[];
    excludeStatuses?: PortalUserStatus[];
    departmentIds?: string[];
    excludeDepartmentIds?: string[];
    branchIds?: string[];
    excludeBranchIds?: string[];
}

export function conditionsToPortalUserLists(conditions: FilterCondition[]): PortalUserLists {
    const status = memberLists(conditions, 'status');
    const department = memberLists(conditions, 'department');
    const branch = memberLists(conditions, 'branch');
    return {
        statuses: orUndefined(status.in) as PortalUserStatus[] | undefined,
        excludeStatuses: orUndefined(status.notIn) as PortalUserStatus[] | undefined,
        departmentIds: orUndefined(department.in),
        excludeDepartmentIds: orUndefined(department.notIn),
        branchIds: orUndefined(branch.in),
        excludeBranchIds: orUndefined(branch.notIn),
    };
}
