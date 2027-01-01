export interface ReleasePermissionGrant {
    release: string;
    roleCode: string;
    permission: string;
}

export interface ReleaseScopeKeyGrant {
    release: string;
    roleCode: string;
    resource: string;
}

// Append-only: one entry per right or scope key a release adds to an existing default role.
// Each is applied once and recorded in role_default_grant; the value comes from DEFAULT_ROLES.
export const PERMISSIONS_ADDED_BY_RELEASE: ReleasePermissionGrant[] = [
    ...['department-head', 'general-director', 'security-officer'].map(roleCode => ({
        release: '1.1.8',
        roleCode,
        permission: 'ReadDeletedContractPowerOfAttorney',
    })),
    { release: '1.1.19', roleCode: 'general-director', permission: 'RemoveCounterpartyManager' },
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.19',
        roleCode,
        permission: 'ReadManagerCard',
    })),
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.22',
        roleCode,
        permission: 'ReadAnalytics',
    })),
    ...['manager', 'department-head'].map(roleCode => ({
        release: '1.1.39',
        roleCode,
        permission: 'ManageCounterpartyPortalAccess',
    })),
    { release: '1.1.52', roleCode: 'portal-admin', permission: 'ReadExchangeHealth' },
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.50',
        roleCode,
        permission: 'ManageContractFiles',
    })),
    ...['manager', 'department-head', 'general-director'].flatMap(roleCode =>
        ['ReadSalesPlans', 'EditSalesPlans'].map(permission => ({
            release: '1.1.66',
            roleCode,
            permission,
        })),
    ),
    ...['department-head', 'general-director'].map(roleCode => ({
        release: '1.1.66',
        roleCode,
        permission: 'SubmitSalesPlans',
    })),
    { release: '1.1.67', roleCode: 'manager', permission: 'SubmitSalesPlans' },
    { release: '1.1.68', roleCode: 'general-director', permission: 'ManageSalesPlanKpis' },
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.70',
        roleCode,
        permission: 'ReadTerritories',
    })),
    ...['department-head', 'general-director'].map(roleCode => ({
        release: '1.1.70',
        roleCode,
        permission: 'EditTerritories',
    })),
    { release: '1.1.76', roleCode: 'general-director', permission: 'ManageSalesChannels' },
    ...['manager', 'department-head'].map(roleCode => ({
        release: '1.1.82',
        roleCode,
        permission: 'BeTerritoryAssignee',
    })),
    ...['AdjustPriceWithinLimit', 'RequestPriceAdjustmentApproval'].map(permission => ({
        release: '1.1.138',
        roleCode: 'operator',
        permission,
    })),
    { release: '1.1.142', roleCode: 'department-head', permission: 'RequestCreditTermApproval' },
    ...['operator', 'manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.143',
        roleCode,
        permission: 'ManageContracts',
    })),
    ...['department-head', 'general-director'].map(roleCode => ({
        release: '1.1.144',
        roleCode,
        permission: 'BulkRenewContracts',
    })),
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.146',
        roleCode,
        permission: 'ReadPartners',
    })),
    ...['department-head', 'general-director'].map(roleCode => ({
        release: '1.1.146',
        roleCode,
        permission: 'EditPartners',
    })),
    { release: '1.1.149', roleCode: 'general-director', permission: 'ManagePartnerStructure' },
    { release: '1.1.169', roleCode: 'general-director', permission: 'ManageCommercialScope' },
    { release: '1.1.177', roleCode: 'general-director', permission: 'ReadRebate' },
    { release: '1.1.177', roleCode: 'general-director', permission: 'ManageRebateAgreement' },
    ...[
        'ManageRebateProgram',
        'ReviewRebateSettlement',
        'ManageMarketingActivity',
        'ManageCommercialSettings',
    ].map(permission => ({ release: '1.1.181', roleCode: 'general-director', permission })),
    { release: '1.1.181', roleCode: 'operator', permission: 'ReadPartners' },
    { release: '1.1.233', roleCode: 'security-officer', permission: 'ReadPartners' },
    ...['general-director', 'security-officer'].map(roleCode => ({
        release: '1.1.181',
        roleCode,
        permission: 'ReadCounterpartyRegistry',
    })),
    ...['manager', 'department-head'].flatMap(roleCode =>
        ['ReadRebate', 'ReviewRebateSettlement'].map(permission => ({
            release: '1.1.183',
            roleCode,
            permission,
        })),
    ),
    ...['ReadDocumentTemplate', 'ManageDocumentTemplates', 'ApproveDocumentTemplate'].map(
        permission => ({ release: '1.1.189', roleCode: 'general-director', permission }),
    ),
    ...['manager', 'general-director'].map(roleCode => ({
        release: '1.1.192',
        roleCode,
        permission: 'RecordRebateAcceptance',
    })),
    { release: '1.1.193', roleCode: 'general-director', permission: 'AssignTerritoryHead' },
    { release: '1.1.208', roleCode: 'operator', permission: 'RequestDiscountGrantApproval' },
    ...['manager', 'operator'].map(roleCode => ({
        release: '1.1.208',
        roleCode,
        permission: 'CreatePartner',
    })),
    ...['manager', 'marketer'].map(roleCode => ({
        release: '1.1.208',
        roleCode,
        permission: 'ManageRebateAgreement',
    })),
    ...['ReadRebate', 'ManageRebateAgreement'].map(permission => ({
        release: '1.1.213',
        roleCode: 'operator',
        permission,
    })),
    ...['manager', 'department-head', 'general-director', 'security-officer'].flatMap(roleCode =>
        ['SetPartnerBlock', 'RemovePartnerBlock'].map(permission => ({
            release: '1.1.258',
            roleCode,
            permission,
        })),
    ),
    ...['department-head', 'general-director', 'security-officer'].map(roleCode => ({
        release: '1.1.258',
        roleCode,
        permission: 'ManagePartnerRisk',
    })),
    { release: '1.1.258', roleCode: 'security-officer', permission: 'PartnerSecurityLevel' },
];

export const SCOPE_KEYS_ADDED_BY_RELEASE: ReleaseScopeKeyGrant[] = [
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.66',
        roleCode,
        resource: 'salesPlan',
    })),
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.70',
        roleCode,
        resource: 'territory',
    })),
    ...['manager', 'department-head', 'general-director'].map(roleCode => ({
        release: '1.1.146',
        roleCode,
        resource: 'partner',
    })),
    { release: '1.1.181', roleCode: 'operator', resource: 'partner' },
    { release: '1.1.233', roleCode: 'security-officer', resource: 'partner' },
];
