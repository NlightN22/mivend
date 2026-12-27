import { ID } from '@vendure/common/lib/shared-types';

// 'linked' exists only for the partner resource: read-only visibility through visible counterparties.
export type AccessScopeKind = 'linked' | 'own' | 'department' | 'all';

export interface AccessScope {
    kind: AccessScopeKind;
    administratorId?: ID;
    departmentId?: string;
    branchId?: string;
    // Administrator ids of managers whose clients are also visible, from active visibility grants.
    grantedManagerIds?: string[];
    // Subordinates of the viewer at any depth (administrator ids): READ visibility only, never a write right (#467).
    teamManagerIds?: string[];
    // The team exceeded the ceiling: a clause that asks for the team is refused, never silently narrowed.
    teamTooLarge?: true;
}

export const loggerCtx = 'AccessControlPlugin';

export const ACCESS_CONTROL_PLUGIN_OPTIONS = Symbol('ACCESS_CONTROL_PLUGIN_OPTIONS');

export interface AccessControlPluginOptions {
    branchNames?: string[];
    defaultPriceTypeCode?: string;
    defaultCurrencyCode?: string;
    instanceType?: 'central' | 'branch';
}
