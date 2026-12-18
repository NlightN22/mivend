import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

import { departmentBranchSdl } from './department-branch.schema';
import { positionRoleDefaultSdl } from './position-role-default.schema';
import { reportingGapsSdl } from './hierarchy/reporting-gaps.schema';
import { priceTypeSdl } from './price-type.schema';
import { systemHealthSdl } from './system-health.schema';
import { teamDirectorySdl } from './team-directory.schema';

export const adminApiSchema: DocumentNode = gql`
    ${priceTypeSdl}
    ${departmentBranchSdl}
    ${positionRoleDefaultSdl}
    ${systemHealthSdl}
    ${teamDirectorySdl}
    ${reportingGapsSdl}

    type ErpPosition {
        id: ID!
        erpId: String!
        name: String!
        parentErpId: String
        isActive: Boolean!
    }

    type Department {
        id: ID!
        erpId: String!
        name: String!
        parentErpId: String
    }

    type Branch implements Node {
        id: ID!
        createdAt: DateTime!
        updatedAt: DateTime!
        erpId: String!
        name: String!
        isDefault: Boolean!
    }

    type BranchList implements PaginatedList {
        items: [Branch!]!
        totalItems: Int!
    }

    type Warehouse {
        id: ID!
        erpId: String!
        name: String!
        # Nullable (issue #80 follow-up) — a Warehouse always exists even when its ERP-reported
        # branch never resolved; staff assign one manually via updateWarehouseBranchAssignment.
        branchId: String
        isActive: Boolean!
        includedInBranchAtp: Boolean!
    }

    type BranchSettings {
        id: ID!
        branchId: String!
        defaultPriceTypeId: String!
        visiblePriceTypeIds: [String!]
        defaultWarehouseId: String
        visibleWarehouseIds: [String!]
        packagesOnly: Boolean!
        prepaymentReserveDays: Int!
        prepaymentMaxReservationDays: Int!
        deferredMaxReservationDays: Int!
        proformaPaymentTermDays: Int!
    }

    type TeamMember {
        id: ID!
        firstName: String!
        lastName: String!
        emailAddress: String!
        roleCodes: [String!]!
    }

    type CreditTermLimit {
        roleCode: String!
        maxExtraDays: Int!
        maxAmount: Int
    }

    # Issue #134 Part 2 — defense in depth for RoleProvisioningService's bootstrap-time
    # self-provisioning. "missing" means the scope row is absent or unparseable; an edited config is not flagged.
    type RoleAccessScopeProvisioningStatusItem {
        roleCode: String!
        missing: Boolean!
    }

    # implements Node/PaginatedList — not just server-side convention (backend-plugin-rules
    # skill's own "generateListOptions auto-detects PaginatedList" mechanism, confirmed safe
    # here since it only ever merges into an existing same-named ListOptions/appends an options
    # arg when no arg of that type already exists, never duplicates). Also required client-side:
    # @vendure/dashboard's ListPage/useGeneratedColumns silently produces zero auto-generated
    # columns for a list item type that doesn't implement these — confirmed live (issue #119
    # Phase 1's own "Pending ERP users" page rendered only its one additionalColumn until this
    # was added), unlike deactivatedAdministrators, which reuses the native, already-compliant
    # Administrator/AdministratorList.
    # Renamed from PendingErpUser (mivend.audit.common, 2026-09-20) — "pending" stopped
    # describing the row once linked ones stick around too (ErpUser.status/administratorId are
    # never deleted on link, see ErpUser entity's own doc comment). The pendingErpUsers query
    # name is kept as-is — it still means exactly what it says (only unlinked rows), see
    # ErpUserService.findAllPaginated's own filter.
    type ErpUser implements Node {
        id: ID!
        erpId: String!
        fullName: String
        email: String
        departmentId: String
        positionErpId: String
        position: String
        firstSeenAt: DateTime!
        lastSeenAt: DateTime!
        status: String!
        administratorId: ID
    }

    type ErpUserList implements PaginatedList {
        items: [ErpUser!]!
        totalItems: Int!
    }

    input ErpUserFilterParameter {
        erpId: StringOperators
        positionErpId: StringOperators
        fullName: StringOperators
        email: StringOperators
    }

    input ErpUserSortParameter {
        erpId: SortOrder
        fullName: SortOrder
        email: SortOrder
        firstSeenAt: SortOrder
        lastSeenAt: SortOrder
    }

    input ErpUserListOptions {
        skip: Int
        take: Int
        sort: ErpUserSortParameter
        filter: ErpUserFilterParameter
        filterOperator: LogicalOperator
    }

    enum PortalUserStatus {
        active
        inactive
    }

    # Issue #119 Phase 2: not a native Administrator field — Vendure core tracks deletedAt
    # internally but never exposes it on the GraphQL type. Resolved by AdministratorStatusResolver
    # in access-control.resolver.ts from the same entity instance already loaded by whichever
    # query returned this Administrator.
    # roleCodes: core hides roles the caller does not hold every right of, so the user's roles field is empty
    # for the staff-account administrator; this one is gated by ManageAdministratorLifecycle instead.
    extend type Administrator {
        isActive: Boolean!
        roleCodes: [String!]!
    }

    type ResetAdministratorPasswordResult {
        success: Boolean!
        reason: String
    }

    type PasswordResetIdentity {
        firstName: String!
        lastName: String!
        emailAddress: String!
    }

    extend type Query {
        departments: [Department!]!
        positions: [ErpPosition!]!
        branches: [Branch!]!
        branchList: BranchList!
        warehouses: [Warehouse!]!
        branchSettings(branchId: String!): BranchSettings
        teamMembers: [TeamMember!]!
        creditTermLimit(roleCode: String!): CreditTermLimit
        roleAccessScopeConfig(roleCode: String!): String
        roleAccessScopeProvisioningStatus: [RoleAccessScopeProvisioningStatusItem!]!
        # Issue #119 Phase 1: both real server-side pagination, backing the Dashboard "ERP
        # users" screens' ListPage components — see access-control.resolver.ts's own comments.
        pendingErpUsers(
            options: ErpUserListOptions
            "The empty string stands for users without a department."
            departmentIds: [String!]
            excludeDepartmentIds: [String!]
        ): ErpUserList!
        deactivatedAdministrators(options: AdministratorListOptions): AdministratorList!
        # Issue #119 Phase 2: backs the manager-portal Settings > Users screen — every
        # Administrator, filterable by status lists (omit both for "All").
        portalUsers(
            options: AdministratorListOptions
            statuses: [PortalUserStatus!]
            excludeStatuses: [PortalUserStatus!]
            "The empty string stands for users without a department or branch."
            departmentIds: [String!]
            excludeDepartmentIds: [String!]
            branchIds: [String!]
            excludeBranchIds: [String!]
        ): AdministratorList!
        # Issue #119 Phase 2: lets /set-password show whose account it's about to change — public,
        # same reasoning as resetAdministratorPassword's own schema comment below.
        administratorForPasswordResetToken(token: String!): PasswordResetIdentity
        # Issue #395: the default roles a user administrator may assign (never the superadmin role).
        assignableAdministratorRoles: [Role!]!
    }

    extend type Mutation {
        setRoleAccessScopeConfig(roleCode: String!, accessScopeConfig: String!): Boolean!
        setCreditTermLimit(roleCode: String!, maxExtraDays: Int!, maxAmount: Int): CreditTermLimit!
        # Issue #119 Phase 2: completes the emailed password-reset link — deliberately no
        # @Allow(Public) alternative on the *schema* side, that's a resolver-level concern, but
        # this mutation is reachable with no session (see the resolver's own comment).
        resetAdministratorPassword(
            token: String!
            password: String!
        ): ResetAdministratorPasswordResult!
        updateWarehouseBranchAssignment(
            warehouseId: ID!
            branchId: String!
            includedInBranchAtp: Boolean!
        ): Warehouse!
        setBranchSettings(
            branchId: String!
            defaultPriceTypeId: String!
            visiblePriceTypeIds: [String!]
            defaultWarehouseId: String!
            visibleWarehouseIds: [String!]
            packagesOnly: Boolean
            prepaymentReserveDays: Int
            prepaymentMaxReservationDays: Int
            deferredMaxReservationDays: Int
            proformaPaymentTermDays: Int
        ): BranchSettings!
        createBranch(name: String!): Branch!
        renameBranch(branchId: ID!, name: String!): Branch!
        setDefaultBranch(branchId: ID!): Branch!
        createAdministratorFromErpUser(erpId: String!): Administrator!
        resendAdministratorPasswordReset(administratorId: ID!): Boolean!
        setAdministratorActive(administratorId: ID!, isActive: Boolean!): Boolean!
        setAdministratorRoles(administratorId: ID!, roleIds: [ID!]!): Administrator!
    }
`;
