import { adminApi } from './client';
import {
    CreditTermLimitDocument,
    PermissionCatalogDocument,
    RoleAccessScopeConfigDocument,
    RoleDetailDocument,
    RolesDocument,
    SecurityAdministratorsDocument,
    SetCreditTermLimitDocument,
    SetRoleAccessScopeConfigDocument,
    UpdateRolePermissionsDocument,
    type Permission,
} from './generated/graphql';

export interface RoleSummary {
    id: string;
    code: string;
    description: string;
}

export interface RoleDetail {
    id: string;
    code: string;
    description: string;
    permissions: string[];
}

export type ScopeKind = 'own' | 'department' | 'all';

export interface AccessScopeConfig {
    [resource: string]: ScopeKind;
}

export interface CreditTermLimit {
    roleCode: string;
    maxExtraDays: number;
    maxAmount: number | null;
}

export interface PermissionInfo {
    name: string;
    description: string;
}

export interface TeamMember {
    id: string;
    firstName: string;
    lastName: string;
    emailAddress: string;
    roleCode: string | null;
}

// Excludes Vendure's built-in __customer_role__/__super_admin_role__, which must never be editable here.
// Single source for the role-list filter and the /settings/roles/:code param validation.
export const KNOWN_ROLE_CODES = [
    'operator',
    'manager',
    'department-head',
    'general-director',
    'security-officer',
    'portal-admin',
    'marketer',
] as const;

// Mirrors the per-role permission arrays in seed-access-roles.mjs; keep the two in sync.
// Vendure's auto-injected 'Authenticated' baseline permission is never shown as a checkbox.
export const PERMISSION_CATEGORIES: { key: string; permissionNames: string[] }[] = [
    {
        key: 'orders',
        permissionNames: ['ReadOrder', 'CreateOrder', 'UpdateOrder'],
    },
    { key: 'catalog', permissionNames: ['ReadCatalog'] },
    { key: 'settlements', permissionNames: ['ReadSettlementDocument'] },
    {
        key: 'salesPlans',
        permissionNames: [
            'ReadSalesPlans',
            'EditSalesPlans',
            'SubmitSalesPlans',
            'ManageSalesPlanKpis',
            'ManageSalesChannels',
        ],
    },
    {
        key: 'customers',
        permissionNames: [
            'ReadCustomer',
            'ReadCounterparty',
            'ReadCounterpartyRegistry',
            'ReadPartners',
            'ReadCounterpartyCredit',
            'ReassignCounterpartyManager',
            'RemoveCounterpartyManager',
            'ReadManagerCard',
            'ManageContracts',
            'BulkRenewContracts',
            'ManageContractFiles',
        ],
    },
    { key: 'analytics', permissionNames: ['ReadAnalytics'] },
    {
        key: 'commercialTerms',
        permissionNames: [
            'ReadRebate',
            'ManageRebateAgreement',
            'ManageRebateProgram',
            'ReviewRebateSettlement',
            'ManageMarketingActivity',
            'ManageCommercialScope',
            'ManageCommercialSettings',
        ],
    },
    {
        key: 'pricing',
        permissionNames: [
            'AdjustPriceWithinLimit',
            'ReadConfidentialPriceTypes',
            'ReadAllCustomerPriceTypes',
            'RequestPriceAdjustmentApproval',
            'RequestDiscountGrantApproval',
            'RequestCreditTermApproval',
        ],
    },
    {
        key: 'admin',
        permissionNames: [
            'ManageAccessControl',
            'ReadCheckResults',
            'ManageCheckPolicies',
            'ReadEntityHistory',
            'ReadChangeJournal',
            'ReadAdministrator',
            'UpdateAdministrator',
        ],
    },
];

export const SCOPE_KINDS: ScopeKind[] = ['own', 'department', 'all'];

// 'teamVisibility' is a scope resource, not a dedicated permission or flag, so it resolves via AccessScopeService.
export const SCOPE_RESOURCES = ['counterparty', 'order', 'teamVisibility'] as const;

export async function fetchRoles(): Promise<RoleSummary[]> {
    const result = await adminApi(RolesDocument, { codes: [...KNOWN_ROLE_CODES] });
    return result.roles.items;
}

export async function fetchRoleDetail(code: string): Promise<RoleDetail | null> {
    const result = await adminApi(RoleDetailDocument, { code });
    return result.roles.items[0] ?? null;
}

export async function updateRolePermissions(id: string, permissions: string[]): Promise<void> {
    await adminApi(UpdateRolePermissionsDocument, { id, permissions: permissions as Permission[] });
}

export async function fetchAccessScopeConfig(code: string): Promise<AccessScopeConfig | null> {
    const result = await adminApi(RoleAccessScopeConfigDocument, { code });
    return result.roleAccessScopeConfig
        ? (JSON.parse(result.roleAccessScopeConfig) as AccessScopeConfig)
        : null;
}

export async function setAccessScopeConfig(code: string, config: AccessScopeConfig): Promise<void> {
    await adminApi(SetRoleAccessScopeConfigDocument, { code, config: JSON.stringify(config) });
}

export async function fetchCreditTermLimit(code: string): Promise<CreditTermLimit | null> {
    const result = await adminApi(CreditTermLimitDocument, { code });
    return result.creditTermLimit ?? null;
}

export async function setCreditTermLimit(
    code: string,
    maxExtraDays: number,
    maxAmount: number | null,
): Promise<void> {
    await adminApi(SetCreditTermLimitDocument, { code, maxExtraDays, maxAmount });
}

// Excludes the bootstrap __super_admin_role__ and any admin not in KNOWN_ROLE_CODES, curated like fetchRoles().
export async function fetchTeamMembers(): Promise<TeamMember[]> {
    const result = await adminApi(SecurityAdministratorsDocument);
    const known = new Set<string>(KNOWN_ROLE_CODES);
    return result.administrators.items
        .map(a => ({
            id: a.id,
            firstName: a.firstName,
            lastName: a.lastName,
            emailAddress: a.emailAddress,
            roleCode: a.user.roles[0]?.code ?? null,
        }))
        .filter(m => m.roleCode && known.has(m.roleCode));
}

// Filtered to PERMISSION_CATEGORIES because Vendure ships ~40 native CRUD permissions irrelevant to this app.
export async function fetchPermissionCatalog(): Promise<PermissionInfo[]> {
    const result = await adminApi(PermissionCatalogDocument);
    const known = new Set(PERMISSION_CATEGORIES.flatMap(c => c.permissionNames));
    return result.globalSettings.serverConfig.permissions.filter(p => known.has(p.name));
}
