import { PermissionDefinition } from '@vendure/core';

// Permission names encode an action only, never a scope.
// Row-level scope (own/department/all) is resolved by AccessScopeService, not by permission names.
export const CustomPermission = {
    ReadCounterparty: new PermissionDefinition({
        name: 'ReadCounterparty',
        description: 'Read counterparty records (scope resolved separately by AccessScopeService)',
    }),
    ReadCounterpartyCredit: new PermissionDefinition({
        name: 'ReadCounterpartyCredit',
        description:
            "Read a counterparty's creditLimit/creditBalance (financial data, layer 4 redaction)",
    }),
    ReadManagerCard: new PermissionDefinition({
        name: 'ReadManagerCard',
        description:
            "Open a manager's analytics card (sales, receivables, lost customers, dynamics); whose card is decided by the team visibility and counterparty scopes (#362)",
    }),
    ReadAnalytics: new PermissionDefinition({
        name: 'ReadAnalytics',
        description:
            'Open the Analytics section and its report catalog; rows of a report stay inside the viewer scope (#363)',
    }),
    ManageAccessControl: new PermissionDefinition({
        name: 'ManageAccessControl',
        description:
            'Manage role scope configuration (departmentId/branchId, max scope per resource)',
    }),
    AdjustPriceWithinLimit: new PermissionDefinition({
        name: 'AdjustPriceWithinLimit',
        description:
            'Adjust an order line price directly, as long as it stays at/above the floor price (layer 5 gate)',
    }),
    ReadConfidentialPriceTypes: new PermissionDefinition({
        name: 'ReadConfidentialPriceTypes',
        description:
            'Read confidential price types (purchase price, floor price) and values derived from them (layer 4)',
    }),
    ReadAllCustomerPriceTypes: new PermissionDefinition({
        name: 'ReadAllCustomerPriceTypes',
        description: 'Read customer price types of every branch, beyond the branch allow-list',
    }),
    RequestPriceAdjustmentApproval: new PermissionDefinition({
        name: 'RequestPriceAdjustmentApproval',
        description: 'Create a one-off price adjustment approval request (layer 5)',
    }),
    RequestDiscountGrantApproval: new PermissionDefinition({
        name: 'RequestDiscountGrantApproval',
        description: 'Create/renew a standing discount grant approval request (layer 5)',
    }),
    RequestCreditTermApproval: new PermissionDefinition({
        name: 'RequestCreditTermApproval',
        description: 'Create a credit-term approval request (layer 5)',
    }),
    ReadCheckResults: new PermissionDefinition({
        name: 'ReadCheckResults',
        description: 'Read stored check results and the registered check definitions',
    }),
    ManageCheckPolicies: new PermissionDefinition({
        name: 'ManageCheckPolicies',
        description:
            'Read and change the consequence policy of each check (docs/checks-and-policies.md)',
    }),
    ManageSharedTableViews: new PermissionDefinition({
        name: 'ManageSharedTableViews',
        description:
            'Create, edit, delete team-wide table views and assign the team default view of a list',
    }),
    ReassignCounterpartyManager: new PermissionDefinition({
        name: 'ReassignCounterpartyManager',
        description:
            "Change a counterparty's assignedManagerId — department-head only within their own department, portal-admin unrestricted (see manager-portal-concept.md §3.3)",
    }),
    RemoveCounterpartyManager: new PermissionDefinition({
        name: 'RemoveCounterpartyManager',
        description:
            "Leave counterparties without a primary manager (the client then follows the ERP's manager again) — general director by default, one operation with its own confirmation (#366)",
    }),
    ManageCounterpartyTeam: new PermissionDefinition({
        name: 'ManageCounterpartyTeam',
        description:
            'Add/remove CounterpartyTeamMember rows (backup/observer) for a counterparty — same department/all scoping as ReassignCounterpartyManager, but for the additional team beyond the Owner',
    }),
    ManageContracts: new PermissionDefinition({
        name: 'ManageContracts',
        description:
            "Create and edit a counterparty's contracts in mivend (portal-owned fields only, never credit terms); scope as for the counterparty (#469)",
    }),
    BulkRenewContracts: new PermissionDefinition({
        name: 'BulkRenewContracts',
        description:
            'Run the bulk operation that extends the term of many contracts at once; each contract is checked against the actor scope (#469)',
    }),
    ReadEntityHistory: new PermissionDefinition({
        name: 'ReadEntityHistory',
        description:
            'Read the generic entity-version audit trail (who changed what, when) — leadership roles only, distinct from the operational edit permissions on the versioned entities themselves',
    }),
    ReadChangeJournal: new PermissionDefinition({
        name: 'ReadChangeJournal',
        description:
            'Read the change journal (who changed which entity, when, before/after values); entity scope still applies',
    }),
    ConfirmOrder: new PermissionDefinition({
        name: 'ConfirmOrder',
        description:
            'Confirm or release a manual order reservation (order-confirmation flow, see docs/order-flow.md)',
    }),
    ConfirmPaymentReceived: new PermissionDefinition({
        name: 'ConfirmPaymentReceived',
        description:
            'Mark a cash or bank-transfer payment as received (settles the order payment, see docs/payments.md)',
    }),
    CancelOrder: new PermissionDefinition({
        name: 'CancelOrder',
        description:
            'Cancel a pending order on behalf of a customer (refused once an order or sale exists in the ERP, see docs/order-contracts.md)',
    }),
    ReadProformaInvoice: new PermissionDefinition({
        name: 'ReadProformaInvoice',
        description:
            'Read proforma invoice records for the manager portal (scope resolved separately by AccessScopeService.resolveProformaInvoiceScope)',
    }),
    ReadPayment: new PermissionDefinition({
        name: 'ReadPayment',
        description:
            'Read payment records for the manager portal — a resource derived from ProformaInvoice, scoped the same way (AccessScopeService.resolveProformaInvoiceScope)',
    }),
    ReadSettlementDocument: new PermissionDefinition({
        name: 'ReadSettlementDocument',
        description:
            'Read the ERP settlement documents (sales invoices, payments, returns) of the counterparties the caller may see; no credit limits or balances',
    }),
    ManageErpIntegration: new PermissionDefinition({
        name: 'ManageErpIntegration',
        description:
            'Read reconciliation discrepancies against Integration Service and manually trigger a re-check (issue #84)',
    }),
    ReadExchangeHealth: new PermissionDefinition({
        name: 'ReadExchangeHealth',
        description:
            'Open the read-only exchange health views (data drift, ERP reconciliation, inbox issues, integration health, outbound problems); no replay, dismiss, requeue or rebuild (#409)',
    }),
    RecoverIntegrationEvents: new PermissionDefinition({
        name: 'RecoverIntegrationEvents',
        description:
            'Requeue failed and rebuild skipped outbound integration events (issue #200); a write action, separate from the read-only ManageErpIntegration health views',
    }),
    ManageAdministratorLifecycle: new PermissionDefinition({
        name: 'ManageAdministratorLifecycle',
        description:
            'Decide who has an Administrator login at all — review ErpUser candidates, create an Administrator anchored on erpId, and manually activate/deactivate one (issue #119); distinct from ManageAccessControl, which is RBAC role/scope configuration once a login already exists',
    }),
    ManageVisibilityGrants: new PermissionDefinition({
        name: 'ManageVisibilityGrants',
        description:
            "Grant/revoke visibility of other managers' clients and read the unsorted list (issue #123); a holder without ManageAccessControl can grant only managers they see themselves",
    }),
    ManageCounterpartyPortalAccess: new PermissionDefinition({
        name: 'ManageCounterpartyPortalAccess',
        description:
            "Activate/deactivate a Counterparty's storefront portal login (Customer created from its phone/officialEmail) and view/deactivate its already-created portal sub-users (issue #120) — scoped via AccessScopeService.resolveCounterpartyScope, same own/department/all model as ReassignCounterpartyManager",
    }),
    ReadDeletedContractPowerOfAttorney: new PermissionDefinition({
        name: 'ReadDeletedContractPowerOfAttorney',
        description:
            'See powers of attorney whose contract the ERP deleted (marked as such); without it those rows are hidden from the list (#333)',
    }),
    ManageContractFiles: new PermissionDefinition({
        name: 'ManageContractFiles',
        description:
            "Upload, replace and delete the scan files of a visible counterparty's contracts (#405); reading them needs ReadCounterparty",
    }),
    ReadSalesPlans: new PermissionDefinition({
        name: 'ReadSalesPlans',
        description:
            'Open the sales plans inside the caller scope (own lines, the reporting team or all, resource salesPlan); plan against fact needs ReadAnalytics too',
    }),
    EditSalesPlans: new PermissionDefinition({
        name: 'EditSalesPlans',
        description:
            'Change a draft sales plan inside the caller scope: targets for department heads and above, own proposals for a manager',
    }),
    ManageSalesPlanKpis: new PermissionDefinition({
        name: 'ManageSalesPlanKpis',
        description:
            'Define the sales plan KPIs and the slice sets (focus brands, product groups, customer groups) with their dated members; managers only read the KPI names (#432)',
    }),
    ManageSalesChannels: new PermissionDefinition({
        name: 'ManageSalesChannels',
        description:
            'Maintain the directory of sales segments in system settings: create, rename, activate and deactivate (#433)',
    }),
    ReadTerritories: new PermissionDefinition({
        name: 'ReadTerritories',
        description:
            'Open the sales territories inside the caller scope (assigned to the caller, the department subtree or all, resource territory) (#433)',
    }),
    BeTerritoryAssignee: new PermissionDefinition({
        name: 'BeTerritoryAssignee',
        description:
            'May be chosen as the assignee (the responsible person) of a sales territory; the territory pickers list only holders of this right (#433)',
    }),
    AssignTerritoryHead: new PermissionDefinition({
        name: 'AssignTerritoryHead',
        description:
            'Name or change the head of a sales territory; without it the head of a new territory is its author and cannot be changed (#513)',
    }),
    EditTerritories: new PermissionDefinition({
        name: 'EditTerritories',
        description:
            'Create territories, add and close their members and set the assignee inside the caller scope; a manager only reads (#433)',
    }),
    ReadCounterpartyRegistry: new PermissionDefinition({
        name: 'ReadCounterpartyRegistry',
        description:
            'Open the counterparty list of the manager portal as a service registry; a portal entry only, it grants no data access (ADR-001)',
    }),
    ReadPartners: new PermissionDefinition({
        name: 'ReadPartners',
        description:
            'Open the partners (commercial relationships grouping counterparties) owned by the caller or the reporting subtree, or all (resource partner) (#470)',
    }),
    EditPartners: new PermissionDefinition({
        name: 'EditPartners',
        description:
            'Create and edit partners and link or unlink their counterparties inside the caller scope (#470)',
    }),
    CreatePartner: new PermissionDefinition({
        name: 'CreatePartner',
        description:
            'Create a partner from a counterparty the caller sees; the caller becomes its responsible manager, no edit of other partners (#521)',
    }),
    ManagePartnerStructure: new PermissionDefinition({
        name: 'ManagePartnerStructure',
        description:
            'Move counterparties between partners, split and merge partners and resolve partner reviews, each with a reason and an audit entry (#474)',
    }),
    ManagePartnerRisk: new PermissionDefinition({
        name: 'ManagePartnerRisk',
        description:
            'Raise a partner risk level for a limited period, lower it by a decision and edit the risk rules inside the caller partner scope (#496)',
    }),
    SetPartnerBlock: new PermissionDefinition({
        name: 'SetPartnerBlock',
        description:
            'Set a stop flag on a partner that refuses its new orders; the level of the block is derived from the hierarchy (#496)',
    }),
    RemovePartnerBlock: new PermissionDefinition({
        name: 'RemovePartnerBlock',
        description:
            'Remove a stop flag of a partner: a manager only their own, a head own and subordinates, security any below it (#496)',
    }),
    PartnerSecurityLevel: new PermissionDefinition({
        name: 'PartnerSecurityLevel',
        description:
            'Marks the security service: its partner blocks and risk raises carry the security level and outrank heads and managers; a risk level raised by security is lowered only by it (#496)',
    }),
    ManageCommercialScope: new PermissionDefinition({
        name: 'ManageCommercialScope',
        description:
            'Applicability scopes of commercial rules from the slice catalog (#480): build, preview, check, save, freeze',
    }),
    ReadRebate: new PermissionDefinition({
        name: 'ReadRebate',
        description: 'See rebate agreements, their accrual progress and settlements (#484)',
    }),
    ManageRebateAgreement: new PermissionDefinition({
        name: 'ManageRebateAgreement',
        description:
            'Draft, edit, suspend and end rebate agreements; the approval itself belongs to the external approvals service (#484)',
    }),
    ManageRebateProgram: new PermissionDefinition({
        name: 'ManageRebateProgram',
        description:
            'Draft, suspend and end mass rebate programs and join partners to them or take them out (#484)',
    }),
    RecordRebateAcceptance: new PermissionDefinition({
        name: 'RecordRebateAcceptance',
        description:
            'Record, on behalf of a partner, its acceptance of the terms of a rebate program (A1)',
    }),
    ReviewRebateSettlement: new PermissionDefinition({
        name: 'ReviewRebateSettlement',
        description:
            'Confirm, return, adjust and recalculate rebate settlements (the financial check of a calculation) (#484)',
    }),
    ManageMarketingActivity: new PermissionDefinition({
        name: 'ManageMarketingActivity',
        description: 'Create marketing activities and show them to customers or hide them (#484)',
    }),
    ManageCommercialSettings: new PermissionDefinition({
        name: 'ManageCommercialSettings',
        description:
            'Commercial settings: create, publish and retire compatibility rules, limits and mechanism templates (#484)',
    }),
    ReadDocumentTemplate: new PermissionDefinition({
        name: 'ReadDocumentTemplate',
        description: 'See the print templates of documents, their state and their body (#484)',
    }),
    ManageDocumentTemplates: new PermissionDefinition({
        name: 'ManageDocumentTemplates',
        description:
            'Upload the body of a document print template; a new body is not approved until another right approves it (#484)',
    }),
    ApproveDocumentTemplate: new PermissionDefinition({
        name: 'ApproveDocumentTemplate',
        description:
            'Approve the uploaded body of a document print template so it can be printed; separate from uploading (#484)',
    }),
    SubmitSalesPlans: new PermissionDefinition({
        name: 'SubmitSalesPlans',
        description:
            'Send a draft sales plan to the external approvals service; the decision itself belongs to that service, not to a mivend right',
    }),
} as const;
